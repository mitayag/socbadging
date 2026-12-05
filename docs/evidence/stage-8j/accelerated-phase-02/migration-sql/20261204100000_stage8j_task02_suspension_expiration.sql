-- Additive enum values only. Existing notification and suspension-history rows are preserved.
ALTER TABLE `faculty_notifications`
  MODIFY `type` ENUM('WELCOME', 'ACTIVATION_RESEND', 'SUSPENDED', 'REACTIVATED', 'EXPIRED') NOT NULL;

ALTER TABLE `faculty_suspension_history`
  MODIFY `action` ENUM('SUSPENDED', 'REACTIVATED', 'EXPIRED') NOT NULL;
