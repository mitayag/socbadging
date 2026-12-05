CREATE TABLE `required_badge_mappings` (
  `id` VARCHAR(191) NOT NULL,
  `course_id` VARCHAR(191) NOT NULL,
  `term` VARCHAR(100) NULL,
  `grading_period` VARCHAR(100) NOT NULL,
  `badge_definition_id` VARCHAR(191) NOT NULL,
  `deadline_at` DATETIME(3) NULL,
  `active` BOOLEAN NOT NULL DEFAULT true,
  `created_by_user_id` VARCHAR(191) NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  UNIQUE INDEX `required_badge_mappings_course_term_period_badge_key`(`course_id`, `term`, `grading_period`, `badge_definition_id`),
  INDEX `required_badge_mappings_course_active_idx`(`course_id`, `active`),
  INDEX `required_badge_mappings_badge_idx`(`badge_definition_id`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `monitoring_non_issuance_reasons` (
  `id` VARCHAR(191) NOT NULL,
  `class_id` VARCHAR(191) NOT NULL,
  `student_id` VARCHAR(191) NULL,
  `badge_definition_id` VARCHAR(191) NOT NULL,
  `category` ENUM('NOT_ELIGIBLE', 'EXEMPT', 'INCOMPLETE', 'TRANSFER', 'WITHDRAWN', 'OTHER') NOT NULL,
  `note` TEXT NULL,
  `created_by_user_id` VARCHAR(191) NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  UNIQUE INDEX `monitoring_reasons_class_student_badge_key`(`class_id`, `student_id`, `badge_definition_id`),
  INDEX `monitoring_reasons_class_badge_idx`(`class_id`, `badge_definition_id`),
  INDEX `monitoring_reasons_student_idx`(`student_id`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `required_badge_mappings`
  ADD CONSTRAINT `required_badge_mappings_course_fkey` FOREIGN KEY (`course_id`) REFERENCES `courses`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT `required_badge_mappings_badge_fkey` FOREIGN KEY (`badge_definition_id`) REFERENCES `badge_definitions`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT `required_badge_mappings_creator_fkey` FOREIGN KEY (`created_by_user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `monitoring_non_issuance_reasons`
  ADD CONSTRAINT `monitoring_reasons_class_fkey` FOREIGN KEY (`class_id`) REFERENCES `classes`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT `monitoring_reasons_student_fkey` FOREIGN KEY (`student_id`) REFERENCES `students`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT `monitoring_reasons_badge_fkey` FOREIGN KEY (`badge_definition_id`) REFERENCES `badge_definitions`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT `monitoring_reasons_creator_fkey` FOREIGN KEY (`created_by_user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
