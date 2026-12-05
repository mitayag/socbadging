-- Additive backup notification schema. Existing backup and notification rows are preserved.
ALTER TABLE `backup_jobs`
  ADD COLUMN `verification_status` ENUM('NOT_VERIFIED', 'PASSED', 'FAILED') NOT NULL DEFAULT 'NOT_VERIFIED';

ALTER TABLE `notification_delivery_events`
  ADD COLUMN `backup_notification_id` VARCHAR(191) NULL;

CREATE TABLE `backup_notification_settings` (
  `id` VARCHAR(32) NOT NULL DEFAULT 'default',
  `enabled` BOOLEAN NOT NULL DEFAULT true,
  `notify_on_success` BOOLEAN NOT NULL DEFAULT true,
  `notify_on_failure` BOOLEAN NOT NULL DEFAULT true,
  `notify_on_verification_failure` BOOLEAN NOT NULL DEFAULT true,
  `notify_on_storage_warning` BOOLEAN NOT NULL DEFAULT true,
  `notify_on_restore_drill` BOOLEAN NOT NULL DEFAULT true,
  `cooldown_minutes` INTEGER NOT NULL DEFAULT 60,
  `recipient_user_ids` JSON NOT NULL,
  `updated_by_user_id` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `backup_notifications` (
  `id` VARCHAR(191) NOT NULL,
  `event_type` ENUM('BACKUP_SUCCEEDED', 'BACKUP_FAILED', 'VERIFICATION_FAILED', 'OFFSITE_REPLICATION_FAILED', 'INSUFFICIENT_STORAGE', 'SCHEDULE_MISSED', 'RESTORE_DRILL_PASSED', 'RESTORE_DRILL_FAILED') NOT NULL,
  `status` ENUM('PENDING', 'PROCESSING', 'RETRY_SCHEDULED', 'SENT', 'FAILED') NOT NULL DEFAULT 'PENDING',
  `dedupe_key` VARCHAR(191) NOT NULL,
  `backup_job_id` VARCHAR(191) NULL,
  `backup_drill_id` VARCHAR(191) NULL,
  `recipient_user_id` VARCHAR(191) NOT NULL,
  `recipient_email` VARCHAR(191) NOT NULL,
  `recipient_name` VARCHAR(191) NOT NULL,
  `subject` VARCHAR(191) NOT NULL,
  `payload_json` JSON NOT NULL,
  `attempt_count` INTEGER NOT NULL DEFAULT 0,
  `next_attempt_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `claim_token` VARCHAR(191) NULL,
  `claim_expires_at` DATETIME(3) NULL,
  `last_error_category` VARCHAR(50) NULL,
  `safe_diagnostic_code` VARCHAR(100) NULL,
  `provider_message_id` VARCHAR(191) NULL,
  `provider_status` ENUM('ACCEPTED', 'DELIVERED', 'DEFERRED', 'BOUNCED', 'BLOCKED', 'INVALID', 'COMPLAINT') NULL,
  `provider_status_at` DATETIME(3) NULL,
  `smtp_accepted_at` DATETIME(3) NULL,
  `sent_at` DATETIME(3) NULL,
  `created_by_user_id` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  UNIQUE INDEX `backup_notifications_dedupe_key_key`(`dedupe_key`),
  INDEX `backup_notifications_status_next_attempt_at_idx`(`status`, `next_attempt_at`),
  INDEX `backup_notifications_claim_expires_at_idx`(`claim_expires_at`),
  INDEX `backup_notifications_recipient_user_id_created_at_idx`(`recipient_user_id`, `created_at`),
  INDEX `backup_notifications_event_type_created_at_idx`(`event_type`, `created_at`),
  INDEX `backup_notifications_backup_job_id_created_at_idx`(`backup_job_id`, `created_at`),
  INDEX `backup_notifications_backup_drill_id_created_at_idx`(`backup_drill_id`, `created_at`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE INDEX `notification_delivery_events_backup_occurred_idx`
  ON `notification_delivery_events`(`backup_notification_id`, `occurred_at`);

ALTER TABLE `backup_notification_settings`
  ADD CONSTRAINT `backup_notification_settings_updated_by_user_id_fkey` FOREIGN KEY (`updated_by_user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `backup_notifications`
  ADD CONSTRAINT `backup_notifications_backup_job_id_fkey` FOREIGN KEY (`backup_job_id`) REFERENCES `backup_jobs`(`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT `backup_notifications_backup_drill_id_fkey` FOREIGN KEY (`backup_drill_id`) REFERENCES `backup_restore_drills`(`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT `backup_notifications_recipient_user_id_fkey` FOREIGN KEY (`recipient_user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT `backup_notifications_created_by_user_id_fkey` FOREIGN KEY (`created_by_user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `notification_delivery_events`
  ADD CONSTRAINT `notification_delivery_events_backup_notification_id_fkey` FOREIGN KEY (`backup_notification_id`) REFERENCES `backup_notifications`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
