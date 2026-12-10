import "server-only";

import type { Actor, Role } from "../types";

export class AuthorizationError extends Error {
  constructor(message = "Authentication required") {
    super(message);
    this.name = "AuthorizationError";
  }
}

export function requireAuthenticated(actor: Actor | null | undefined): Actor {
  if (!actor) throw new AuthorizationError();
  return actor;
}

export function requireRole(actor: Actor | null | undefined, allowed: Role | Role[]): Actor {
  const authenticated = requireAuthenticated(actor);
  const roles = Array.isArray(allowed) ? allowed : [allowed];
  if (authenticated.mustChangePassword && !roles.includes("STUDENT")) {
    throw new AuthorizationError("Password replacement required");
  }
  if (!roles.includes(authenticated.role)) {
    const label = roles.length === 1 && roles[0] === "ADMIN" ? "Administrator" : "Authorized role";
    throw new AuthorizationError(`${label} access required`);
  }
  return authenticated;
}

/**
 * Internal portal accounts. Faculty retain teaching/administrative access; Staff
 * only reach modules that explicitly authorize them by permission.
 */
export function requireStaff(actor: Actor | null | undefined): Actor {
  return requireRole(actor, ["ADMIN", "FACULTY"]);
}

/** Administrator, Faculty or Staff / Non-Faculty internal account. */
export function requireInternalActor(actor: Actor | null | undefined): Actor {
  return requireRole(actor, ["ADMIN", "FACULTY", "STAFF"]);
}

export function requireStudent(actor: Actor | null | undefined): Actor {
  return requireRole(actor, "STUDENT");
}

export function requireClassOwner(actor: Actor | null | undefined, ownerUserId: string): Actor {
  const authenticated = requireRole(actor, "FACULTY");
  if (authenticated.id !== ownerUserId) {
    throw new AuthorizationError("Class owner access required");
  }
  return authenticated;
}
