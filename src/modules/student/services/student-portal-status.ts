export type StudentPortalStatus =
  | "ACTIVE"
  | "PENDING_ACTIVATION"
  | "ACTIVATION_EXPIRED"
  | "DISABLED"
  | "NO_PORTAL_ACCOUNT"
  | "UNKNOWN_ACTIVATION_HISTORY";

export type StudentLoginLifecycle = "CONFIRMED_NEVER" | "PREVIOUSLY_LOGGED_IN" | "UNKNOWN";

export type StudentPortalStatusTone =
  "active" | "pending" | "expired" | "disabled" | "missing" | "unknown";

export type StudentPortalToken = {
  expiresAt: Date;
  usedAt: Date | null;
};

export type StudentPortalAccount = {
  activatedAt: Date | null;
  firstLoginAt: Date | null;
  lastLoginAt: Date | null;
  loginStatus: StudentLoginLifecycle;
  createdAt: Date | null;
  user: {
    email: string;
    status: "ACTIVE" | "INACTIVE" | "SUSPENDED" | "DELETED";
  };
};

export type StudentPortalStatusInput = {
  now?: Date;
  account: StudentPortalAccount | null;
  activationTokens?: StudentPortalToken[];
};

export type StudentPortalStatusResult = {
  status: StudentPortalStatus;
  lifecycle: StudentLoginLifecycle;
  label: string;
  tone: StudentPortalStatusTone;
  description: string;
  canResetPassword: boolean;
  resetBlockedReason: string | null;
  loginUsername: string | null;
  accountCreatedAt: Date | null;
  activatedAt: Date | null;
  activationExpiresAt: Date | null;
  lastLoginAt: Date | null;
};

export type StatusMeta = {
  label: string;
  tone: StudentPortalStatusTone;
  description: string;
  canResetPassword: boolean;
  resetBlockedReason: string | null;
};

const statusMeta: Record<StudentPortalStatus, StatusMeta> = {
  ACTIVE: {
    label: "Active",
    tone: "active",
    description: "Portal access is enabled.",
    canResetPassword: true,
    resetBlockedReason: null,
  },
  PENDING_ACTIVATION: {
    label: "Pending Activation",
    tone: "pending",
    description: "The student has not activated a portal account yet.",
    canResetPassword: false,
    resetBlockedReason:
      "This student has not activated a portal account yet. Resend the welcome email to send a fresh activation link.",
  },
  ACTIVATION_EXPIRED: {
    label: "Activation Expired",
    tone: "expired",
    description: "The activation link expired before the account was activated.",
    canResetPassword: false,
    resetBlockedReason:
      "The activation link has expired. Resend the welcome email to send a fresh activation link.",
  },
  DISABLED: {
    label: "Disabled",
    tone: "disabled",
    description: "Portal access has been administratively disabled or suspended.",
    canResetPassword: false,
    resetBlockedReason:
      "The portal account is disabled. Reactivate the account before resetting the password.",
  },
  NO_PORTAL_ACCOUNT: {
    label: "No Portal Account",
    tone: "missing",
    description: "This student record has no portal account or activation invitation.",
    canResetPassword: false,
    resetBlockedReason:
      "This student does not have a portal account. Send an invitation first, then reset the password after activation.",
  },
  UNKNOWN_ACTIVATION_HISTORY: {
    label: "Unknown Activation History",
    tone: "unknown",
    description:
      "The portal account exists, but no reliable activation or successful sign-in evidence is recorded.",
    canResetPassword: true,
    resetBlockedReason: null,
  },
};

export const studentPortalStatusOrder: StudentPortalStatus[] = [
  "ACTIVE",
  "PENDING_ACTIVATION",
  "ACTIVATION_EXPIRED",
  "DISABLED",
  "NO_PORTAL_ACCOUNT",
  "UNKNOWN_ACTIVATION_HISTORY",
];

export function studentPortalStatusMeta(status: StudentPortalStatus): StatusMeta {
  return statusMeta[status];
}

export function resolveStudentLoginLifecycle(
  account: Pick<
    StudentPortalAccount,
    "activatedAt" | "firstLoginAt" | "lastLoginAt" | "loginStatus"
  >,
): StudentLoginLifecycle {
  if (account.lastLoginAt !== null || account.firstLoginAt !== null) return "PREVIOUSLY_LOGGED_IN";
  if (account.loginStatus === "PREVIOUSLY_LOGGED_IN") return "PREVIOUSLY_LOGGED_IN";
  if (account.loginStatus === "CONFIRMED_NEVER") return "CONFIRMED_NEVER";
  return "UNKNOWN";
}

function latestUnusedExpiry(tokens: StudentPortalToken[]): Date | null {
  const unused = tokens
    .filter((token) => token.usedAt === null)
    .sort((left, right) => right.expiresAt.getTime() - left.expiresAt.getTime());
  return unused[0]?.expiresAt ?? null;
}

function hasActiveActivation(tokens: StudentPortalToken[], now: Date): boolean {
  return tokens.some((token) => token.usedAt === null && token.expiresAt.getTime() > now.getTime());
}

function hasUnusedActivation(tokens: StudentPortalToken[]): boolean {
  return tokens.some((token) => token.usedAt === null);
}

export function resolveStudentPortalStatus(
  input: StudentPortalStatusInput,
): StudentPortalStatusResult {
  const now = input.now ?? new Date();
  const tokens = input.activationTokens ?? [];

  if (input.account) {
    const lifecycle = resolveStudentLoginLifecycle(input.account);
    const enabled = input.account.user.status === "ACTIVE";
    const hasActivationEvidence = input.account.activatedAt !== null || lifecycle !== "UNKNOWN";

    let status: StudentPortalStatus;
    if (!enabled) status = "DISABLED";
    else if (!hasActivationEvidence) status = "UNKNOWN_ACTIVATION_HISTORY";
    else status = "ACTIVE";

    return {
      status,
      lifecycle,
      ...statusMeta[status],
      loginUsername: input.account.user.email,
      accountCreatedAt: input.account.createdAt,
      activatedAt: input.account.activatedAt,
      activationExpiresAt: null,
      lastLoginAt: input.account.lastLoginAt,
    };
  }

  let status: StudentPortalStatus;
  if (hasActiveActivation(tokens, now)) status = "PENDING_ACTIVATION";
  else if (hasUnusedActivation(tokens)) status = "ACTIVATION_EXPIRED";
  else status = "NO_PORTAL_ACCOUNT";

  return {
    status,
    lifecycle: "CONFIRMED_NEVER",
    ...statusMeta[status],
    loginUsername: null,
    accountCreatedAt: null,
    activatedAt: null,
    activationExpiresAt: latestUnusedExpiry(tokens),
    lastLoginAt: null,
  };
}

export function studentLifecycleLabel(lifecycle: StudentLoginLifecycle): string {
  if (lifecycle === "PREVIOUSLY_LOGGED_IN") return "Previously signed in";
  if (lifecycle === "CONFIRMED_NEVER") return "Confirmed never signed in";
  return "Unknown";
}
