# STAGE-8 AUTHORIZATION MATRIX (8C.1)

**Baseline:** v1.0.0 + Stage 8C/8C.1. Server-side enforcement is mandatory; UI hiding is not a control.

## 1. Roles and scopes

| Role                   | Protected | Assignable | Purpose                                           |
| ---------------------- | --------- | ---------- | ------------------------------------------------- |
| Administrator          | Yes       | No         | Full platform administration; cannot be delegated |
| Standard Faculty       | System    | Yes        | Base faculty capabilities only                    |
| Badge Approver         | System    | Yes        | Review/approve/reject proposals (not own)         |
| Department Chairperson | System    | Yes        | Department monitoring/review                      |
| Program Coordinator    | System    | Yes        | Program/department monitoring/review              |
| Account Support        | System    | Yes        | Scoped faculty password reset                     |
| Custom                 | System    | Yes        | Admin-defined least-privilege role                |

Scopes: **SCHOOL** (all), **DEPARTMENT** (assigned department), **CLASS** (explicit class), **OWN** (actor-owned resource). Individual permission grants can carry the same scopes.

## 2. Effective permission evaluation

1. Administrator = all permissions.
2. Faculty = union of permissions from assigned roles + individual permission grants.
3. A resource action is allowed when at least one assignment/grant with the permission matches:
   - SCHOOL → always;
   - DEPARTMENT → resource department equals the assignment department;
   - CLASS → resource class equals the assignment class;
   - OWN → resource owner equals the actor.
4. No explicit deny rules; permissions are additive. Conflicting assignments are resolved by any matching allow.
5. Revocation is resolved per request; sessions are not force-invalidated (documented latency).

## 3. Delegated capability matrix

| Capability                  | Admin | Badge Approver | Dept Chair    | Account Support | Standard Faculty |
| --------------------------- | ----- | -------------- | ------------- | --------------- | ---------------- |
| Manage roles/permissions    | ✓     | —              | —             | —               | —                |
| Manage departments          | ✓     | —              | —             | —               | —                |
| Approve/reject proposals    | ✓     | ✓ (not own)    | scoped review | —               | —                |
| Review queue                | ✓     | ✓ scoped       | ✓ scoped      | —               | —                |
| Reset faculty password      | ✓     | —              | —             | ✓ scoped        | —                |
| Monitoring view/export      | ✓     | —              | scoped        | —               | —                |
| Manage own classes/badges   | ✓     | ✓              | ✓             | ✓               | ✓                |
| Manage Admin accounts       | ✓     | —              | —             | —               | —                |
| Modify signing keys/secrets | ✓     | —              | —             | —               | —                |
| Alter audit logs            | ✓     | —              | —             | —               | —                |

## 4. Mandatory restrictions

- Delegated roles can only target active FACULTY accounts.
- Administrator role cannot be assigned/modified/deleted through delegation.
- Everyone is denied self-elevation/self-grant; role administration is Admin-only.
- Delegated approvers cannot approve/reject their own proposals.
- Department/class scope mismatches deny the action.
- Delegated password reset cannot target Administrators or out-of-scope faculty; sessions revoked and action audited.
- No role/self-grant through the reset workflow.

## 5. Enforcement points

Server actions, service layer, API routes/exports, bulk operations, direct record access and background processing. Adds scoped checks to badge approval, delegation management, department operations and faculty support.
