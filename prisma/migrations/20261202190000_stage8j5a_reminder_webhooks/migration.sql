ALTER TABLE `notification_delivery_events`
  ADD COLUMN `monitoring_reminder_id` VARCHAR(191) NULL,
  ADD INDEX `notification_delivery_events_monitoring_occurred_idx`(`monitoring_reminder_id`, `occurred_at`);

ALTER TABLE `notification_delivery_events`
  ADD CONSTRAINT `notification_delivery_events_monitoring_reminder_id_fkey`
  FOREIGN KEY (`monitoring_reminder_id`) REFERENCES `monitoring_reminders`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
