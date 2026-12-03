CREATE TABLE `faculty_account_authorizations` (
  `id` VARCHAR(191) NOT NULL,
  `actor_user_id` VARCHAR(191) NOT NULL,
  `target_user_id` VARCHAR(191) NOT NULL,
  `permission` VARCHAR(100) NOT NULL,
  `granted_by_user_id` VARCHAR(191) NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE INDEX `faculty_account_authorizations_actor_target_perm_key`(`actor_user_id`,`target_user_id`,`permission`),
  INDEX `faculty_account_authorizations_target_idx`(`target_user_id`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `backup_download_grants` (
  `id` VARCHAR(191) NOT NULL,
  `token_hash` VARCHAR(191) NOT NULL,
  `user_id` VARCHAR(191) NOT NULL,
  `backup_job_id` VARCHAR(191) NOT NULL,
  `expires_at` DATETIME(3) NOT NULL,
  `used_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE INDEX `backup_download_grants_token_hash_key`(`token_hash`),
  INDEX `backup_download_grants_user_job_expires_idx`(`user_id`,`backup_job_id`,`expires_at`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `faculty_account_authorizations`
  ADD CONSTRAINT `faculty_account_auth_actor_fkey` FOREIGN KEY (`actor_user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT `faculty_account_auth_target_fkey` FOREIGN KEY (`target_user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT `faculty_account_auth_grantor_fkey` FOREIGN KEY (`granted_by_user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `backup_download_grants`
  ADD CONSTRAINT `backup_download_grants_user_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT `backup_download_grants_job_fkey` FOREIGN KEY (`backup_job_id`) REFERENCES `backup_jobs`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
