"use client";

import { useState } from "react";

type DepartmentOption = { id: string; name: string; code: string | null; status: string };
type CourseOption = { id: string; code: string; title: string; status: string };
type ClassOption = {
  id: string;
  courseCode: string;
  title: string;
  section: string;
  academicYear: string;
};

export function DelegationScopeFields({
  classes,
  courses,
  departments,
  scope,
  departmentId,
  courseId,
  classId,
  showDepartment,
}: {
  classes: ClassOption[];
  courses: CourseOption[];
  departments: DepartmentOption[];
  scope: string;
  departmentId: string;
  courseId: string;
  classId: string;
  showDepartment: boolean;
}) {
  const [currentScope, setCurrentScope] = useState(scope);
  const activeDepartments = departments.filter((department) => department.status === "ACTIVE");

  return (
    <div className="delegation-subsection">
      <div className="form-section-heading">
        <h4>Delegation scope</h4>
        <p className="muted">
          One scope applies to every selected role template and individual permission on this form.
        </p>
      </div>
      <div className="delegation-scope-grid">
        <label className="field">
          Delegation Scope
          <select
            name="delegationScope"
            onChange={(event) => setCurrentScope(event.target.value)}
            value={currentScope}
          >
            <option value="OWN">Own resources</option>
            <option value="DEPARTMENT">Department</option>
            <option value="COURSE">Explicit course</option>
            <option value="CLASS">Explicit class</option>
            <option value="SCHOOL">School-wide</option>
          </select>
        </label>
        {showDepartment && currentScope === "DEPARTMENT" ? (
          <label className="field">
            Department
            <select defaultValue={departmentId} name="departmentId">
              <option value="">Select department</option>
              {activeDepartments.map((department) => (
                <option key={department.id} value={department.id}>
                  {department.code ? `${department.code} · ` : ""}
                  {department.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        {currentScope === "COURSE" ? (
          <label className="field">
            Course
            <select defaultValue={courseId} name="delegationCourseId">
              <option value="">Select course</option>
              {courses
                .filter((course) => course.status === "ACTIVE")
                .map((course) => (
                  <option key={course.id} value={course.id}>
                    {course.code} · {course.title}
                  </option>
                ))}
            </select>
          </label>
        ) : null}
        {currentScope === "CLASS" ? (
          <label className="field">
            Class
            <select defaultValue={classId} name="delegationClassId">
              <option value="">Select class</option>
              {classes.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.courseCode} · {item.title} · {item.section} ({item.academicYear})
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </div>
    </div>
  );
}
