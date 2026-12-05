-- ============================================================================
-- GIAI ĐOẠN 3: DỌN DỮ LIỆU CŨ LUỒNG TUYỂN DỤNG (ỨNG VIÊN -> NHÂN SỰ -> HỢP ĐỒNG -> TÀI KHOẢN)
-- QUAN TRỌNG:
--   1. Chạy PHẦN A (chỉ SELECT) để kiểm tra trước.
--   2. SAO LƯU DATABASE (mysqldump) trước khi chạy PHẦN B.
--   3. Chỉ bỏ comment PHẦN B sau khi đã sao lưu và kiểm tra kỹ kết quả PHẦN A.
-- ============================================================================

-- ============================================================================
-- PHẦN A: XEM TRƯỚC (CHỈ SELECT - AN TOÀN, KHÔNG THAY ĐỔI DỮ LIỆU)
-- ============================================================================

-- A1. Hợp đồng trùng theo (employee_id, contract_type, start_date)
SELECT
    employee_id,
    contract_type,
    start_date,
    COUNT(*) AS duplicate_count,
    MIN(id) AS keep_id,
    GROUP_CONCAT(id ORDER BY id) AS all_ids
FROM contracts
GROUP BY employee_id, contract_type, start_date
HAVING COUNT(*) > 1;

-- A2. Nhân viên trùng theo personal_email (không rỗng)
SELECT
    LOWER(TRIM(personal_email)) AS norm_email,
    COUNT(*) AS duplicate_count,
    GROUP_CONCAT(id ORDER BY id) AS employee_ids,
    GROUP_CONCAT(full_name ORDER BY id SEPARATOR ' | ') AS names
FROM employees
WHERE personal_email IS NOT NULL AND TRIM(personal_email) <> ''
GROUP BY LOWER(TRIM(personal_email))
HAVING COUNT(*) > 1;

-- A3. Nhân viên trùng theo full_name (để xem tay)
SELECT
    LOWER(TRIM(full_name)) AS norm_name,
    COUNT(*) AS duplicate_count,
    GROUP_CONCAT(id ORDER BY id) AS employee_ids
FROM employees
WHERE full_name IS NOT NULL AND TRIM(full_name) <> ''
GROUP BY LOWER(TRIM(full_name))
HAVING COUNT(*) > 1;

-- A4. Tài khoản trùng theo username hoặc employee_name
SELECT
    LOWER(TRIM(username)) AS norm_username,
    COUNT(*) AS duplicate_count,
    GROUP_CONCAT(id ORDER BY id) AS user_ids
FROM users
GROUP BY LOWER(TRIM(username))
HAVING COUNT(*) > 1;

SELECT
    LOWER(TRIM(employee_name)) AS norm_employee_name,
    COUNT(*) AS duplicate_count,
    GROUP_CONCAT(id ORDER BY id) AS user_ids
FROM users
WHERE employee_name IS NOT NULL AND TRIM(employee_name) <> ''
GROUP BY LOWER(TRIM(employee_name))
HAVING COUNT(*) > 1;

-- A5. Nhân viên chưa có user_id (kèm số tài khoản khớp theo họ tên để phân biệt duy nhất / mơ hồ)
SELECT
    e.id AS employee_id,
    e.employee_code,
    e.full_name,
    e.status,
    COUNT(u.id) AS matched_user_count,
    GROUP_CONCAT(u.id ORDER BY u.id) AS matched_user_ids
FROM employees e
LEFT JOIN users u
    ON LOWER(TRIM(u.employee_name)) = LOWER(TRIM(e.full_name))
WHERE e.user_id IS NULL
GROUP BY e.id, e.employee_code, e.full_name, e.status;

-- A6. Nhân viên chưa có hồ sơ lương (salary_profiles)
SELECT
    e.id AS employee_id,
    e.employee_code,
    e.full_name,
    e.status,
    e.salary
FROM employees e
LEFT JOIN salary_profiles sp ON sp.employee_id = e.id
WHERE sp.employee_id IS NULL;

-- A7. Ứng viên 'Đã tuyển dụng' chưa có employee_id (kèm số nhân viên khớp để xem tay nếu > 1)
SELECT
    c.id AS candidate_id,
    c.full_name,
    c.email,
    COUNT(e.id) AS matched_emp_count,
    GROUP_CONCAT(e.id ORDER BY e.id) AS matched_emp_ids
FROM candidates c
LEFT JOIN employees e
    ON (
        (c.email IS NOT NULL AND TRIM(c.email) <> '' AND LOWER(TRIM(e.personal_email)) = LOWER(TRIM(c.email)))
        OR ((c.email IS NULL OR TRIM(c.email) = '') AND LOWER(TRIM(e.full_name)) = LOWER(TRIM(c.full_name)))
    )
WHERE c.status = 'Đã tuyển dụng' AND c.employee_id IS NULL
GROUP BY c.id, c.full_name, c.email;


-- ============================================================================
-- PHẦN B: THỰC HIỆN DỌN DỮ LIỆU (BỌC TRONG COMMENT - CHỈ BỎ COMMENT SAU KHI BACKUP)
-- Các trường hợp khớp KHÔNG DUY NHẤT (nhiều hơn 1 bản ghi) sẽ bị bỏ qua để xử lý tay.
-- ============================================================================
/*
START TRANSACTION;

-- B1. Xóa hợp đồng trùng theo (employee_id, contract_type, start_date), giữ bản có id nhỏ nhất
DELETE c1
FROM contracts c1
INNER JOIN contracts c2
    ON c1.employee_id = c2.employee_id
   AND c1.contract_type = c2.contract_type
   AND c1.start_date = c2.start_date
   AND c1.id > c2.id;

-- B2. Gán employees.user_id CHỈ KHI khớp DUY NHẤT 1 nhân viên <-> 1 tài khoản (theo họ tên)
--     và user_id đó chưa được gán cho nhân viên nào khác
UPDATE employees e
INNER JOIN (
    SELECT
        MIN(e1.id) AS emp_id,
        MIN(u1.id) AS usr_id
    FROM employees e1
    INNER JOIN users u1
        ON LOWER(TRIM(e1.full_name)) = LOWER(TRIM(u1.employee_name))
    WHERE e1.user_id IS NULL
      AND u1.id NOT IN (SELECT user_id FROM employees WHERE user_id IS NOT NULL)
    GROUP BY LOWER(TRIM(e1.full_name))
    HAVING COUNT(DISTINCT e1.id) = 1 AND COUNT(DISTINCT u1.id) = 1
) m ON e.id = m.emp_id
SET e.user_id = m.usr_id;

-- B3a. Gán candidates.employee_id khi khớp DUY NHẤT theo email không rỗng
UPDATE candidates c
INNER JOIN (
    SELECT
        MIN(c1.id) AS cand_id,
        MIN(e1.id) AS emp_id
    FROM candidates c1
    INNER JOIN employees e1
        ON LOWER(TRIM(c1.email)) = LOWER(TRIM(e1.personal_email))
    WHERE c1.status = 'Đã tuyển dụng'
      AND c1.employee_id IS NULL
      AND c1.email IS NOT NULL AND TRIM(c1.email) <> ''
      AND e1.personal_email IS NOT NULL AND TRIM(e1.personal_email) <> ''
      AND e1.id NOT IN (SELECT employee_id FROM candidates WHERE employee_id IS NOT NULL)
    GROUP BY LOWER(TRIM(c1.email))
    HAVING COUNT(DISTINCT c1.id) = 1 AND COUNT(DISTINCT e1.id) = 1
) m ON c.id = m.cand_id
SET c.employee_id = m.emp_id;

-- B3b. Gán candidates.employee_id khi ứng viên không có email và khớp DUY NHẤT theo họ tên
UPDATE candidates c
INNER JOIN (
    SELECT
        MIN(c1.id) AS cand_id,
        MIN(e1.id) AS emp_id
    FROM candidates c1
    INNER JOIN employees e1
        ON LOWER(TRIM(c1.full_name)) = LOWER(TRIM(e1.full_name))
    WHERE c1.status = 'Đã tuyển dụng'
      AND c1.employee_id IS NULL
      AND (c1.email IS NULL OR TRIM(c1.email) = '')
      AND e1.id NOT IN (SELECT employee_id FROM candidates WHERE employee_id IS NOT NULL)
    GROUP BY LOWER(TRIM(c1.full_name))
    HAVING COUNT(DISTINCT c1.id) = 1 AND COUNT(DISTINCT e1.id) = 1
) m ON c.id = m.cand_id
SET c.employee_id = m.emp_id;

-- B4. Tạo salary_profiles còn thiếu cho nhân viên hiện có (has_insurance = 0 nếu 'Thử việc', ngược lại 1)
INSERT INTO salary_profiles (employee_id, base_salary, allowance, dependents_count, has_insurance)
SELECT
    e.id,
    COALESCE(ROUND(e.salary), 8000000),
    0,
    0,
    CASE WHEN e.status = 'Thử việc' THEN 0 ELSE 1 END
FROM employees e
LEFT JOIN salary_profiles sp ON sp.employee_id = e.id
WHERE sp.employee_id IS NULL;

COMMIT;
*/
