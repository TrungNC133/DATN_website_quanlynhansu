-- Migration Giai đoạn 4: Thưởng KPI theo xếp loại đánh giá hiệu suất, nối vào tính lương
-- An toàn khi chạy nhiều lần (idempotent) trên MySQL 8.x

DROP PROCEDURE IF EXISTS `sp_add_kpi_payroll_columns`;
DELIMITER $$
CREATE PROCEDURE `sp_add_kpi_payroll_columns`()
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'salary_profiles' AND COLUMN_NAME = 'kpi_bonus_base'
    ) THEN
        ALTER TABLE `salary_profiles`
            ADD COLUMN `kpi_bonus_base` BIGINT NOT NULL DEFAULT 0 AFTER `allowance`;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'payroll_records' AND COLUMN_NAME = 'kpi_pay'
    ) THEN
        ALTER TABLE `payroll_records`
            ADD COLUMN `kpi_pay` BIGINT NOT NULL DEFAULT 0 AFTER `reward_detail`;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'payroll_records' AND COLUMN_NAME = 'kpi_detail'
    ) THEN
        ALTER TABLE `payroll_records`
            ADD COLUMN `kpi_detail` JSON NULL AFTER `kpi_pay`;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'performance_periods' AND COLUMN_NAME = 'apply_payroll_month'
    ) THEN
        ALTER TABLE `performance_periods`
            ADD COLUMN `apply_payroll_month` INT NULL AFTER `reopen_note`;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'performance_periods' AND COLUMN_NAME = 'apply_payroll_year'
    ) THEN
        ALTER TABLE `performance_periods`
            ADD COLUMN `apply_payroll_year` INT NULL AFTER `apply_payroll_month`;
    END IF;
END$$
DELIMITER ;

CALL `sp_add_kpi_payroll_columns`();
DROP PROCEDURE IF EXISTS `sp_add_kpi_payroll_columns`;
