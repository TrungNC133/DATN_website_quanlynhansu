-- ====================================================================
-- MIGRATION: KHEN THƯỞNG & KỶ LUẬT TÍCH HỢP TÍNH LƯƠNG
-- Dự án: DATN_QLNS_NEW (Database: smart_hrm)
-- Chạy an toàn nhiều lần (Idempotent) trên dữ liệu hiện có
-- ====================================================================

USE `smart_hrm`;

-- 1. Bảng Hồ sơ Khen thưởng & Kỷ luật (reward_discipline_records)
CREATE TABLE IF NOT EXISTS `reward_discipline_records` (
    `id` INT AUTO_INCREMENT PRIMARY KEY,
    `employee_id` INT NOT NULL COMMENT 'Khóa ngoại liên kết employees.id',
    `record_type` ENUM('Khen thưởng', 'Kỷ luật') NOT NULL COMMENT 'Loại hồ sơ',
    `form` VARCHAR(100) NOT NULL COMMENT 'Hình thức (Thưởng tiền, Giấy khen, Danh hiệu, Khiển trách, ...)',
    `title` VARCHAR(200) NOT NULL COMMENT 'Nội dung ngắn',
    `reason` TEXT NULL COMMENT 'Lý do chi tiết',
    `decision_no` VARCHAR(100) NULL COMMENT 'Số quyết định (tùy chọn)',
    `record_date` DATE NOT NULL COMMENT 'Ngày quyết định',
    `effective_month` INT NULL COMMENT 'Tháng áp dụng tính lương (chỉ dùng cho Thưởng tiền)',
    `effective_year` INT NULL COMMENT 'Năm áp dụng tính lương (chỉ dùng cho Thưởng tiền)',
    `amount` BIGINT NOT NULL DEFAULT 0 COMMENT 'Số tiền thưởng (VND, chỉ dùng cho Thưởng tiền; Kỷ luật luôn = 0)',
    `is_taxable` TINYINT(1) NOT NULL DEFAULT 1 COMMENT 'Có chịu thuế TNCN không (1: có, 0: miễn thuế)',
    `status` ENUM('Pending', 'Approved', 'Rejected', 'Cancelled') NOT NULL DEFAULT 'Pending' COMMENT 'Trạng thái duyệt',
    `created_by` INT NULL COMMENT 'users.id của người tạo',
    `reviewed_by` INT NULL COMMENT 'users.id của người duyệt/từ chối/hủy',
    `reviewed_at` DATETIME NULL COMMENT 'Thời điểm xử lý',
    `review_note` TEXT NULL COMMENT 'Lý do từ chối/hủy hoặc ghi chú duyệt',
    `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX `idx_rd_emp_period` (`employee_id`, `effective_year`, `effective_month`),
    INDEX `idx_rd_type_status` (`record_type`, `status`),
    INDEX `idx_rd_record_date` (`record_date`),
    CONSTRAINT `fk_rd_emp` FOREIGN KEY (`employee_id`) REFERENCES `employees` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT `fk_rd_creator` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT `fk_rd_reviewer` FOREIGN KEY (`reviewed_by`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Bổ sung 3 cột khen thưởng vào bảng payroll_records (idempotent)
SET @has_reward_pay := (
    SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'payroll_records' AND COLUMN_NAME = 'reward_pay'
);
SET @sql_reward_pay := IF(@has_reward_pay = 0,
    'ALTER TABLE `payroll_records` ADD COLUMN `reward_pay` BIGINT NOT NULL DEFAULT 0 COMMENT ''Tổng thưởng tiền chịu thuế từ Khen thưởng (VND)'' AFTER `bonus`',
    'SELECT 1');
PREPARE stmt FROM @sql_reward_pay; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_reward_nontax := (
    SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'payroll_records' AND COLUMN_NAME = 'reward_pay_nontaxable'
);
SET @sql_reward_nontax := IF(@has_reward_nontax = 0,
    'ALTER TABLE `payroll_records` ADD COLUMN `reward_pay_nontaxable` BIGINT NOT NULL DEFAULT 0 COMMENT ''Tổng thưởng tiền không chịu thuế từ Khen thưởng (VND)'' AFTER `reward_pay`',
    'SELECT 1');
PREPARE stmt FROM @sql_reward_nontax; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_reward_detail := (
    SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'payroll_records' AND COLUMN_NAME = 'reward_detail'
);
SET @sql_reward_detail := IF(@has_reward_detail = 0,
    'ALTER TABLE `payroll_records` ADD COLUMN `reward_detail` JSON NULL COMMENT ''Chi tiết từng khoản thưởng tiền trong kỳ'' AFTER `reward_pay_nontaxable`',
    'SELECT 1');
PREPARE stmt FROM @sql_reward_detail; EXECUTE stmt; DEALLOCATE PREPARE stmt;
