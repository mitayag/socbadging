import { PermissionPicker } from "@/components/access/permission-picker";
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
  const activeDepartments = departments.filter((department) => department.status === "ACTIVE");

  return (
    <div className="delegation-fields">
      <h3>Delegated roles and permissions</h3>
      <p className="muted">
        Faculty accounts remain Faculty accounts. Select zero or more delegated roles and/or
        individual permissions. The selected scope applies to all delegated capabilities on this
        form.
      </p>
      <fieldset className="permission-group">
        <legend>Role templates</legend>
        <div className="permission-grid">
          {assignableRoles.map((role) => (
            <label className="check-field" key={role.id}>
              <input
                defaultChecked={roleSet.has(role.id)}
                name="roleIds"
                type="checkbox"
                value={role.id}
              />
              <span>
                {role.name}
                <small className="muted">
                  {" "}
                  ({role.permissions.length} permission{role.permissions.length === 1 ? "" : "s"})
                </small>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <PermissionPicker catalogue={permissionCatalogue} selected={selectedPermissions} />
      <div className="form-grid">
        <label className="field">
          Delegation Scope
          <select defaultValue={scope} name="delegationScope">
            <option value="OWN">Own resources</option>
            <option value="DEPARTMENT">Department</option>
            <option value="COURSE">Explicit course</option>
            <option value="CLASS">Explicit class</option>
            <option value="SCHOOL">School-wide</option>
          </select>
        </label>
        <label className="field">
          Course (for course scope)
          <select defaultValue={courseId} name="delegationCourseId">
            <option value="">Not applicable</option>
            {courses
              .filter((course) => course.status === "ACTIVE")
              .map((course) => (
                <option key={course.id} value={course.id}>
                  {course.code} · {course.title}
                </option>
              ))}
          </select>
        </label>
        {showDepartment ? (
          <label className="field">
            Department (for department scope)
            <select defaultValue={departmentId} name="departmentId">
              <option value="">Not applicable</option>
              {activeDepartments.map((department) => (
                <option key={department.id} value={department.id}>
                  {department.code ? `${department.code} · ` : ""}
                  {department.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <label className="field">
          Class (for class scope)
          <select defaultValue={classId} name="delegationClassId">
            <option value="">Not applicable</option>
            {classes.map((item) => (
              <option key={item.id} value={item.id}>
                {item.courseCode} · {item.title} · {item.section} ({item.academicYear})
              </option>
            ))}
          </select>
        </label>
      </div>
    </div>
  );
}
