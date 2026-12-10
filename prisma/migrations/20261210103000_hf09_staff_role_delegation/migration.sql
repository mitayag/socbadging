-- HF-09: Add Staff / Non-Faculty account category and staff profile metadata.
-- Additive only. Existing Administrator, Faculty and Student accounts are unchanged.

-- AlterTable
ALTER TABLE `users` MODIFY `role` ENUM('ADMIN', 'FACULTY', 'STAFF', 'STUDENT') NOT NULL;

-- CreateTable
CREATE TABLE `staff_profiles` (
    `user_id` VARCHAR(191) NOT NULL,
    `designation` VARCHAR(191) NULL,
    `department_id` VARCHAR(191) NULL,
    `bio` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `staff_profiles_department_id_idx`(`department_id`),
    PRIMARY KEY (`user_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `staff_profiles` ADD CONSTRAINT `staff_profiles_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `staff_profiles` ADD CONSTRAINT `staff_profiles_department_id_fkey` FOREIGN KEY (`department_id`) REFERENCES `departments`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
