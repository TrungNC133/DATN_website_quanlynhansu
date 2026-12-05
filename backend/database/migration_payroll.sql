-- ====================================================================
-- MIGRATION: CHỨC NĂNG TÍNH LƯƠNG ĐƠN GIẢN (MVP PAYROLL)
-- Dự án: DATN_QLNS_NEW (Database: smart_hrm)
-- Chạy an toàn nhiều lần (Idempotent) trên dữ liệu hiện có
-- ====================================================================

USE `smart_hrm`;

-- 1. Bổ sung cột user_id vào bảng employees nếu chưa có (liên kết 1-1 tới users.id để tra cứu chấm công & JWT)
SET @col_exists := (
    SELECT COUNT(*)
    FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'employees'
      AND COLUMN_NAME = 'user_id'
);
SET @add_col_sql := IF(
    @col_exists = 0,
    'ALTER TABLE `employees` ADD COLUMN `user_id` INT NULL UNIQUE COMMENT ''Liên kết 1-1 tới users.id để tính công & xác thực JWT''',
    'SELECT 1'
);
PREPARE stmt FROM @add_col_sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

UPDATE `employees` e
INNER JOIN `users` u ON e.`full_name` = u.`employee_name`
SET e.`user_id` = u.`id`
WHERE e.`user_id` IS NULL;

-- 2. Bảng Hồ sơ lương nhân viên (salary_profiles)
CREATE TABLE IF NOT EXISTS `salary_profiles` (
    `id` INT AUTO_INCREMENT PRIMARY KEY,
    `employee_id` INT NOT NULL UNIQUE COMMENT 'Khóa ngoại liên kết employees.id',
    `base_salary` BIGINT NOT NULL DEFAULT 0 COMMENT 'Lương cơ bản hợp đồng (VND, số nguyên)',
    `allowance` BIGINT NOT NULL DEFAULT 0 COMMENT 'Phụ cấp cố định/tháng (VND, số nguyên)',
    `dependents_count` INT NOT NULL DEFAULT 0 COMMENT 'Số người phụ thuộc',
    `has_insurance` TINYINT(1) NOT NULL DEFAULT 1 COMMENT 'Có đóng bảo hiểm (1: có, 0: không; Thử việc mặc định 0)',
    `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT `fk_salary_profile_emp` FOREIGN KEY (`employee_id`) REFERENCES `employees` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Khởi tạo sẵn salary_profiles cho toàn bộ nhân viên hiện có từ cột employees.salary
-- Nhân viên có status = 'Thử việc' mặc định has_insurance = 0, còn lại mặc định 1
INSERT INTO `salary_profiles` (`employee_id`, `base_salary`, `allowance`, `dependents_count`, `has_insurance`)
SELECT
    e.`id`,
    CAST(ROUND(COALESCE(e.`salary`, 0)) AS SIGNED),
    0,
    0,
    CASE WHEN e.`status` = 'Thử việc' THEN 0 ELSE 1 END
FROM `employees` e
ON DUPLICATE KEY UPDATE
    `employee_id` = VALUES(`employee_id`);

-- 3. Bảng Kỳ lương (payroll_periods)
CREATE TABLE IF NOT EXISTS `payroll_periods` (
    `id` INT AUTO_INCREMENT PRIMARY KEY,
    `month` INT NOT NULL COMMENT 'Tháng (1-12)',
    `year` INT NOT NULL COMMENT 'Năm (VD: 2026)',
    `status` ENUM('Nháp', 'Đã chốt') NOT NULL DEFAULT 'Nháp' COMMENT 'Trạng thái kỳ lương',
    `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY `uq_payroll_period_month_year` (`month`, `year`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Bảng Chi tiết lương từng nhân viên trong kỳ (payroll_records)
CREATE TABLE IF NOT EXISTS `payroll_records` (
    `id` INT AUTO_INCREMENT PRIMARY KEY,
    `period_id` INT NOT NULL COMMENT 'Khóa ngoại tới payroll_periods.id',
    `employee_id` INT NOT NULL COMMENT 'Khóa ngoại tới employees.id',
    `work_days` INT NOT NULL DEFAULT 0 COMMENT 'Số công thực tế trong tháng',
    `standard_days` INT NOT NULL DEFAULT 26 COMMENT 'Số công chuẩn của kỳ',
    `base_salary` BIGINT NOT NULL DEFAULT 0 COMMENT 'Snapshot lương cơ bản hợp đồng tại thời điểm tính (VND)',
    `base_pay` BIGINT NOT NULL DEFAULT 0 COMMENT 'Lương theo ngày công (VND)',
    `allowance` BIGINT NOT NULL DEFAULT 0 COMMENT 'Phụ cấp cố định (VND)',
    `bonus` BIGINT NOT NULL DEFAULT 0 COMMENT 'Thưởng nhập tay (VND)',
    `deduction` BIGINT NOT NULL DEFAULT 0 COMMENT 'Khấu trừ nhập tay (VND)',
    `gross` BIGINT NOT NULL DEFAULT 0 COMMENT 'Tổng thu nhập gross (VND)',
    `insurance` BIGINT NOT NULL DEFAULT 0 COMMENT 'Bảo hiểm NLĐ đóng (VND)',
    `taxable_income` BIGINT NOT NULL DEFAULT 0 COMMENT 'Thu nhập tính thuế TNCN (VND)',
    `tax` BIGINT NOT NULL DEFAULT 0 COMMENT 'Thuế TNCN phải nộp (VND)',
    `net_pay` BIGINT NOT NULL DEFAULT 0 COMMENT 'Lương thực nhận (VND)',
    `note` TEXT NULL COMMENT 'Ghi chú của HR',
    `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY `uq_payroll_period_employee` (`period_id`, `employee_id`),
    CONSTRAINT `fk_payroll_rec_period` FOREIGN KEY (`period_id`) REFERENCES `payroll_periods` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT `fk_payroll_rec_emp` FOREIGN KEY (`employee_id`) REFERENCES `employees` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ====================================================================
-- DỮ LIỆU MẪU THÁNG 10/2026 (ĐÃ CHỐT) ĐỒNG BỘ 100% VỚI BẢNG employees & attendances
-- ====================================================================
UPDATE `salary_profiles` SET `allowance` = 500000, `dependents_count` = 0 WHERE `employee_id` = 1;
UPDATE `salary_profiles` SET `allowance` = 1000000, `dependents_count` = 0 WHERE `employee_id` = 5;
UPDATE `salary_profiles` SET `allowance` = 800000, `dependents_count` = 1 WHERE `employee_id` = 8;
UPDATE `salary_profiles` SET `allowance` = 1200000, `dependents_count` = 1 WHERE `employee_id` = 12;
UPDATE `salary_profiles` SET `allowance` = 500000, `dependents_count` = 0 WHERE `employee_id` = 14;
UPDATE `salary_profiles` SET `allowance` = 1500000, `dependents_count` = 1 WHERE `employee_id` = 16;
UPDATE `salary_profiles` SET `allowance` = 1000000, `dependents_count` = 1 WHERE `employee_id` = 17;
UPDATE `salary_profiles` SET `allowance` = 3000000, `dependents_count` = 2 WHERE `employee_id` = 19;
UPDATE `salary_profiles` SET `allowance` = 1000000, `dependents_count` = 0 WHERE `employee_id` = 22;
UPDATE `salary_profiles` SET `allowance` = 800000, `dependents_count` = 1 WHERE `employee_id` = 23;
UPDATE `salary_profiles` SET `allowance` = 1500000, `dependents_count` = 2 WHERE `employee_id` = 25;

INSERT INTO `payroll_periods` (`month`, `year`, `status`) VALUES (10, 2026, 'Đã chốt') ON DUPLICATE KEY UPDATE `status` = VALUES(`status`);
SET @oct_period_id := (SELECT `id` FROM `payroll_periods` WHERE `month` = 10 AND `year` = 2026 LIMIT 1);

INSERT INTO `payroll_records` (`period_id`, `employee_id`, `work_days`, `standard_days`, `base_salary`, `base_pay`, `allowance`, `bonus`, `deduction`, `gross`, `insurance`, `taxable_income`, `tax`, `net_pay`, `note`) VALUES
(@oct_period_id, 1, 26, 26, 10000000, 10000000, 500000, 500000, 0, 11000000, 1050000, 0, 0, 9950000, 'Thưởng hoàn thành giao diện tuyển dụng T10'),
(@oct_period_id, 2, 26, 26, 10000000, 10000000, 0, 0, 0, 10000000, 1050000, 0, 0, 8950000, NULL),
(@oct_period_id, 3, 26, 26, 14000000, 14000000, 0, 0, 0, 14000000, 1470000, 0, 0, 12530000, NULL),
(@oct_period_id, 4, 26, 26, 18000000, 18000000, 0, 0, 0, 18000000, 1890000, 610000, 30500, 16079500, NULL),
(@oct_period_id, 5, 26, 26, 22000000, 22000000, 1000000, 1500000, 0, 24500000, 2310000, 6690000, 334500, 21855500, 'Thưởng tối ưu hiệu năng API Backend'),
(@oct_period_id, 6, 25, 26, 9500000, 9134615, 0, 0, 0, 9134615, 0, 0, 0, 9134615, 'Nhân viên thử việc (25/26 công, không trích BH)'),
(@oct_period_id, 7, 26, 26, 6000000, 6000000, 0, 0, 0, 6000000, 0, 0, 0, 6000000, NULL),
(@oct_period_id, 8, 25, 26, 20000000, 19230769, 800000, 0, 200000, 19830769, 2100000, 0, 0, 17730769, 'Nghỉ 1 ngày việc riêng + khấu trừ quỹ phòng Design'),
(@oct_period_id, 9, 26, 26, 11000000, 11000000, 0, 0, 0, 11000000, 1155000, 0, 0, 9845000, NULL),
(@oct_period_id, 10, 26, 26, 12000000, 12000000, 0, 0, 0, 12000000, 1260000, 0, 0, 10740000, NULL),
(@oct_period_id, 11, 26, 26, 8000000, 8000000, 0, 0, 0, 8000000, 840000, 0, 0, 7160000, NULL),
(@oct_period_id, 12, 25, 26, 25000000, 24038462, 1200000, 0, 0, 25238462, 2625000, 913462, 45673, 22567789, NULL),
(@oct_period_id, 13, 25, 26, 11000000, 10576923, 0, 0, 150000, 10426923, 1155000, 0, 0, 9271923, 'Nghỉ không lương 1 ngày trong kỳ T10'),
(@oct_period_id, 14, 26, 26, 13500000, 13500000, 500000, 0, 0, 14000000, 1417500, 0, 0, 12582500, NULL),
(@oct_period_id, 15, 26, 26, 11000000, 11000000, 0, 0, 0, 11000000, 1155000, 0, 0, 9845000, NULL),
(@oct_period_id, 16, 26, 26, 28000000, 28000000, 1500000, 2000000, 0, 31500000, 2940000, 6860000, 343000, 28217000, 'Thưởng quản lý dự án quý IV'),
(@oct_period_id, 17, 26, 26, 26000000, 26000000, 1000000, 1000000, 0, 28000000, 2730000, 3570000, 178500, 25091500, 'Thưởng chuyên cần (0 đi muộn) & báo cáo thuế quý'),
(@oct_period_id, 18, 26, 26, 8500000, 8500000, 0, 0, 0, 8500000, 892500, 0, 0, 7607500, NULL),
(@oct_period_id, 19, 26, 26, 60000000, 60000000, 3000000, 0, 0, 63000000, 4914000, 30186000, 2537200, 55548800, 'Áp trần lương đóng BHXH/BHYT/BHTN theo quy định'),
(@oct_period_id, 21, 26, 26, 11000000, 11000000, 0, 0, 0, 11000000, 0, 0, 0, 11000000, NULL),
(@oct_period_id, 22, 26, 26, 35000000, 35000000, 1000000, 0, 0, 36000000, 3675000, 16825000, 1182500, 31142500, NULL),
(@oct_period_id, 23, 26, 26, 17000000, 17000000, 800000, 1000000, 0, 18800000, 1785000, 0, 0, 17015000, 'Thưởng trực vận hành hạ tầng máy chủ (0 đi muộn)'),
(@oct_period_id, 24, 26, 26, 9000000, 9000000, 0, 0, 0, 9000000, 945000, 0, 0, 8055000, NULL),
(@oct_period_id, 25, 25, 26, 32000000, 30769231, 1500000, 3000000, 0, 35269231, 3360000, 4009231, 200462, 31708769, 'Thưởng vượt chỉ tiêu doanh số B2B tháng 10'),
(@oct_period_id, 26, 26, 26, 10500000, 10500000, 0, 0, 0, 10500000, 1102500, 0, 0, 9397500, NULL),
(@oct_period_id, 27, 26, 26, 12500000, 12500000, 0, 0, 0, 12500000, 1312500, 0, 0, 11187500, NULL)
ON DUPLICATE KEY UPDATE `work_days` = VALUES(`work_days`), `standard_days` = VALUES(`standard_days`), `base_salary` = VALUES(`base_salary`), `base_pay` = VALUES(`base_pay`), `allowance` = VALUES(`allowance`), `bonus` = VALUES(`bonus`), `deduction` = VALUES(`deduction`), `gross` = VALUES(`gross`), `insurance` = VALUES(`insurance`), `taxable_income` = VALUES(`taxable_income`), `tax` = VALUES(`tax`), `net_pay` = VALUES(`net_pay`), `note` = VALUES(`note`);
