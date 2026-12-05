-- ============================================================================
-- MIGRATION: TRANG "TÀI KHOẢN CỦA TÔI" (AVATAR & LỊCH SỬ THAY ĐỔI TÀI KHOẢN)
-- An toàn khi chạy lặp lại (idempotent).
-- ============================================================================

-- 1. Bảng lưu lịch sử thay đổi thông tin tài khoản (TUYỆT ĐỐI không lưu mật khẩu)
CREATE TABLE IF NOT EXISTS `account_change_logs` (
    `id` INT AUTO_INCREMENT PRIMARY KEY,
    `user_id` INT NOT NULL,
    `field` VARCHAR(64) NOT NULL,
    `old_value` TEXT NULL,
    `new_value` TEXT NULL,
    `changed_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    `ip` VARCHAR(64) NULL,
    INDEX `idx_acl_user_changed` (`user_id`, `changed_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Thêm cột users.avatar_url nếu chưa tồn tại
DROP PROCEDURE IF EXISTS sp_migrate_account_columns;

DELIMITER $$

CREATE PROCEDURE sp_migrate_account_columns()
BEGIN
    DECLARE v_col_exists INT DEFAULT 0;

    SELECT COUNT(*) INTO v_col_exists
    FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'users'
      AND COLUMN_NAME = 'avatar_url';

    IF v_col_exists = 0 THEN
        ALTER TABLE `users`
            ADD COLUMN `avatar_url` VARCHAR(255) NULL COMMENT 'Đường dẫn ảnh đại diện chính (/uploads/avatars/...)';
    END IF;
END$$

DELIMITER ;

CALL sp_migrate_account_columns();
DROP PROCEDURE IF EXISTS sp_migrate_account_columns;
