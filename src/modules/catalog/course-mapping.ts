export type CourseMappingClass = {
  id: string;
  courseId: string | null;
  courseCode: string;
  title: string;
  deletedAt: Date | null;
};

export type CourseMappingCourse = {
  id: string;
  code: string;
  normalizedCode: string;
  title: string;
  status: "ACTIVE" | "ARCHIVED";
};

export type CourseMappingStatus =
  | "ALREADY_MAPPED"
  | "UNIQUE_CODE_MATCH"
  | "UNIQUE_TITLE_MATCH"
  | "AMBIGUOUS"
  | "UNMAPPED"
  | "INVALID_ASSOCIATION";

export type CourseMappingConfidence = "HIGH" | "MEDIUM" | "NONE";

export type CourseMappingSuggestion = {
  classId: string;
  courseCode: string;
  classTitle: string;
  existingCourseId: string | null;
  existingCourseLabel: string | null;
  proposedCourseId: string | null;
  proposedCourseLabel: string | null;
  confidence: CourseMappingConfidence;
  status: CourseMappingStatus;
  reason: string;
};

export type CourseMappingReport = {
  generatedAt: string;
  totals: {
    classes: number;
    alreadyMapped: number;
    uniqueCodeMatches: number;
    uniqueTitleMatches: number;
    ambiguous: number;
    unmapped: number;
    invalid: number;
    deletedClasses: number;
  };
  suggestions: CourseMappingSuggestion[];
};

export function normalizeCourseMappingKey(value: string) {
  return value.trim().replace(/\s+/g, " ").toLocaleUpperCase("en-US");
}

function courseLabel(course: Pick<CourseMappingCourse, "code" | "title">) {
  return `${course.code} — ${course.title}`;
}

/**
 * Builds a deterministic mapping report without mutating anything. Only a
 * unique, exact course-code match is considered authoritative (HIGH). Unique
 * title matches are reported as MEDIUM and never applied automatically because
 * titles are not a stable identity.
 */
export function buildCourseMappingReport(input: {
  classes: CourseMappingClass[];
  courses: CourseMappingCourse[];
  generatedAt?: Date;
}): CourseMappingReport {
  const coursesById = new Map(input.courses.map((course) => [course.id, course]));
  const coursesByCode = new Map<string, CourseMappingCourse[]>();
  const coursesByTitle = new Map<string, CourseMappingCourse[]>();

  for (const course of input.courses) {
    const codeKey = normalizeCourseMappingKey(course.normalizedCode || course.code);
    const titleKey = normalizeCourseMappingKey(course.title);
    coursesByCode.set(codeKey, [...(coursesByCode.get(codeKey) ?? []), course]);
    coursesByTitle.set(titleKey, [...(coursesByTitle.get(titleKey) ?? []), course]);
  }

  const suggestions: CourseMappingSuggestion[] = [];
  const totals = {
    classes: input.classes.length,
    alreadyMapped: 0,
    uniqueCodeMatches: 0,
    uniqueTitleMatches: 0,
    ambiguous: 0,
    unmapped: 0,
    invalid: 0,
    deletedClasses: 0,
  };

  for (const item of input.classes) {
    if (item.deletedAt) totals.deletedClasses += 1;

    if (item.courseId) {
      const existing = coursesById.get(item.courseId) ?? null;
      if (existing) {
        totals.alreadyMapped += 1;
        suggestions.push({
          classId: item.id,
          courseCode: item.courseCode,
          classTitle: item.title,
          existingCourseId: existing.id,
          existingCourseLabel: courseLabel(existing),
          proposedCourseId: existing.id,
          proposedCourseLabel: courseLabel(existing),
          confidence: "HIGH",
          status: "ALREADY_MAPPED",
          reason: "Class already references a centralized course.",
        });
      } else {
        totals.invalid += 1;
        suggestions.push({
          classId: item.id,
          courseCode: item.courseCode,
          classTitle: item.title,
          existingCourseId: item.courseId,
          existingCourseLabel: null,
          proposedCourseId: null,
          proposedCourseLabel: null,
          confidence: "NONE",
          status: "INVALID_ASSOCIATION",
          reason: "Class references a course that no longer exists.",
        });
      }
      continue;
    }

    const codeKey = normalizeCourseMappingKey(item.courseCode);
    const codeMatches = coursesByCode.get(codeKey) ?? [];
    if (codeMatches.length === 1) {
      const match = codeMatches[0]!;
      totals.uniqueCodeMatches += 1;
      suggestions.push({
        classId: item.id,
        courseCode: item.courseCode,
        classTitle: item.title,
        existingCourseId: null,
        existingCourseLabel: null,
        proposedCourseId: match.id,
        proposedCourseLabel: courseLabel(match),
        confidence: "HIGH",
        status: "UNIQUE_CODE_MATCH",
        reason: "Unique normalized course-code match.",
      });
      continue;
    }
    if (codeMatches.length > 1) {
      totals.ambiguous += 1;
      suggestions.push({
        classId: item.id,
        courseCode: item.courseCode,
        classTitle: item.title,
        existingCourseId: null,
        existingCourseLabel: null,
        proposedCourseId: null,
        proposedCourseLabel: null,
        confidence: "NONE",
        status: "AMBIGUOUS",
        reason: `Multiple centralized courses share the normalized code (${codeMatches.length}).`,
      });
      continue;
    }

    const titleKey = normalizeCourseMappingKey(item.title);
    const titleMatches = coursesByTitle.get(titleKey) ?? [];
    if (titleMatches.length === 1) {
      const match = titleMatches[0]!;
      totals.uniqueTitleMatches += 1;
      suggestions.push({
        classId: item.id,
        courseCode: item.courseCode,
        classTitle: item.title,
        existingCourseId: null,
        existingCourseLabel: null,
        proposedCourseId: match.id,
        proposedCourseLabel: courseLabel(match),
        confidence: "MEDIUM",
        status: "UNIQUE_TITLE_MATCH",
        reason: "Unique exact title match only. Requires authorized review before applying.",
      });
      continue;
    }
    if (titleMatches.length > 1) {
      totals.ambiguous += 1;
      suggestions.push({
        classId: item.id,
        courseCode: item.courseCode,
        classTitle: item.title,
        existingCourseId: null,
        existingCourseLabel: null,
        proposedCourseId: null,
        proposedCourseLabel: null,
        confidence: "NONE",
        status: "AMBIGUOUS",
        reason: `Multiple centralized courses share the exact title (${titleMatches.length}).`,
      });
      continue;
    }

    totals.unmapped += 1;
    suggestions.push({
      classId: item.id,
      courseCode: item.courseCode,
      classTitle: item.title,
      existingCourseId: null,
      existingCourseLabel: null,
      proposedCourseId: null,
      proposedCourseLabel: null,
      confidence: "NONE",
      status: "UNMAPPED",
      reason: "No centralized course matches the class code or exact title.",
    });
  }

  return {
    generatedAt: (input.generatedAt ?? new Date()).toISOString(),
    totals,
    suggestions,
  };
}
