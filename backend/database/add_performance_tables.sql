-- Migration: Tạo bảng performance_periods và performance_forms (Đánh giá hiệu suất)
-- An toàn khi chạy lại nhiều lần (CREATE TABLE IF NOT EXISTS).

CREATE TABLE IF NOT EXISTS `performance_periods` (
    `id` INT AUTO_INCREMENT PRIMARY KEY,
    `name` VARCHAR(100) NOT NULL,
    `period_type` VARCHAR(20) NOT NULL,
    `start_date` DATE NOT NULL,
    `end_date` DATE NOT NULL,
    `deadline` DATE NOT NULL,
    `scope_type` VARCHAR(20) NOT NULL DEFAULT 'all',
    `scope_value` VARCHAR(120) NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Nháp',
    `config_snapshot` TEXT NULL,
    `created_by` INT NOT NULL,
    `opened_at` TIMESTAMP NULL,
    `finalized_by` INT NULL,
    `finalized_at` TIMESTAMP NULL,
    `reopen_note` TEXT NULL,
    `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY `uq_perf_period_scope` (`period_type`, `start_date`, `end_date`, `scope_type`, `scope_value`),
    INDEX `idx_perf_period_status` (`status`, `start_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `performance_forms` (
    `id` INT AUTO_INCREMENT PRIMARY KEY,
    `period_id` INT NOT NULL,
    `employee_id` INT NOT NULL,
    `department` VARCHAR(120) NOT NULL,
    `evaluator_type` VARCHAR(20) NOT NULL,
    `evaluator_user_id` INT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Chưa chấm',
    `scores` TEXT NULL,
    `attendance_score` DECIMAL(3,1) NULL,
    `attendance_stats` TEXT NULL,
    `total_score` DECIMAL(4,2) NULL,
    `grade` CHAR(1) NULL,
    `strengths` TEXT NULL,
    `improvements` TEXT NULL,
    `submitted_by` INT NULL,
    `submitted_at` TIMESTAMP NULL,
    `skip_reason` TEXT NULL,
    `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY `uq_perf_form_period_emp` (`period_id`, `employee_id`),
    INDEX `idx_perf_form_eval` (`period_id`, `evaluator_type`, `status`),
    INDEX `idx_perf_form_dept` (`period_id`, `department`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
