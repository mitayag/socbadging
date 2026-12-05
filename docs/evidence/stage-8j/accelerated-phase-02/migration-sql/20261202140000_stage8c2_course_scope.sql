ALTER TABLE `faculty_role_assignments`
  MODIFY COLUMN `scope` ENUM('OWN', 'DEPARTMENT', 'COURSE', 'CLASS', 'SCHOOL') NOT NULL DEFAULT 'OWN',
  ADD COLUMN `course_id` VARCHAR(191) NULL,
  ADD INDEX `faculty_role_assignments_course_id_idx`(`course_id`);

ALTER TABLE `faculty_permission_grants`
  MODIFY COLUMN `scope` ENUM('OWN', 'DEPARTMENT', 'COURSE', 'CLASS', 'SCHOOL') NOT NULL DEFAULT 'OWN',
  ADD COLUMN `course_id` VARCHAR(191) NULL,
  ADD INDEX `faculty_permission_grants_course_id_idx`(`course_id`);

ALTER TABLE `faculty_role_assignments`
  ADD CONSTRAINT `faculty_role_assignments_course_id_fkey` FOREIGN KEY (`course_id`) REFERENCES `courses`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `faculty_permission_grants`
  ADD CONSTRAINT `faculty_permission_grants_course_id_fkey` FOREIGN KEY (`course_id`) REFERENCES `courses`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
