-- HF-05 — separate scheduled Class Code from the centralized Course Code.
-- Additive only. Existing class IDs, course IDs, enrollments, badge definitions,
-- assignments, issued credentials and signatures are preserved.

ALTER TABLE `classes` ADD COLUMN `class_code` VARCHAR(100) NULL;

-- Authoritative legacy evidence: a purely numeric course_code is a scheduled
-- Class Code. Preserve it as class_code while the centralized mapping remains
-- resolved separately. Non-numeric values are not guessed.
UPDATE `classes`
SET `class_code` = `course_code`
WHERE `course_code` REGEXP '^[0-9]+$'
  AND `class_code` IS NULL;

-- Correct the known centralized Course that stored a scheduled Class Code.
-- The Course ID is preserved; only its code/normalized code are corrected.
UPDATE `courses`
SET `code` = '6ADET', `normalized_code` = '6ADET'
WHERE `code` = '2292'
  AND `title` = '6ADET'
  AND NOT EXISTS (SELECT 1 FROM (SELECT `id` FROM `courses` WHERE `normalized_code` = '6ADET') AS existing);

-- Record every mapped-class correction before rewriting the derived fields.
INSERT INTO `audit_logs` (`id`, `actor_user_id`, `action`, `entity_type`, `entity_id`, `context_json`, `created_at`)
SELECT UUID(), NULL, 'class.course_code_corrected', 'Class', c.`id`,
       JSON_OBJECT(
         'source', 'hf05_legacy_correction',
         'previousClassCode', c.`class_code`,
         'previousCourseCode', c.`course_code`,
         'previousTitle', c.`title`,
         'courseId', co.`id`,
         'courseCode', co.`code`,
         'courseTitle', co.`title`
       ),
       NOW(3)
FROM `classes` c
JOIN `courses` co ON co.`id` = c.`course_id`
WHERE c.`course_code` <> co.`code` OR c.`title` <> co.`title`;

-- Course Code and official Course Title are derived from the authoritative
-- centralized Course whenever a class is mapped.
UPDATE `classes` c
JOIN `courses` co ON co.`id` = c.`course_id`
SET c.`course_code` = co.`code`, c.`title` = co.`title`, c.`updated_at` = NOW(3)
WHERE c.`course_code` <> co.`code` OR c.`title` <> co.`title`;

CREATE INDEX `classes_class_code_idx` ON `classes` (`class_code`);
CREATE UNIQUE INDEX `classes_class_code_academic_period_id_key` ON `classes` (`class_code`, `academic_period_id`);
