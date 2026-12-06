import { PermissionPicker } from "@/components/access/permission-picker";
import { DelegationScopeFields } from "@/components/faculty/delegation-scope-fields";
import { permissionCatalogue } from "@/modules/access/services/faculty-permission-service";

type RoleOption = {
  id: string;
  name: string;
  slug: string;
  isProtected: boolean;
  permissions: Array<{ permission: string }>;
};

type ClassOption = {
  id: string;
  courseCode: string;
  title: string;
  section: string;
  academicYear: string;
};

type DepartmentOption = { id: string; name: string; code: string | null; status: string };
type CourseOption = { id: string; code: string; title: string; status: string };

export function FacultyDelegationFields({
  roles,
  classes,
  courses,
  departments,
  selectedRoleIds = [],
  selectedPermissions = [],
  scope = "OWN",
  departmentId = "",
  courseId = "",
  classId = "",
  showDepartment = false,
}: {
  roles: RoleOption[];
  classes: ClassOption[];
  courses: CourseOption[];
  departments: DepartmentOption[];
  selectedRoleIds?: string[];
  selectedPermissions?: string[];
  scope?: string;
  departmentId?: string;
  courseId?: string;
  classId?: string;
  showDepartment?: boolean;
}) {
  const roleSet = new Set(selectedRoleIds);
  const assignableRoles = roles.filter((role) => !role.isProtected);

  return (
    <section className="form-section delegation-fields" aria-labelledby="delegation-fields-heading">
      <div className="form-section-heading">
        <span className="eyebrow">Delegated access</span>
        <h3 id="delegation-fields-heading">Roles, permissions and scope</h3>
        <p className="muted">
          Faculty accounts remain Faculty accounts. Select zero or more delegated roles and/or
          individual permissions. The selected scope applies to all delegated capabilities on this
          form.
        </p>
      </div>
      <div className="delegation-subsection">
        <div className="form-section-heading">
          <h4>Role templates</h4>
          <p className="muted">
            Choose reusable role templates. Permission counts below come from the current system
            catalogue.
          </p>
        </div>
        {assignableRoles.length ? (
          <div className="role-template-grid">
            {assignableRoles.map((role) => (
              <label className="check-field role-template-card" key={role.id}>
                <input
                  defaultChecked={roleSet.has(role.id)}
                  name="roleIds"
                  type="checkbox"
                  value={role.id}
                />
                <span className="role-template-name">
                  <span>{role.name}</span>
                  <small className="role-permission-count">
                    {role.permissions.length} permission{role.permissions.length === 1 ? "" : "s"}
                  </small>
                </span>
              </label>
            ))}
          </div>
        ) : (
          <p className="empty-state">No assignable role templates are available.</p>
        )}
      </div>
      <PermissionPicker catalogue={permissionCatalogue} selected={selectedPermissions} />
      <DelegationScopeFields
        classId={classId}
        classes={classes}
        courseId={courseId}
        courses={courses}
        departmentId={departmentId}
        departments={departments}
        scope={scope}
        showDepartment={showDepartment}
      />
    </section>
  );
}
