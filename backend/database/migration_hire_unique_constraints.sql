-- ============================================================================
-- GIAI ĐOẠN 3: MIGRATION THÊM RÀNG BUỘC UNIQUE CHỐNG TRÙNG (AN TOÀN, IDEMPOTENT)
-- Chạy SAU KHI đã chạy cleanup_recruitment_data.sql và xác nhận hết dữ liệu trùng.
-- Cơ chế an toàn:
--   - Nếu ràng buộc đã tồn tại -> bỏ qua và báo thông tin.
--   - Nếu vẫn còn dữ liệu trùng -> BỎ QUA việc thêm ràng buộc đó và in CẢNH BÁO (không gây lỗi).
-- ============================================================================

DROP PROCEDURE IF EXISTS sp_add_hire_unique_constraints;

DELIMITER $$

CREATE PROCEDURE sp_add_hire_unique_constraints()
BEGIN
    DECLARE v_idx_exists INT DEFAULT 0;
    DECLARE v_dup_count INT DEFAULT 0;

    -- 1. UNIQUE(employee_id, contract_type, start_date) trên bảng contracts
    SELECT COUNT(*) INTO v_idx_exists
    FROM INFORMATION_SCHEMA.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'contracts'
      AND INDEX_NAME = 'uq_contracts_emp_type_start';

    IF v_idx_exists > 0 THEN
        SELECT 'BO QUA: contracts.uq_contracts_emp_type_start da ton tai.' AS status_message;
    ELSE
        SELECT COUNT(*) INTO v_dup_count
        FROM (
            SELECT 1
            FROM contracts
            GROUP BY employee_id, contract_type, start_date
            HAVING COUNT(*) > 1
        ) t;

        IF v_dup_count > 0 THEN
            SELECT CONCAT('CANH BAO: Con ', v_dup_count, ' nhom hop dong trung (employee_id, contract_type, start_date). Bo qua them UNIQUE tren contracts.') AS status_message;
        ELSE
            ALTER TABLE contracts
                ADD CONSTRAINT uq_contracts_emp_type_start
                UNIQUE (employee_id, contract_type, start_date);
            SELECT 'THANH CONG: Da them UNIQUE(employee_id, contract_type, start_date) tren contracts.' AS status_message;
        END IF;
    END IF;

    -- 2. UNIQUE(user_id) trên bảng employees (MySQL cho phép nhiều giá trị NULL)
    SET v_idx_exists = 0;
    SET v_dup_count = 0;

    SELECT COUNT(*) INTO v_idx_exists
    FROM INFORMATION_SCHEMA.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'employees'
      AND INDEX_NAME = 'uq_employees_user_id';

    IF v_idx_exists > 0 THEN
        SELECT 'BO QUA: employees.uq_employees_user_id da ton tai.' AS status_message;
    ELSE
        SELECT COUNT(*) INTO v_dup_count
        FROM (
            SELECT 1
            FROM employees
            WHERE user_id IS NOT NULL
            GROUP BY user_id
            HAVING COUNT(*) > 1
        ) t;

        IF v_dup_count > 0 THEN
            SELECT CONCAT('CANH BAO: Con ', v_dup_count, ' gia tri user_id bi trung trong employees. Bo qua them UNIQUE tren employees.') AS status_message;
        ELSE
            ALTER TABLE employees
                ADD CONSTRAINT uq_employees_user_id
                UNIQUE (user_id);
            SELECT 'THANH CONG: Da them UNIQUE(user_id) tren employees.' AS status_message;
        END IF;
    END IF;

    -- 3. UNIQUE(employee_id) trên bảng candidates (MySQL cho phép nhiều giá trị NULL)
    SET v_idx_exists = 0;
    SET v_dup_count = 0;

    SELECT COUNT(*) INTO v_idx_exists
    FROM INFORMATION_SCHEMA.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'candidates'
      AND INDEX_NAME = 'uq_candidates_employee_id';

    IF v_idx_exists > 0 THEN
        SELECT 'BO QUA: candidates.uq_candidates_employee_id da ton tai.' AS status_message;
    ELSE
        SELECT COUNT(*) INTO v_dup_count
        FROM (
            SELECT 1
            FROM candidates
            WHERE employee_id IS NOT NULL
            GROUP BY employee_id
            HAVING COUNT(*) > 1
        ) t;

        IF v_dup_count > 0 THEN
            SELECT CONCAT('CANH BAO: Con ', v_dup_count, ' gia tri employee_id bi trung trong candidates. Bo qua them UNIQUE tren candidates.') AS status_message;
        ELSE
            ALTER TABLE candidates
                ADD CONSTRAINT uq_candidates_employee_id
                UNIQUE (employee_id);
            SELECT 'THANH CONG: Da them UNIQUE(employee_id) tren candidates.' AS status_message;
        END IF;
    END IF;

    -- 4. UNIQUE(username) trên bảng users (nếu chưa có bất kỳ UNIQUE index nào trên cột username)
    SET v_idx_exists = 0;
    SET v_dup_count = 0;

    SELECT COUNT(*) INTO v_idx_exists
    FROM INFORMATION_SCHEMA.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'users'
      AND COLUMN_NAME = 'username'
      AND NON_UNIQUE = 0;

    IF v_idx_exists > 0 THEN
        SELECT 'BO QUA: users.username da co rang buoc UNIQUE.' AS status_message;
    ELSE
        SELECT COUNT(*) INTO v_dup_count
        FROM (
            SELECT 1
            FROM users
            GROUP BY username
            HAVING COUNT(*) > 1
        ) t;

        IF v_dup_count > 0 THEN
            SELECT CONCAT('CANH BAO: Con ', v_dup_count, ' username bi trung trong users. Bo qua them UNIQUE tren users.') AS status_message;
        ELSE
            ALTER TABLE users
                ADD CONSTRAINT uq_users_username
                UNIQUE (username);
            SELECT 'THANH CONG: Da them UNIQUE(username) tren users.' AS status_message;
        END IF;
    END IF;
END$$

DELIMITER ;

CALL sp_add_hire_unique_constraints();
DROP PROCEDURE IF EXISTS sp_add_hire_unique_constraints;
