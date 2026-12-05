ALTER TABLE `student_accounts`
  ADD COLUMN `first_login_at` DATETIME(3) NULL,
  ADD COLUMN `last_login_at` DATETIME(3) NULL;

CREATE TABLE `enrollment_notifications` (
  `id` VARCHAR(191) NOT NULL,
  `student_id` VARCHAR(191) NOT NULL,
  `class_id` VARCHAR(191) NOT NULL,
  `type` ENUM('STUDENT_WELCOME', 'STUDENT_REMOVED') NOT NULL,
  `status` ENUM('PENDING', 'PROCESSING', 'RETRY_SCHEDULED', 'SENT', 'FAILED') NOT NULL DEFAULT 'PENDING',
  `dedupe_key` VARCHAR(191) NOT NULL,
  `recipient_email` VARCHAR(191) NOT NULL,
  `recipient_first_name` VARCHAR(191) NOT NULL,
  `student_number` VARCHAR(100) NOT NULL,
  `course_code` VARCHAR(100) NOT NULL,
  `class_title` VARCHAR(191) NOT NULL,
  `section` VARCHAR(100) NOT NULL,
  `term` VARCHAR(100) NOT NULL,
  `academic_year` VARCHAR(20) NOT NULL,
  `faculty_name` VARCHAR(191) NOT NULL,
  `effective_at` DATETIME(3) NOT NULL,
  `portal_url` VARCHAR(2048) NOT NULL,
  `support_contact` VARCHAR(2048) NULL,
  `queued_by_user_id` VARCHAR(191) NULL,
  `attempt_count` INTEGER NOT NULL DEFAULT 0,
  `next_attempt_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `claim_token` VARCHAR(191) NULL,
  `claim_expires_at` DATETIME(3) NULL,
  `last_error_category` VARCHAR(50) NULL,
  `safe_diagnostic_code` VARCHAR(100) NULL,
  `provider_message_id` VARCHAR(191) NULL,
  `provider_status` ENUM('ACCEPTED', 'DELIVERED', 'DEFERRED', 'BOUNCED', 'BLOCKED', 'INVALID', 'COMPLAINT') NULL,
  `sent_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  UNIQUE INDEX `enrollment_notifications_dedupe_key_key`(`dedupe_key`),
  INDEX `enrollment_notifications_status_next_attempt_idx`(`status`, `next_attempt_at`),
  INDEX `enrollment_notifications_claim_expires_idx`(`claim_expires_at`),
  INDEX `enrollment_notifications_student_created_idx`(`student_id`, `created_at`),
  INDEX `enrollment_notifications_class_created_idx`(`class_id`, `created_at`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `enrollment_notifications`
  ADD CONSTRAINT `enrollment_notifications_student_id_fkey` FOREIGN KEY (`student_id`) REFERENCES `students`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT `enrollment_notifications_class_id_fkey` FOREIGN KEY (`class_id`) REFERENCES `classes`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
