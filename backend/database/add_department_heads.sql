-- Migration: Tạo bảng department_heads (chỉ định Trưởng phòng ban)
-- Mỗi phòng ban tối đa 1 trưởng phòng (UNIQUE department), mỗi nhân viên tối đa trưởng 1 phòng (UNIQUE employee_id).
-- An toàn khi chạy lại nhiều lần (CREATE TABLE IF NOT EXISTS).

CREATE TABLE IF NOT EXISTS `department_heads` (
    `id` INT AUTO_INCREMENT PRIMARY KEY,
    `department` VARCHAR(120) NOT NULL,
    `employee_id` INT NOT NULL,
    `assigned_by` INT NULL,
    `assigned_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY `uq_dh_department` (`department`),
    UNIQUE KEY `uq_dh_employee` (`employee_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
