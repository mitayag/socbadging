ALTER TABLE `users`
  ADD COLUMN `first_login_at` DATETIME(3) NULL,
  ADD COLUMN `login_status` ENUM('CONFIRMED_NEVER', 'PREVIOUSLY_LOGGED_IN', 'UNKNOWN') NOT NULL DEFAULT 'UNKNOWN';

UPDATE `users` u
SET u.`login_status` = 'PREVIOUSLY_LOGGED_IN'
WHERE u.`role` = 'FACULTY' AND (
  u.`last_login_at` IS NOT NULL OR EXISTS (
    SELECT 1 FROM `audit_logs` a
    WHERE a.`actor_user_id` = u.`id` AND a.`action` = 'AUTH_LOGIN_SUCCEEDED'
  )
);

CREATE TABLE `faculty_activation_tokens` (
  `id` VARCHAR(191) NOT NULL,
  `user_id` VARCHAR(191) NOT NULL,
  `token_hash` VARCHAR(191) NOT NULL,
  `expires_at` DATETIME(3) NOT NULL,
  `used_at` DATETIME(3) NULL,
  `created_by_user_id` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE INDEX `faculty_activation_tokens_token_hash_key`(`token_hash`),
  INDEX `faculty_activation_tokens_user_expires_idx`(`user_id`, `expires_at`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `faculty_notifications` (
  `id` VARCHAR(191) NOT NULL,
  `user_id` VARCHAR(191) NOT NULL,
  `type` ENUM('WELCOME', 'ACTIVATION_RESEND', 'SUSPENDED', 'REACTIVATED') NOT NULL,
  `status` ENUM('PENDING', 'PROCESSING', 'RETRY_SCHEDULED', 'SENT', 'FAILED') NOT NULL DEFAULT 'PENDING',
  `dedupe_key` VARCHAR(191) NOT NULL,
  `recipient_email` VARCHAR(191) NOT NULL,
  `recipient_name` VARCHAR(191) NOT NULL,
  `department_name` VARCHAR(191) NULL,
  `role_summary` TEXT NULL,
  `payload_json` JSON NULL,
  `attempt_count` INTEGER NOT NULL DEFAULT 0,
  `next_attempt_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `claim_token` VARCHAR(191) NULL,
  `claim_expires_at` DATETIME(3) NULL,
  `last_error_category` VARCHAR(50) NULL,
  `safe_diagnostic_code` VARCHAR(100) NULL,
  `provider_message_id` VARCHAR(191) NULL,
  `provider_status` ENUM('ACCEPTED', 'DELIVERED', 'DEFERRED', 'BOUNCED', 'BLOCKED', 'INVALID', 'COMPLAINT') NULL,
  `provider_status_at` DATETIME(3) NULL,
  `sent_at` DATETIME(3) NULL,
  `created_by_user_id` VARCHAR(191) NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  UNIQUE INDEX `faculty_notifications_dedupe_key_key`(`dedupe_key`),
  INDEX `faculty_notifications_status_next_idx`(`status`, `next_attempt_at`),
  INDEX `faculty_notifications_user_created_idx`(`user_id`, `created_at`),
  INDEX `faculty_notifications_claim_expires_idx`(`claim_expires_at`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `faculty_suspension_history` (
  `id` VARCHAR(191) NOT NULL,
  `user_id` VARCHAR(191) NOT NULL,
  `action` ENUM('SUSPENDED', 'REACTIVATED') NOT NULL,
  `previous_status` ENUM('ACTIVE', 'INACTIVE', 'SUSPENDED', 'DELETED') NOT NULL,
  `new_status` ENUM('ACTIVE', 'INACTIVE', 'SUSPENDED', 'DELETED') NOT NULL,
  `reason` TEXT NOT NULL,
  `remarks` TEXT NULL,
  `effective_at` DATETIME(3) NOT NULL,
  `expires_at` DATETIME(3) NULL,
  `actor_user_id` VARCHAR(191) NOT NULL,
  `created_by_scope` VARCHAR(100) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX `faculty_suspension_history_user_created_idx`(`user_id`, `created_at`),
  INDEX `faculty_suspension_history_actor_idx`(`actor_user_id`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `faculty_activation_tokens`
  ADD CONSTRAINT `faculty_activation_tokens_user_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `faculty_notifications`
  ADD CONSTRAINT `faculty_notifications_user_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT `faculty_notifications_creator_fkey` FOREIGN KEY (`created_by_user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `faculty_suspension_history`
  ADD CONSTRAINT `faculty_suspension_history_user_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT `faculty_suspension_history_actor_fkey` FOREIGN KEY (`actor_user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
