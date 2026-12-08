-- HF-03 — centralized academic years, calendars, terms and periods.
-- Additive only. Existing class identifiers, historical academic year/term text,
-- enrollments, badge definitions, issued credentials and signatures are preserved.
-- No current academic period is designated by this migration.

CREATE TABLE `academic_years` (
  `id` VARCHAR(191) NOT NULL,
  `start_year` INTEGER NOT NULL,
  `end_year` INTEGER NOT NULL,
  `label` VARCHAR(20) NOT NULL,
  `available` BOOLEAN NOT NULL DEFAULT true,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  UNIQUE INDEX `academic_years_label_key`(`label`),
  UNIQUE INDEX `academic_years_start_year_end_year_key`(`start_year`, `end_year`),
  INDEX `academic_years_available_label_idx`(`available`, `label`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `academic_calendars` (
  `id` VARCHAR(191) NOT NULL,
  `code` VARCHAR(32) NOT NULL,
  `name` VARCHAR(100) NOT NULL,
  `available` BOOLEAN NOT NULL DEFAULT true,
  `current_period_id` VARCHAR(191) NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  UNIQUE INDEX `academic_calendars_code_key`(`code`),
  UNIQUE INDEX `academic_calendars_current_period_id_key`(`current_period_id`),
  INDEX `academic_calendars_available_code_idx`(`available`, `code`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `academic_terms` (
  `id` VARCHAR(191) NOT NULL,
  `calendar_id` VARCHAR(191) NOT NULL,
  `name` VARCHAR(100) NOT NULL,
  `sequence` INTEGER NOT NULL,
  `available` BOOLEAN NOT NULL DEFAULT true,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  UNIQUE INDEX `academic_terms_calendar_id_name_key`(`calendar_id`, `name`),
  UNIQUE INDEX `academic_terms_calendar_id_sequence_key`(`calendar_id`, `sequence`),
  INDEX `academic_terms_calendar_id_available_sequence_idx`(`calendar_id`, `available`, `sequence`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `academic_periods` (
  `id` VARCHAR(191) NOT NULL,
  `academic_year_id` VARCHAR(191) NOT NULL,
  `term_id` VARCHAR(191) NOT NULL,
  `status` ENUM('OPEN', 'CLOSED') NOT NULL DEFAULT 'OPEN',
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL,
  UNIQUE INDEX `academic_periods_academic_year_id_term_id_key`(`academic_year_id`, `term_id`),
  INDEX `academic_periods_term_id_idx`(`term_id`),
  INDEX `academic_periods_status_idx`(`status`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `academic_terms`
  ADD CONSTRAINT `academic_terms_calendar_id_fkey`
  FOREIGN KEY (`calendar_id`) REFERENCES `academic_calendars`(`id`)
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `academic_periods`
  ADD CONSTRAINT `academic_periods_academic_year_id_fkey`
  FOREIGN KEY (`academic_year_id`) REFERENCES `academic_years`(`id`)
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `academic_periods`
  ADD CONSTRAINT `academic_periods_term_id_fkey`
  FOREIGN KEY (`term_id`) REFERENCES `academic_terms`(`id`)
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `academic_calendars`
  ADD CONSTRAINT `academic_calendars_current_period_id_fkey`
  FOREIGN KEY (`current_period_id`) REFERENCES `academic_periods`(`id`)
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `classes`
  ADD COLUMN `academic_period_id` VARCHAR(191) NULL;

CREATE INDEX `classes_academic_period_id_idx` ON `classes`(`academic_period_id`);

-- Seed the two supported calendar definitions. Terms are idempotent.
INSERT INTO `academic_calendars` (`id`, `code`, `name`, `available`, `created_at`, `updated_at`)
VALUES
  ('calendar-semestral', 'SEMESTRAL', 'Semestral', true, CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3)),
  ('calendar-trimestral', 'TRIMESTRAL', 'Trimestral', true, CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3))
ON DUPLICATE KEY UPDATE `name` = VALUES(`name`);

INSERT INTO `academic_terms`
  (`id`, `calendar_id`, `name`, `sequence`, `available`, `created_at`, `updated_at`)
VALUES
  ('term-semestral-1', 'calendar-semestral', '1st Semester', 1, true, CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3)),
  ('term-semestral-2', 'calendar-semestral', '2nd Semester', 2, true, CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3)),
  ('term-semestral-3', 'calendar-semestral', 'Summer / Midyear', 3, false, CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3)),
  ('term-trimestral-1', 'calendar-trimestral', '1st Trimester', 1, true, CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3)),
  ('term-trimestral-2', 'calendar-trimestral', '2nd Trimester', 2, true, CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3)),
  ('term-trimestral-3', 'calendar-trimestral', '3rd Trimester', 3, true, CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3))
ON DUPLICATE KEY UPDATE `name` = VALUES(`name`), `sequence` = VALUES(`sequence`);

-- Bootstrap the observed institutional year and import any other canonical,
-- consecutive year currently present on classes. No current period is set.
INSERT INTO `academic_years`
  (`id`, `start_year`, `end_year`, `label`, `available`, `created_at`, `updated_at`)
VALUES
  ('year-2026-2027', 2026, 2027, '2026-2027', true, CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3))
ON DUPLICATE KEY UPDATE `label` = VALUES(`label`);

INSERT INTO `academic_years`
  (`id`, `start_year`, `end_year`, `label`, `available`, `created_at`, `updated_at`)
SELECT
  CONCAT('year-', SUBSTRING(`academic_year`, 1, 4), '-', SUBSTRING(`academic_year`, 6, 4)),
  CAST(SUBSTRING(`academic_year`, 1, 4) AS UNSIGNED),
  CAST(SUBSTRING(`academic_year`, 6, 4) AS UNSIGNED),
  `academic_year`,
  true,
  CURRENT_TIMESTAMP(3),
  CURRENT_TIMESTAMP(3)
FROM (SELECT DISTINCT `academic_year` FROM `classes`) AS existing_years
WHERE `academic_year` REGEXP '^[0-9]{4}-[0-9]{4}$'
  AND CAST(SUBSTRING(`academic_year`, 6, 4) AS UNSIGNED)
    = CAST(SUBSTRING(`academic_year`, 1, 4) AS UNSIGNED) + 1
ON DUPLICATE KEY UPDATE `label` = VALUES(`label`);

-- Create every year/term combination. Availability and current designation are
-- intentionally not implied by this seed.
INSERT INTO `academic_periods`
  (`id`, `academic_year_id`, `term_id`, `status`, `created_at`, `updated_at`)
SELECT
  CONCAT('period-', y.`label`, '-', c.`code`, '-', t.`sequence`),
  y.`id`,
  t.`id`,
  'OPEN',
  CURRENT_TIMESTAMP(3),
  CURRENT_TIMESTAMP(3)
FROM `academic_years` y
JOIN `academic_terms` t ON true
JOIN `academic_calendars` c ON c.`id` = t.`calendar_id`
ON DUPLICATE KEY UPDATE `status` = `status`;

-- Backfill only unambiguous legacy labels. "First", "Automated",
-- "Controlled Acceptance" and other unusual labels remain unresolved, keep their
-- original text, and are left without an authoritative period association.
UPDATE `classes` c
JOIN `academic_years` y ON y.`label` = c.`academic_year`
JOIN `academic_calendars` cal ON cal.`code` = 'SEMESTRAL'
JOIN `academic_terms` t ON t.`calendar_id` = cal.`id` AND t.`name` = '1st Semester'
JOIN `academic_periods` p ON p.`academic_year_id` = y.`id` AND p.`term_id` = t.`id`
SET c.`academic_period_id` = p.`id`
WHERE c.`academic_period_id` IS NULL
  AND UPPER(TRIM(c.`term`)) IN
    ('FIRST SEMESTER', '1ST SEMESTER', '1ST SEM', 'FIRST SEM', 'SEMESTER 1', 'SEM 1');

UPDATE `classes` c
JOIN `academic_years` y ON y.`label` = c.`academic_year`
JOIN `academic_calendars` cal ON cal.`code` = 'SEMESTRAL'
JOIN `academic_terms` t ON t.`calendar_id` = cal.`id` AND t.`name` = '2nd Semester'
JOIN `academic_periods` p ON p.`academic_year_id` = y.`id` AND p.`term_id` = t.`id`
SET c.`academic_period_id` = p.`id`
WHERE c.`academic_period_id` IS NULL
  AND UPPER(TRIM(c.`term`)) IN
    ('SECOND SEMESTER', '2ND SEMESTER', '2ND SEM', 'SECOND SEM', 'SEMESTER 2', 'SEM 2');

UPDATE `classes` c
JOIN `academic_years` y ON y.`label` = c.`academic_year`
JOIN `academic_calendars` cal ON cal.`code` = 'SEMESTRAL'
JOIN `academic_terms` t ON t.`calendar_id` = cal.`id` AND t.`name` = 'Summer / Midyear'
JOIN `academic_periods` p ON p.`academic_year_id` = y.`id` AND p.`term_id` = t.`id`
SET c.`academic_period_id` = p.`id`
WHERE c.`academic_period_id` IS NULL
  AND UPPER(TRIM(c.`term`)) IN
    ('SUMMER', 'MIDYEAR', 'MID YEAR', 'SUMMER MIDYEAR', 'SUMMER / MIDYEAR', 'SUMMER/MIDYEAR');

UPDATE `classes` c
JOIN `academic_years` y ON y.`label` = c.`academic_year`
JOIN `academic_calendars` cal ON cal.`code` = 'TRIMESTRAL'
JOIN `academic_terms` t ON t.`calendar_id` = cal.`id` AND t.`name` = '1st Trimester'
JOIN `academic_periods` p ON p.`academic_year_id` = y.`id` AND p.`term_id` = t.`id`
SET c.`academic_period_id` = p.`id`
WHERE c.`academic_period_id` IS NULL
  AND UPPER(TRIM(c.`term`)) IN
    ('FIRST TRIMESTER', '1ST TRIMESTER', '1ST TRIM', 'FIRST TRIM', 'TRIMESTER 1', 'TRIM 1');

UPDATE `classes` c
JOIN `academic_years` y ON y.`label` = c.`academic_year`
JOIN `academic_calendars` cal ON cal.`code` = 'TRIMESTRAL'
JOIN `academic_terms` t ON t.`calendar_id` = cal.`id` AND t.`name` = '2nd Trimester'
JOIN `academic_periods` p ON p.`academic_year_id` = y.`id` AND p.`term_id` = t.`id`
SET c.`academic_period_id` = p.`id`
WHERE c.`academic_period_id` IS NULL
  AND UPPER(TRIM(c.`term`)) IN
    ('SECOND TRIMESTER', '2ND TRIMESTER', '2ND TRIM', 'SECOND TRIM', 'TRIMESTER 2', 'TRIM 2');

UPDATE `classes` c
JOIN `academic_years` y ON y.`label` = c.`academic_year`
JOIN `academic_calendars` cal ON cal.`code` = 'TRIMESTRAL'
JOIN `academic_terms` t ON t.`calendar_id` = cal.`id` AND t.`name` = '3rd Trimester'
JOIN `academic_periods` p ON p.`academic_year_id` = y.`id` AND p.`term_id` = t.`id`
SET c.`academic_period_id` = p.`id`
WHERE c.`academic_period_id` IS NULL
  AND UPPER(TRIM(c.`term`)) IN
    ('THIRD TRIMESTER', '3RD TRIMESTER', '3RD TRIM', 'THIRD TRIM', 'TRIMESTER 3', 'TRIM 3');

ALTER TABLE `classes`
  ADD CONSTRAINT `classes_academic_period_id_fkey`
  FOREIGN KEY (`academic_period_id`) REFERENCES `academic_periods`(`id`)
  ON DELETE RESTRICT ON UPDATE CASCADE;
