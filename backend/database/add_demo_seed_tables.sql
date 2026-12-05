-- Migration: Bảng theo dõi dữ liệu mẫu (demo_seed_batches & demo_seed_rows)
-- An toàn khi chạy nhiều lần (idempotent)

CREATE TABLE IF NOT EXISTS `demo_seed_batches` (
    `id` INT AUTO_INCREMENT PRIMARY KEY,
    `created_by` INT NOT NULL,
    `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    `date_from` DATE NOT NULL,
    `date_to` DATE NOT NULL,
    `modules` VARCHAR(100) NOT NULL DEFAULT 'attendance',
    `status` VARCHAR(20) NOT NULL DEFAULT 'Đã tạo',
    `summary` TEXT NULL,
    `undone_at` TIMESTAMP NULL,
    INDEX `idx_demo_batch_status` (`status`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `demo_seed_rows` (
    `id` INT AUTO_INCREMENT PRIMARY KEY,
    `batch_id` INT NOT NULL,
    `table_name` VARCHAR(64) NOT NULL,
    `row_id` INT NOT NULL,
    `extra` TEXT NULL,
    `row_snapshot` VARCHAR(255) NULL,
    INDEX `idx_demo_rows_batch_table` (`batch_id`, `table_name`),
    CONSTRAINT `fk_demo_rows_batch` FOREIGN KEY (`batch_id`) REFERENCES `demo_seed_batches` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
