CREATE TABLE `backup_jobs` (
  `id` VARCHAR(191) NOT NULL,
  `type` ENUM('MANUAL','SCHEDULED','PRE_UPGRADE') NOT NULL DEFAULT 'MANUAL',
  `status` ENUM('QUEUED','RUNNING','SUCCEEDED','VERIFIED','FAILED','DELETED') NOT NULL DEFAULT 'QUEUED',
  `artifact_name` VARCHAR(255) NULL,
  `checksum_sha256` CHAR(64) NULL,
  `size_bytes` BIGINT NULL,
  `encrypted` BOOLEAN NOT NULL DEFAULT true,
  `requested_by_user_id` VARCHAR(191) NOT NULL,
  `started_at` DATETIME(3) NULL,
  `finished_at` DATETIME(3) NULL,
  `verified_at` DATETIME(3) NULL,
  `error_code` VARCHAR(100) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  INDEX `backup_jobs_status_created_idx`(`status`,`created_at`),
  INDEX `backup_jobs_type_created_idx`(`type`,`created_at`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `backup_schedules` (
  `id` VARCHAR(191) NOT NULL,
  `enabled` BOOLEAN NOT NULL DEFAULT false,
  `interval_hours` INTEGER NOT NULL DEFAULT 24,
  `retention_days` INTEGER NOT NULL DEFAULT 30,
  `offsite_path` VARCHAR(2048) NULL,
  `last_run_at` DATETIME(3) NULL,
  `next_run_at` DATETIME(3) NULL,
  `updated_by_user_id` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `backup_restore_drills` (
  `id` VARCHAR(191) NOT NULL,
  `backup_job_id` VARCHAR(191) NOT NULL,
  `status` ENUM('QUEUED','RUNNING','PASSED','FAILED') NOT NULL DEFAULT 'QUEUED',
  `result` TEXT NULL,
  `requested_by_user_id` VARCHAR(191) NOT NULL,
  `started_at` DATETIME(3) NULL,
  `finished_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX `backup_restore_drills_status_created_idx`(`status`,`created_at`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `backup_jobs`
  ADD CONSTRAINT `backup_jobs_requester_fkey` FOREIGN KEY (`requested_by_user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `backup_schedules`
  ADD CONSTRAINT `backup_schedules_updater_fkey` FOREIGN KEY (`updated_by_user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `backup_restore_drills`
  ADD CONSTRAINT `backup_restore_drills_job_fkey` FOREIGN KEY (`backup_job_id`) REFERENCES `backup_jobs`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT `backup_restore_drills_requester_fkey` FOREIGN KEY (`requested_by_user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
