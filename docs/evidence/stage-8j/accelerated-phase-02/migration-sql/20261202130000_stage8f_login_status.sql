ALTER TABLE `student_accounts`
  ADD COLUMN `login_status` ENUM('CONFIRMED_NEVER', 'PREVIOUSLY_LOGGED_IN', 'UNKNOWN') NOT NULL DEFAULT 'UNKNOWN';

ALTER TABLE `enrollment_notifications`
  ADD COLUMN `activation_token_id` VARCHAR(191) NULL;

UPDATE `student_accounts` sa
INNER JOIN `users` u ON u.`id` = sa.`user_id`
SET sa.`login_status` = 'PREVIOUSLY_LOGGED_IN'
WHERE sa.`first_login_at` IS NOT NULL
   OR EXISTS (
     SELECT 1 FROM `audit_logs` a
     WHERE a.`actor_user_id` = u.`id` AND a.`action` = 'AUTH_LOGIN_SUCCEEDED'
   );
