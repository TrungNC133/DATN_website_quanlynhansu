-- ====================================================================
-- MIGRATION: CHUẨN HÓA LUỒNG ỨNG VIÊN -> NHÂN SỰ -> HỢP ĐỒNG -> TÀI KHOẢN (GĐ1)
-- Dự án: DATN_QLNS_NEW (Database: smart_hrm)
-- Lưu ý: KHÔNG thêm UNIQUE lên contracts/employees ở GĐ1 (làm ở GĐ3 sau khi dọn dữ liệu cũ)
-- Chạy an toàn nhiều lần (Idempotent)
-- ====================================================================

USE `smart_hrm`;

-- 1. Thêm cột employee_id + index cho bảng candidates
SET @has_cand_emp := (
    SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'candidates' AND COLUMN_NAME = 'employee_id'
);
SET @sql_cand_emp := IF(@has_cand_emp = 0,
    'ALTER TABLE `candidates` ADD COLUMN `employee_id` INT NULL COMMENT ''Liên kết employees.id sau khi tuyển dụng'' AFTER `job_id`, ADD INDEX `idx_cand_employee_id` (`employee_id`)',
    'SELECT 1');
PREPARE stmt FROM @sql_cand_emp; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 2. Thêm cột must_change_password cho bảng users
SET @has_must_chg := (
    SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'must_change_password'
);
SET @sql_must_chg := IF(@has_must_chg = 0,
    'ALTER TABLE `users` ADD COLUMN `must_change_password` TINYINT(1) NOT NULL DEFAULT 0 COMMENT ''Bắt buộc đổi mật khẩu ở lần đăng nhập đầu tiên'' AFTER `password`',
    'SELECT 1');
PREPARE stmt FROM @sql_must_chg; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 3. Cho phép employees.gender nhận NULL (không phải hard-code 'Nam')
ALTER TABLE `employees`
    MODIFY COLUMN `gender` ENUM('Nam', 'Nữ', 'Khác') NULL DEFAULT NULL;
