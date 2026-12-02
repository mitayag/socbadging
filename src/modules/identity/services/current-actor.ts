import "server-only";

import { cookies } from "next/headers";
import { prisma } from "@/platform/db/prisma";
import type { Actor } from "../types";
import { hashSessionToken, SESSION_COOKIE } from "./session";

export async function getCurrentActor(): Promise<Actor | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const session = await prisma.session.findUnique({
    where: { sessionToken: hashSessionToken(token) },
    include: {
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          status: true,
          mustChangePassword: true,
        },
      },
    },
  });
  if (!session || session.expires <= new Date()) return null;
  const user = session.user;
  if (!user) return null;
  if (user.status === "SUSPENDED") {
    const latest = await prisma.facultySuspensionHistory.findFirst({
      where: { userId: user.id, action: "SUSPENDED" },
      orderBy: { createdAt: "desc" },
      select: { expiresAt: true },
    });
    if (latest?.expiresAt && latest.expiresAt <= new Date()) {
      await prisma.user.update({ where: { id: user.id }, data: { status: "ACTIVE" } });
    } else {
      return null;
    }
  }
  if (user.status !== "ACTIVE" && user.status !== "SUSPENDED") return null;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    mustChangePassword: user.mustChangePassword,
  };
}
