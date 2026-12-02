CREATE TABLE `monitoring_reminders` (
  `id` VARCHAR(191) NOT NULL,
  `dedupe_key` VARCHAR(191) NOT NULL,
  `recipient_user_id` VARCHAR(191) NOT NULL,
  `recipient_email` VARCHAR(191) NOT NULL,
  `recipient_name` VARCHAR(191) NOT NULL,
  `requirements_json` JSON NOT NULL,
  `status` ENUM('PENDING', 'PROCESSING', 'RETRY_SCHEDULED', 'SENT', 'FAILED') NOT NULL DEFAULT 'PENDING',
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
  UNIQUE INDEX `monitoring_reminders_dedupe_key_key`(`dedupe_key`),
  INDEX `monitoring_reminders_status_next_idx`(`status`, `next_attempt_at`),
  INDEX `monitoring_reminders_recipient_created_idx`(`recipient_user_id`, `created_at`),
  INDEX `monitoring_reminders_claim_expires_idx`(`claim_expires_at`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `monitoring_reminders`
  ADD CONSTRAINT `monitoring_reminders_recipient_fkey` FOREIGN KEY (`recipient_user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT `monitoring_reminders_creator_fkey` FOREIGN KEY (`created_by_user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
