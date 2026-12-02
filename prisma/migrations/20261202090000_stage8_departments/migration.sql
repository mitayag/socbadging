-- AlterTable
ALTER TABLE `departments` ADD COLUMN `code` VARCHAR(50) NULL,
    ADD COLUMN `description` TEXT NULL,
    ADD COLUMN `head_user_id` VARCHAR(191) NULL;

-- CreateIndex
CREATE UNIQUE INDEX `departments_code_key` ON `departments`(`code`);

-- CreateIndex
CREATE INDEX `departments_code_idx` ON `departments`(`code`);

-- AddForeignKey
ALTER TABLE `departments` ADD CONSTRAINT `departments_head_user_id_fkey` FOREIGN KEY (`head_user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
