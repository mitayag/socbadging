import { createHash } from "node:crypto";
import { readdir, readFile, stat } from "node:fs/promises";
import { join, relative } from "node:path";
import { writeFileSync } from "node:fs";

import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { PrismaClient } from "@prisma/client";
import { verify } from "argon2";

import { verifyEddsaRdfc2022Proof } from "@/modules/open-badges/proof";

type Row = Record<string, unknown>;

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

function sha256(value: string | Buffer) {
  return createHash("sha256").update(value).digest("hex");
}

function jsonValue(value: unknown): unknown {
  if (typeof value === "string") {
    try {
      return JSON.parse(value);
    } catch {
      return value;
    }
  }
  return value;
}

async function mediaManifest(root: string) {
  const files = new Map<string, string>();
  async function walk(directory: string) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) await walk(path);
      else if (entry.isFile()) files.set(relative(root, path), sha256(await readFile(path)));
    }
  }
  await walk(root);
  return Object.fromEntries([...files.entries()].sort(([a], [b]) => a.localeCompare(b)));
}

function argValue(flag: string) {
  const index = process.argv.indexOf(flag);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

const phase = process.argv.includes("--post") ? "post" : "pre";
const out = argValue("--out") ?? `/tmp/s8j-phase2-${phase}.json`;
const mediaRoot = process.env.PHASE2_MEDIA_ROOT ?? "/tmp/s8j-phase2-media";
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

async function rows(table: string): Promise<Row[]> {
  return prisma.$queryRawUnsafe<Row[]>(`SELECT * FROM \`${table}\``);
}

async function main() {
  const users = await rows("users");
  const students = await rows("students");
  const departments = await rows("departments");
  const courses = await rows("courses");
  const classes = await rows("classes");
  const enrollments = await rows("class_students");
  const badgeDefinitions = await rows("badge_definitions");
  const badgeVersions = await rows("badge_definition_versions");
  const badgeAssignments = await rows("class_badge_assignments");
  const issuances = await rows("badge_issuances");
  const signingKeys = await rows("signing_keys");
  const notifications = await rows("notification_deliveries");
  const auditLogs = await rows("audit_logs");
  const migrations = await rows("_prisma_migrations");
  const media = await mediaManifest(mediaRoot);

  const signingKeyById = new Map(signingKeys.map((key) => [String(key.id), key]));
  const credentialRows = [];
  for (const row of issuances) {
    const signed = jsonValue(row.signed_credential_json) as Record<string, unknown> | null;
    if (!signed) throw new Error(`Missing signed credential for ${row.id}`);
    const key = row.signing_key_id ? signingKeyById.get(String(row.signing_key_id)) : undefined;
    const signatureValid = key
      ? await verifyEddsaRdfc2022Proof(signed, {
          id: String(key.verification_method_url),
          controller: String(key.controller_url),
          publicKeyMultibase: String(key.public_multikey),
        })
      : false;
    const achievement = jsonValue(row.achievement_snapshot_json) as {
      imagePath?: string;
    } | null;
    const imagePath = (achievement?.imagePath ?? "")
      .replace(/^\/api\/media\//, "")
      .replace(/^\//, "");
    const imageFile = imagePath ? join(mediaRoot, imagePath) : "";
    let imageSha256: string | null = null;
    if (imageFile) {
      try {
        const info = await stat(imageFile);
        if (info.isFile()) imageSha256 = sha256(await readFile(imageFile));
      } catch {
        imageSha256 = null;
      }
    }
    credentialRows.push({
      id: String(row.id),
      publicId: String(row.public_id),
      status: String(row.status),
      publicUrl: `${process.env.APP_URL ?? "http://127.0.0.1:3400"}/credentials/${row.public_id}`,
      signingKeyId: row.signing_key_id ? String(row.signing_key_id) : null,
      signingKeyVerificationUrl: key ? String(key.verification_method_url) : null,
      credentialCanonicalHash: digest(signed),
      credentialJsonHash: digest(jsonValue(row.credential_json)),
      signedCredentialHash: digest(signed),
      achievementHash: digest(jsonValue(row.achievement_snapshot_json)),
      recipientHash: digest(jsonValue(row.recipient_snapshot_json)),
      issuerHash: digest(jsonValue(row.issuer_snapshot_json)),
      signatureValid,
      imagePath: imagePath || null,
      imageSha256,
    });
  }

  const admin = users.find((user) => user.role === "ADMIN");
  const faculty = users.find((user) => user.role === "FACULTY");
  const passwordHashes = [];
  for (const user of users) {
    passwordHashes.push({
      id: String(user.id),
      email: String(user.email),
      role: String(user.role),
      status: String(user.status),
      passwordHashSha256: sha256(String(user.password_hash)),
    });
  }
  const snapshot = {
    generatedAt: new Date().toISOString(),
    phase,
    database: {
      host: url.hostname,
      port: url.port || "3306",
      name: url.pathname.slice(1),
    },
    appUrl: process.env.APP_URL ?? "http://127.0.0.1:3400",
    migrations: {
      count: migrations.length,
      names: migrations.map((row) => String(row.migration_name)).sort(),
    },
    counts: {
      users: users.length,
      students: students.length,
      departments: departments.length,
      courses: courses.length,
      classes: classes.length,
      enrollments: enrollments.length,
      badgeDefinitions: badgeDefinitions.length,
      badgeVersions: badgeVersions.length,
      badgeAssignments: badgeAssignments.length,
      issuances: issuances.length,
      notifications: notifications.length,
      auditLogs: auditLogs.length,
    },
    passwordHashes,
    knownPasswordChecks: {
      admin: admin ? await verify(String(admin.password_hash), "Synthetic-Pass!2026") : false,
      faculty: faculty ? await verify(String(faculty.password_hash), "Synthetic-Pass!2026") : false,
    },
    users: users.map((user) => {
      const safeUser = { ...user };
      delete safeUser.password_hash;
      return safeUser;
    }),
    students,
    departments,
    courses,
    classes,
    enrollments,
    badgeDefinitions,
    badgeVersions,
    badgeAssignments,
    credentials: credentialRows,
    notifications,
    auditLogs,
    relationships: {
      classCourse: classes.every(
        (row) =>
          row.course_id === null ||
          courses.some((course) => String(course.id) === String(row.course_id)),
      ),
      badgeVersionDefinition: badgeVersions.every((row) =>
        badgeDefinitions.some(
          (definition) => String(definition.id) === String(row.badge_definition_id),
        ),
      ),
      badgeAssignmentClass: badgeAssignments.every((row) =>
        classes.some((rowClass) => String(rowClass.id) === String(row.class_id)),
      ),
      enrollmentClassStudent: enrollments.every(
        (row) =>
          classes.some((rowClass) => String(rowClass.id) === String(row.class_id)) &&
          students.some((student) => String(student.id) === String(row.student_id)),
      ),
    },
    media,
  };
  writeFileSync(out, JSON.stringify(snapshot, null, 2));
  console.log(
    JSON.stringify(
      {
        out,
        phase,
        migrations: snapshot.migrations.count,
        counts: snapshot.counts,
        credentials: snapshot.credentials.map((credential) => ({
          publicId: credential.publicId,
          status: credential.status,
          signatureValid: credential.signatureValid,
        })),
      },
      null,
      2,
    ),
  );
}

main().finally(() => prisma.$disconnect());
