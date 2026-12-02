-- AlterTable
ALTER TABLE `faculty_role_assignments` ADD COLUMN `class_id` VARCHAR(191) NULL,
    MODIFY `scope` ENUM('OWN', 'DEPARTMENT', 'CLASS', 'SCHOOL') NOT NULL DEFAULT 'OWN';

-- CreateTable
CREATE TABLE `faculty_permission_grants` (
    `id` VARCHAR(191) NOT NULL,
    `user_id` VARCHAR(191) NOT NULL,
    `permission` VARCHAR(100) NOT NULL,
    `scope` ENUM('OWN', 'DEPARTMENT', 'CLASS', 'SCHOOL') NOT NULL DEFAULT 'OWN',
    `department_id` VARCHAR(191) NULL,
    `class_id` VARCHAR(191) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `faculty_permission_grants_user_id_idx`(`user_id`),
    INDEX `faculty_permission_grants_permission_idx`(`permission`),
    INDEX `faculty_permission_grants_department_id_idx`(`department_id`),
    INDEX `faculty_permission_grants_class_id_idx`(`class_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `faculty_role_assignments_class_id_idx` ON `faculty_role_assignments`(`class_id`);

-- AddForeignKey
ALTER TABLE `faculty_permission_grants` ADD CONSTRAINT `faculty_permission_grants_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `faculty_permission_grants` ADD CONSTRAINT `faculty_permission_grants_department_id_fkey` FOREIGN KEY (`department_id`) REFERENCES `departments`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `faculty_permission_grants` ADD CONSTRAINT `faculty_permission_grants_class_id_fkey` FOREIGN KEY (`class_id`) REFERENCES `classes`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `faculty_role_assignments` ADD CONSTRAINT `faculty_role_assignments_class_id_fkey` FOREIGN KEY (`class_id`) REFERENCES `classes`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
