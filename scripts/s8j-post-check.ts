import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { PrismaClient } from "@prisma/client";
import { verify } from "argon2";

import { verifyEddsaRdfc2022Proof } from "@/modules/open-badges/proof";

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value as Record<string, unknown>)
      .sort()
      .map(
        (key) => `${JSON.stringify(key)}:${canonicalJson((value as Record<string, unknown>)[key])}`,
      )
      .join(",")}}`;
  }
  return JSON.stringify(value);
}
function digest(value: unknown) {
  return createHash("sha256").update(canonicalJson(value)).digest("hex");
}

const pre = JSON.parse(readFileSync("/tmp/s8j-evidence/pre-migration.json", "utf8"));
const url = new URL(process.env.DATABASE_URL!);
const prisma = new PrismaClient({
  adapter: new PrismaMariaDb({
    host: url.hostname,
    port: Number(url.port || 3306),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: url.pathname.slice(1),
    connectionLimit: 2,
  }),
});

async function main() {
  const credentials = [];
  for (const expected of pre.credentials) {
    const row = await prisma.badgeIssuance.findUniqueOrThrow({
      where: { id: expected.issuanceId },
      include: { signingKey: true },
    });
    const signed = row.signedCredentialJson as Record<string, unknown> | null;
    if (!signed) throw new Error("Missing signed credential");
    const verified = row.signingKey
      ? await verifyEddsaRdfc2022Proof(signed, {
          id: row.signingKey.verificationMethodUrl,
          controller: row.signingKey.controllerUrl,
          publicKeyMultibase: row.signingKey.publicMultikey,
        })
      : false;
    credentials.push({
      issuanceId: row.id,
      publicId: row.publicId,
      status: row.status,
      publicUrl: `${pre.appUrl}/credentials/${row.publicId}`,
      credentialCanonicalHash: createHash("sha256").update(canonicalJson(signed)).digest("hex"),
      credentialJsonHash: digest(row.credentialJson),
      signedCredentialHash: digest(signed),
      signedSignatureVerified: verified,
      signingKeyId: row.signingKeyId,
      achievementHash: digest(row.achievementSnapshotJson),
      recipientHash: digest(row.recipientSnapshotJson),
      issuerHash: digest(row.issuerSnapshotJson),
      imagePath: (row.achievementSnapshotJson as { imagePath?: string }).imagePath ?? null,
      hashUnchanged:
        createHash("sha256").update(canonicalJson(signed)).digest("hex") ===
        expected.credentialCanonicalHash,
    });
  }
  const admin = await prisma.user.findUniqueOrThrow({ where: { id: pre.baseline.adminId } });
  const faculty = await prisma.user.findUniqueOrThrow({ where: { id: pre.baseline.facultyId } });
  const snapshot = {
    generatedAt: new Date().toISOString(),
    appUrl: pre.appUrl,
    baseline: pre.baseline,
    passwordHashDigests: {
      adminUnchanged:
        createHash("sha256").update(admin.passwordHash).digest("hex") ===
        pre.passwordHashDigests.admin,
      facultyUnchanged:
        createHash("sha256").update(faculty.passwordHash).digest("hex") ===
        pre.passwordHashDigests.faculty,
      knownPasswordWorks: await verify(admin.passwordHash, "Synthetic-Pass!2026"),
    },
    credentials,
    counts: {
      users: await prisma.user.count(),
      departments: await prisma.department.count(),
      courses: await prisma.course.count(),
      classes: await prisma.class.count(),
      students: await prisma.student.count(),
      enrollments: await prisma.classStudent.count(),
      badgeDefinitions: await prisma.badgeDefinition.count(),
      badgeVersions: await prisma.badgeDefinitionVersion.count(),
      badgeAssignments: await prisma.classBadgeAssignment.count(),
      issuances: await prisma.badgeIssuance.count(),
      notificationDeliveries: await prisma.notificationDelivery.count(),
      auditLogs: await prisma.auditLog.count(),
      migrations: (
        await prisma.$queryRawUnsafe<Array<{ count: bigint }>>(
          "SELECT COUNT(*) AS count FROM _prisma_migrations",
        )
      )[0]!.count.toString(),
    },
    relationshipChecks: {
      classCourse:
        (await prisma.class.findUniqueOrThrow({ where: { id: pre.baseline.classId } })).courseId ===
        pre.baseline.courseId,
      facultyDepartment:
        (
          await prisma.facultyProfile.findUniqueOrThrow({
            where: { userId: pre.baseline.facultyId },
          })
        ).departmentId === pre.baseline.departmentId,
      versionDefinition:
        (
          await prisma.badgeDefinitionVersion.findUniqueOrThrow({
            where: { id: pre.baseline.badgeVersionId },
          })
        ).badgeDefinitionId === pre.baseline.badgeDefinitionId,
      assignmentTemplate: Boolean(
        await prisma.classBadgeAssignment.findFirst({
          where: { badgeTemplateId: pre.baseline.badgeTemplateId, classId: pre.baseline.classId },
        }),
      ),
    },
  };
  writeFileSync("/tmp/s8j-evidence/post-migration.json", JSON.stringify(snapshot, null, 2));
  console.log(JSON.stringify(snapshot, null, 2));
}
main().finally(() => prisma.$disconnect());
