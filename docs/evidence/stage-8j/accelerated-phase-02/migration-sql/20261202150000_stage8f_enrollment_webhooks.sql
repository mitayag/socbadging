ALTER TABLE `enrollment_notifications`
  ADD COLUMN `provider_status_at` DATETIME(3) NULL;

ALTER TABLE `notification_delivery_events`
  ADD COLUMN `enrollment_notification_id` VARCHAR(191) NULL,
  ADD INDEX `notification_delivery_events_enrollment_occurred_idx`(`enrollment_notification_id`, `occurred_at`);

ALTER TABLE `notification_delivery_events`
  ADD CONSTRAINT `notification_delivery_events_enrollment_notification_id_fkey`
  FOREIGN KEY (`enrollment_notification_id`) REFERENCES `enrollment_notifications`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
