ALTER TABLE `notification_delivery_events`
  ADD COLUMN `faculty_notification_id` VARCHAR(191) NULL,
  ADD INDEX `notification_delivery_events_faculty_occurred_idx`(`faculty_notification_id`, `occurred_at`);

ALTER TABLE `notification_delivery_events`
  ADD CONSTRAINT `notification_delivery_events_faculty_notification_id_fkey`
  FOREIGN KEY (`faculty_notification_id`) REFERENCES `faculty_notifications`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
