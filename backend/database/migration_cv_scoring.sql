-- ====================================================================
-- MIGRATION: NÂNG CẤP CHỨC NĂNG CHẤM CV BẰNG AI (SMART HRM)
-- Ngày tạo: 2026-11-26
-- Mục đích:
--   1. Thêm must_have, nice_to_have, min_experience_years vào job_postings
--   2. Thêm job_id + index vào candidates (không ép FK cứng)
--   3. Ánh xạ job_id cho ứng viên cũ bằng khớp chính xác title
--   4. Đánh dấu ai_status = 'Chờ phân tích' cho ứng viên cũ để HR chấm lại
-- ====================================================================

USE `smart_hrm`;

-- 1. Mở rộng bảng job_postings
ALTER TABLE `job_postings`
  ADD COLUMN `must_have` JSON NULL COMMENT 'Danh sách yêu cầu bắt buộc (tối thiểu 3 mục)',
  ADD COLUMN `nice_to_have` JSON NULL COMMENT 'Danh sách yêu cầu ưu tiên',
  ADD COLUMN `min_experience_years` INT DEFAULT 0 COMMENT 'Số năm kinh nghiệm liên quan tối thiểu';

-- 2. Mở rộng bảng candidates (không bắt buộc khóa ngoại cứng)
ALTER TABLE `candidates`
  ADD COLUMN `job_id` INT NULL COMMENT 'ID tin tuyển dụng liên kết (job_postings.id)',
  ADD INDEX `idx_candidate_job` (`job_id`);

-- 3. Cập nhật must_have / nice_to_have / min_experience_years cho các tin mẫu nếu đang NULL
UPDATE `job_postings`
SET
  `must_have` = JSON_ARRAY('Quản trị mạng LAN/WAN', 'Hỗ trợ IT Helpdesk / System Admin', 'Windows Server hoặc Linux cơ bản'),
  `nice_to_have` = JSON_ARRAY('Router/Switch Cisco hoặc Mikrotik', 'Sao lưu dữ liệu và bảo mật'),
  `min_experience_years` = 1
WHERE `id` IN (3, 4) AND `must_have` IS NULL;

UPDATE `job_postings`
SET
  `must_have` = JSON_ARRAY('ReactJS (Hooks, Redux/Zustand)', 'Node.js hoặc Python FastAPI', 'SQL / MySQL', 'Git'),
  `nice_to_have` = JSON_ARRAY('Docker và CI/CD', 'Tailwind CSS', 'TypeScript'),
  `min_experience_years` = 1
WHERE `id` = 2 AND `must_have` IS NULL;

UPDATE `job_postings`
SET
  `must_have` = JSON_ARRAY('Tốt nghiệp chuyên ngành Kế toán / Kiểm toán / Tài chính', 'Lập báo cáo tài chính và báo cáo thuế', 'Thành thạo phần mềm MISA và Excel nâng cao'),
  `nice_to_have` = JSON_ARRAY('Kinh nghiệm kế toán tổng hợp', 'Am hiểu chuẩn mực VAS/IFRS'),
  `min_experience_years` = 2
WHERE `id` = 1 AND `must_have` IS NULL;

UPDATE `job_postings`
SET
  `must_have` = JSON_ARRAY('Kinh nghiệm Digital Marketing / Content', 'Lên kế hoạch và triển khai chiến dịch đa kênh', 'Đo lường chỉ số hiệu quả chiến dịch (ROI, CTR, CPC)'),
  `nice_to_have` = JSON_ARRAY('Canva, CapCut hoặc Premiere', 'Kỹ năng viết kịch bản video viral'),
  `min_experience_years` = 1
WHERE `id` = 5 AND `must_have` IS NULL;

-- 4. Gán job_id cho ứng viên cũ bằng cách khớp CHÍNH XÁC applied_position = job_postings.title
-- (Không dùng LIKE, không dùng OR department; ứng viên không khớp để NULL)
UPDATE `candidates` c
LEFT JOIN (
    SELECT `title`, MAX(`id`) AS matched_job_id
    FROM `job_postings`
    GROUP BY `title`
) jp ON c.`applied_position` = jp.`title`
SET c.`job_id` = jp.`matched_job_id`
WHERE c.`job_id` IS NULL;

-- 5. Đánh dấu toàn bộ ứng viên cũ đã chấm bằng logic cũ cần chấm lại
UPDATE `candidates`
SET `ai_status` = 'Chờ phân tích'
WHERE `ai_status` = 'Đã chấm xong';
