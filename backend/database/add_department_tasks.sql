-- Migration: Tạo bảng department_tasks (Giao việc trong phòng ban)
-- An toàn khi chạy lại nhiều lần (CREATE TABLE IF NOT EXISTS).

CREATE TABLE IF NOT EXISTS `department_tasks` (
    `id` INT AUTO_INCREMENT PRIMARY KEY,
    `department` VARCHAR(120) NOT NULL,
    `title` VARCHAR(150) NOT NULL,
    `description` TEXT NULL,
    `assignee_employee_id` INT NOT NULL,
    `created_by_user_id` INT NOT NULL,
    `priority` VARCHAR(20) NOT NULL DEFAULT 'Trung bình',
    `due_date` DATE NOT NULL,
    `status` VARCHAR(30) NOT NULL DEFAULT 'Chưa làm',
    `progress_note` TEXT NULL,
    `review_note` TEXT NULL,
    `completed_at` TIMESTAMP NULL,
    `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX `idx_dt_assignee` (`assignee_employee_id`, `status`),
    INDEX `idx_dt_dept` (`department`, `status`, `due_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
