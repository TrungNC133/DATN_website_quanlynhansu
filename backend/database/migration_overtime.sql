-- ====================================================================
-- MIGRATION: TĂNG CA (OVERTIME) TÍCH HỢP TÍNH LƯƠNG
-- Dự án: DATN_QLNS_NEW (Database: smart_hrm)
-- Chạy an toàn nhiều lần (Idempotent) trên dữ liệu hiện có
-- ====================================================================

USE `smart_hrm`;

-- 1. Bảng Danh sách ngày lễ (holidays)
CREATE TABLE IF NOT EXISTS `holidays` (
    `id` INT AUTO_INCREMENT PRIMARY KEY,
    `date` DATE NOT NULL UNIQUE COMMENT 'Ngày lễ (YYYY-MM-DD)',
    `name` VARCHAR(150) NOT NULL COMMENT 'Tên ngày lễ',
    `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX `idx_holiday_date` (`date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Bảng Đơn đăng ký tăng ca (overtime_requests)
-- Dùng đúng bộ trạng thái của Nghỉ phép (Pending, Approved, Rejected) + Cancelled (Hủy)
CREATE TABLE IF NOT EXISTS `overtime_requests` (
    `id` INT AUTO_INCREMENT PRIMARY KEY,
    `employee_id` INT NOT NULL COMMENT 'Khóa ngoại liên kết employees.id',
    `work_date` DATE NOT NULL COMMENT 'Ngày đăng ký tăng ca',
    `requested_hours` DECIMAL(4, 1) NOT NULL COMMENT 'Số giờ nhân viên đăng ký (bội số 0.5)',
    `approved_hours` DECIMAL(4, 1) NULL COMMENT 'Số giờ HR/Admin duyệt (mặc định = requested_hours khi duyệt)',
    `ot_type` ENUM('Ngày thường', 'Ngày nghỉ hằng tuần', 'Ngày lễ') NOT NULL DEFAULT 'Ngày thường' COMMENT 'Loại ngày tăng ca tự xác định',
    `reason` TEXT NULL COMMENT 'Lý do tăng ca',
    `status` ENUM('Pending', 'Approved', 'Rejected', 'Cancelled') NOT NULL DEFAULT 'Pending' COMMENT 'Trạng thái đơn',
    `reviewed_by` INT NULL COMMENT 'users.id của HR/Admin duyệt/từ chối',
    `reviewed_at` DATETIME NULL COMMENT 'Thời điểm duyệt/từ chối',
    `review_note` TEXT NULL COMMENT 'Lý do từ chối hoặc ghi chú duyệt',
    `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX `idx_ot_emp_date` (`employee_id`, `work_date`),
    INDEX `idx_ot_status` (`status`),
    INDEX `idx_ot_work_date` (`work_date`),
    CONSTRAINT `fk_ot_req_emp` FOREIGN KEY (`employee_id`) REFERENCES `employees` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT `fk_ot_req_reviewer` FOREIGN KEY (`reviewed_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Bổ sung các cột tăng ca vào bảng payroll_records (idempotent)
SET @has_ot_hours := (
    SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'payroll_records' AND COLUMN_NAME = 'ot_hours'
);
SET @sql_ot_hours := IF(@has_ot_hours = 0,
    'ALTER TABLE `payroll_records` ADD COLUMN `ot_hours` DECIMAL(5, 1) NOT NULL DEFAULT 0.0 COMMENT ''Tổng giờ tăng ca được tính tiền'' AFTER `allowance`',
    'SELECT 1');
PREPARE stmt FROM @sql_ot_hours; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_ot_pay := (
    SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'payroll_records' AND COLUMN_NAME = 'ot_pay'
);
SET @sql_ot_pay := IF(@has_ot_pay = 0,
    'ALTER TABLE `payroll_records` ADD COLUMN `ot_pay` BIGINT NOT NULL DEFAULT 0 COMMENT ''Tổng tiền tăng ca (VND)'' AFTER `ot_hours`',
    'SELECT 1');
PREPARE stmt FROM @sql_ot_pay; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_ot_exempt := (
    SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'payroll_records' AND COLUMN_NAME = 'ot_exempt'
);
SET @sql_ot_exempt := IF(@has_ot_exempt = 0,
    'ALTER TABLE `payroll_records` ADD COLUMN `ot_exempt` BIGINT NOT NULL DEFAULT 0 COMMENT ''Phần tiền tăng ca miễn thuế TNCN (VND)'' AFTER `ot_pay`',
    'SELECT 1');
PREPARE stmt FROM @sql_ot_exempt; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_ot_detail := (
    SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'payroll_records' AND COLUMN_NAME = 'ot_detail'
);
SET @sql_ot_detail := IF(@has_ot_detail = 0,
    'ALTER TABLE `payroll_records` ADD COLUMN `ot_detail` JSON NULL COMMENT ''Chi tiết tăng ca từng ngày trong kỳ'' AFTER `ot_exempt`',
    'SELECT 1');
PREPARE stmt FROM @sql_ot_detail; EXECUTE stmt; DEALLOCATE PREPARE stmt;
