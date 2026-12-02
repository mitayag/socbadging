import { NextResponse } from "next/server";
import { z } from "zod";

import { authenticateWithPassword } from "@/modules/identity/services/authenticate";
import { prismaAuthenticationRepository } from "@/modules/identity/repositories/prisma-authentication-repository";
import {
  createSessionToken,
  hashSessionToken,
  SESSION_COOKIE,
  SESSION_MAX_AGE_SECONDS,
} from "@/modules/identity/services/session";
import { prisma } from "@/platform/db/prisma";
import { hasTrustedOrigin } from "@/platform/security/origin";
import { getServerEnv } from "@/config/env";
import { consumeRateLimit } from "@/platform/security/shared-rate-limit";
import { getClientRateLimitKey } from "@/platform/security/public-rate-limit";

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  password: z.string().min(1).max(1024),
  portal: z.enum(["staff", "student"]).default("staff"),
});

export async function POST(request: Request) {
  if (!hasTrustedOrigin(request))
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  const parsed = loginSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid credentials" }, { status: 400 });
  const environment = getServerEnv();
  const clientKey = getClientRateLimitKey(request, { trustProxy: environment.TRUST_PROXY });
  const rateLimit = await consumeRateLimit({
    policy: "login",
    key: `${clientKey}\u0000${parsed.data.email.trim().toLowerCase()}`,
  });
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: "Too many requests" },
      {
        status: 429,
        headers: {
          "Cache-Control": "private, no-store",
          "Retry-After": String(rateLimit.retryAfterSeconds),
        },
      },
    );
  }
  try {
    const candidate = await prisma.user.findUnique({
      where: { normalizedEmail: parsed.data.email },
      select: { id: true, status: true },
    });
    if (candidate?.status === "SUSPENDED") {
      const latest = await prisma.facultySuspensionHistory.findFirst({
        where: { userId: candidate.id, action: "SUSPENDED" },
        orderBy: { createdAt: "desc" },
        select: { expiresAt: true },
      });
      if (latest?.expiresAt && latest.expiresAt <= new Date()) {
        await prisma.user.update({ where: { id: candidate.id }, data: { status: "ACTIVE" } });
      }
    }
  } catch {
    // Optional expiry check; authentication remains authoritative.
  }
  const actor = await authenticateWithPassword(
    prismaAuthenticationRepository,
    parsed.data.email,
    parsed.data.password,
  );
  if (!actor) return NextResponse.json({ error: "Invalid credentials" }, { status: 401 });
  if (parsed.data.portal === "student" && actor.role !== "STUDENT") {
    return NextResponse.json({ error: "Use the staff sign-in portal" }, { status: 403 });
  }
  if (parsed.data.portal === "staff" && actor.role === "STUDENT") {
    return NextResponse.json({ error: "Use the student sign-in portal" }, { status: 403 });
  }

  const token = createSessionToken();
  const expires = new Date(Date.now() + SESSION_MAX_AGE_SECONDS * 1000);
  await prisma.session.create({
    data: { sessionToken: hashSessionToken(token), userId: actor.id, expires },
  });
  if (actor.role === "STUDENT") {
    const loginAt = new Date();
    await prisma.studentAccount.updateMany({
      where: { userId: actor.id, firstLoginAt: null },
      data: { firstLoginAt: loginAt },
    });
    await prisma.studentAccount.updateMany({
      where: { userId: actor.id },
      data: { lastLoginAt: loginAt, loginStatus: "PREVIOUSLY_LOGGED_IN" },
    });
  } else if (actor.role === "FACULTY") {
    const loginAt = new Date();
    await prisma.user.updateMany({
      where: { id: actor.id, firstLoginAt: null },
      data: { firstLoginAt: loginAt },
    });
    await prisma.user.updateMany({
      where: { id: actor.id },
      data: { lastLoginAt: loginAt, loginStatus: "PREVIOUSLY_LOGGED_IN" },
    });
  }
  const response = NextResponse.json({
    ok: true,
    role: actor.role,
    redirectTo:
      actor.role === "STUDENT"
        ? actor.mustChangePassword
          ? "/student/change-password"
          : "/student"
        : "/dashboard",
  });
  response.headers.set("Cache-Control", "private, no-store");
  response.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: new URL(environment.APP_URL).protocol === "https:",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
  return response;
}
