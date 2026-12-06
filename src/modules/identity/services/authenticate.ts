import "server-only";

import { hash, verify } from "argon2";

import type { Actor, Role } from "../types";

type AccountStatus = "ACTIVE" | "INACTIVE" | "SUSPENDED" | "DELETED";
type AuthenticationUser = Actor & {
  passwordHash: string;
  status: AccountStatus;
  mustChangePassword: boolean;
  temporaryPasswordExpiresAt: Date | null;
};

export type AuthenticationRepository = {
  findByNormalizedEmail(email: string): Promise<AuthenticationUser | null>;
  recordSuccessfulLogin(userId: string): Promise<void>;
  recordLoginAttempt(email: string, success: boolean): Promise<void>;
};

const DUMMY_HASH = await hash("invalid-password-value-used-only-for-timing-equality");

export async function authenticateWithPassword(
  repository: AuthenticationRepository,
  email: string,
  password: string,
): Promise<Actor | null> {
  const normalizedEmail = email.trim().toLowerCase();
  const user = await repository.findByNormalizedEmail(normalizedEmail);
  const passwordMatches = await verify(user?.passwordHash ?? DUMMY_HASH, password).catch(
    () => false,
  );
  const temporaryPasswordActive =
    !user?.mustChangePassword ||
    !user.temporaryPasswordExpiresAt ||
    user.temporaryPasswordExpiresAt > new Date();
  const permitted = Boolean(
    user && passwordMatches && user.status === "ACTIVE" && temporaryPasswordActive,
  );

  await repository.recordLoginAttempt(normalizedEmail, permitted);
  if (!user || !permitted) return null;

  await repository.recordSuccessfulLogin(user.id);
  const { id, name, role, mustChangePassword } = user;
  return { id, name, email: user.email, role: role satisfies Role, mustChangePassword };
}
