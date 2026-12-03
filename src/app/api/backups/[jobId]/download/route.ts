import { NextResponse } from "next/server";

import { downloadBackupWithGrant } from "@/modules/backup/services/backup-service";
import { getCurrentActor } from "@/modules/identity/services/current-actor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ jobId: string }> }) {
  const actor = await getCurrentActor();
  if (!actor || actor.role !== "ADMIN") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const { jobId } = await context.params;
    const token = new URL(_request.url).searchParams.get("token") ?? "";
    if (!token) return NextResponse.json({ error: "Reauthentication required" }, { status: 403 });
    const upstream = await downloadBackupWithGrant(actor, jobId, token);
    return new NextResponse(upstream.body, {
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": upstream.headers.get("content-disposition") ?? "attachment",
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("backup.download.failed", error);
    return NextResponse.json({ error: "Backup unavailable" }, { status: 404 });
  }
}
