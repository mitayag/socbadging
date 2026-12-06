-- Task 10 — automated Faculty password reset.
-- Additive only: existing accounts, password hashes, roles, permissions, and
-- historical credentials are preserved.
ALTER TABLE `users`
  ADD COLUMN `temporary_password_expires_at` DATETIME(3) NULL,
  ADD COLUMN `password_reset_generation` INTEGER NOT NULL DEFAULT 0;

ALTER TABLE `faculty_notifications`
  ADD COLUMN `payload_encrypted` TEXT NULL;

ALTER TABLE `faculty_notifications`
  MODIFY COLUMN `type` ENUM('WELCOME', 'ACTIVATION_RESEND', 'SUSPENDED', 'REACTIVATED', 'EXPIRED', 'PASSWORD_RESET') NOT NULL;
