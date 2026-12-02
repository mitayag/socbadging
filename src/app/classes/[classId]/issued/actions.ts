"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { AuthorizationError, requireRole } from "@/modules/identity/policies/authorization";
import { getCurrentActor } from "@/modules/identity/services/current-actor";
import {
  issueDirectBadge,
  type DirectIssueActionState,
} from "@/modules/issuance/services/direct-issuance-service";
import { writeStructuredLog } from "@/platform/logging/structured-log";

const identifierSchema = z
  .string()
  .trim()
  .min(1)
  .max(191)
  .regex(/^[A-Za-z0-9_-]+$/);

async function currentFaculty() {
  return requireRole(await getCurrentActor(), "FACULTY");
}

const directIssuanceFormSchema = z.object({
  classId: identifierSchema,
  badgeTemplateId: identifierSchema,
  studentIds: z.array(identifierSchema).min(1).max(100),
});

export async function directIssueBadgeAction(
  _previousState: DirectIssueActionState,
  formData: FormData,
): Promise<DirectIssueActionState> {
  let actor;
  try {
    actor = await currentFaculty();
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return { status: "error", message: "You are not authorized to issue badges." };
    }
    throw error;
  }

  const parsed = directIssuanceFormSchema.safeParse({
    classId: formData.get("classId"),
    badgeTemplateId: formData.get("badgeTemplateId"),
    studentIds: formData.getAll("studentIds").map(String),
  });
  if (!parsed.success) {
    return { status: "error", message: "Select a badge and at least one eligible student." };
  }

  try {
    const summary = await issueDirectBadge(actor, parsed.data);
    revalidatePath(`/classes/${parsed.data.classId}/issued`);
    revalidatePath("/issued");
    return {
      status: "summary",
      message:
        summary.failed || summary.skipped
          ? "Direct issuance completed with some students skipped or failed. Review the summary."
          : "Direct issuance completed successfully.",
      summary,
    };
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return { status: "error", message: "You are not authorized to issue this badge." };
    }
    writeStructuredLog("issuance.direct_action_error", {
      errorName: error instanceof Error ? error.name : "Unknown",
    });
    return {
      status: "error",
      message: error instanceof Error ? error.message : "Direct issuance could not be completed.",
    };
  }
}
