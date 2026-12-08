-- HF-01 — class soft deletion.
-- Additive only: classes, enrollments, students, courses, badge definitions,
-- credentials and audit records are preserved. Deleted classes are hidden from
-- ordinary listings through `deleted_at`; no rows are hard-deleted.
ALTER TABLE `classes`
  ADD COLUMN `deleted_at` DATETIME(3) NULL;

CREATE INDEX `classes_owner_user_id_status_deleted_at_idx`
  ON `classes`(`owner_user_id`, `status`, `deleted_at`);
