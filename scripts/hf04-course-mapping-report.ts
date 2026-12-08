import "dotenv/config";

import {
  applyLegacyCourseMapping,
  getLegacyCourseMappingReport,
} from "@/modules/catalog/services/course-mapping-service";
import type { Actor } from "@/modules/identity/types";
import { prisma } from "@/platform/db/prisma";

async function main() {
  const apply = process.argv.includes("--apply");
  const requestedEmail = process.env.HF04_MAPPING_ACTOR_EMAIL?.trim();
  const admin = requestedEmail
    ? await prisma.user.findUnique({ where: { email: requestedEmail } })
    : await prisma.user.findFirst({
        where: { role: "ADMIN", status: "ACTIVE" },
        orderBy: { createdAt: "asc" },
      });
  if (!admin || admin.role !== "ADMIN") {
    throw new Error("An active Administrator actor is required for the mapping report.");
  }
  const actor: Actor = {
    id: admin.id,
    name: admin.name,
    email: admin.email,
    role: "ADMIN",
  };
  const report = await getLegacyCourseMappingReport(actor);
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  if (apply) {
    const result = await applyLegacyCourseMapping(actor, report);
    process.stderr.write(
      `Applied ${result.applied} unique code-based class-to-course mapping(s).\n`,
    );
  }
  await prisma.$disconnect();
}

main().catch(async (error) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  await prisma.$disconnect();
  process.exitCode = 1;
});
