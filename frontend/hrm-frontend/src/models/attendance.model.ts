import { apiClient } from '../services/apiClient';
import {
  AttendanceRecord,
  AttendanceStatus,
  MonthlyAttendanceSummary,
  AIInsightsResponse,
} from '../types/attendance.types';

const buildSeedAttendances = (): AttendanceRecord[] => {
  const records: AttendanceRecord[] = [];
  let recId = 1;

  const onTimeSamples: [string, string][] = [
    ['07:45:00', '17:30:00'],
    ['07:50:00', '17:15:00'],
    ['07:55:00', '17:10:00'],
    ['07:58:00', '17:05:00'],
    ['08:02:00', '17:20:00'],
    ['08:10:00', '17:12:00'],
    ['08:15:00', '17:08:00'],
    ['08:20:00', '17:25:00'],
  ];
  const lateSamples: [string, string][] = [
    ['08:35:00', '17:30:00'],
    ['08:42:00', '17:20:00'],
    ['08:50:00', '17:40:00'],
    ['09:05:00', '17:35:00'],
  ];
  const earlySamples: [string, string][] = [
    ['07:55:00', '16:10:00'],
    ['08:00:00', '15:45:00'],
  ];

  // Khởi tạo từ 01/09/2026 đến 08/11/2026 (69 ngày)
  const start = new Date('2026-09-01T00:00:00');
  const end = new Date('2026-11-08T00:00:00');
  let curr = new Date(start);
  let dayIdx = 0;

  while (curr <= end) {
    const y = curr.getFullYear();
    const m = String(curr.getMonth() + 1).padStart(2, '0');
    const d = String(curr.getDate()).padStart(2, '0');
    const dStr = `${y}-${m}-${d}`;
    const isSunday = curr.getDay() === 0;

    for (let uid = 1; uid <= 27; uid++) {
      if (isSunday) {
        records.push({
          id: recId++,
          user_id: uid,
          date: dStr,
          check_in_time: null,
          check_out_time: null,
          status: '--:--:--',
        });
      } else if (
        (uid === 8 && (dStr === '2026-11-05' || dStr === '2026-11-06')) ||
        (uid === 25 && dStr === '2026-11-06')
      ) {
        records.push({
          id: recId++,
          user_id: uid,
          date: dStr,
          check_in_time: null,
          check_out_time: null,
          status: 'Nghỉ có phép',
        });
      } else {
        const seedVal = (uid * 11 + dayIdx * 17) % 100;
        if (seedVal < 3) {
          records.push({
            id: recId++,
            user_id: uid,
            date: dStr,
            check_in_time: null,
            check_out_time: null,
            status: 'Vắng mặt',
          });
        } else if (seedVal < 11) {
          const [inT, outT] = lateSamples[(uid + dayIdx) % lateSamples.length];
          records.push({
            id: recId++,
            user_id: uid,
            date: dStr,
            check_in_time: inT,
            check_out_time: outT,
            status: 'Đi muộn',
          });
        } else if (seedVal < 15) {
          const [inT, outT] = earlySamples[(uid + dayIdx) % earlySamples.length];
          records.push({
            id: recId++,
            user_id: uid,
            date: dStr,
            check_in_time: inT,
            check_out_time: outT,
            status: 'Về sớm',
          });
        } else {
          const [inT, outT] = onTimeSamples[(uid + dayIdx) % onTimeSamples.length];
          records.push({
            id: recId++,
            user_id: uid,
            date: dStr,
            check_in_time: inT,
            check_out_time: outT,
            status: 'Đúng giờ',
          });
        }
      }
    }
    curr.setDate(curr.getDate() + 1);
    dayIdx++;
  }

  return records;
};

// Toàn bộ bản ghi chấm công mẫu từ 01/09/2026 đến 08/11/2026 đồng bộ 100% với backend và schema.sql
export const SEED_ATTENDANCES: AttendanceRecord[] = buildSeedAttendances();

const getTodayDateString = (): string => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const getNowTimeString = (): string => {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
};

const timeToMinutes = (tStr: string | null | undefined): number | null => {
  if (!tStr) return null;
  const parts = tStr.trim().split(':');
  if (parts.length < 2) return null;
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  return h * 60 + m;
};

export const computeWorkedMinutes = (
  checkInTime: string | null | undefined,
  checkOutTime: string | null | undefined
): number | null => {
  const inMin = timeToMinutes(checkInTime);
  const outMin = timeToMinutes(checkOutTime);
  if (inMin === null || outMin === null || outMin <= inMin) return null;
  const lunchStart = 12 * 60;      // 12:00
  const lunchEnd = 13 * 60 + 30;   // 13:30 (90 phút nghỉ trưa)
  const lunchOverlap = Math.max(0, Math.min(outMin, lunchEnd) - Math.max(inMin, lunchStart));
  return Math.max(0, outMin - inMin - lunchOverlap);
};

export const computeAttendanceStatus = (
  checkInTime: string | null | undefined,
  checkOutTime?: string | null | undefined
): AttendanceStatus => {
  if (!checkInTime) {
    return 'Vắng mặt';
  }
  const normIn = checkInTime.length === 5 ? `${checkInTime}:00` : checkInTime.slice(0, 8);
  // Chấm giờ linh hoạt (Flexible Time): khung vào 07:30 - 09:00, làm đủ 8 tiếng (trừ nghỉ trưa 12:00-13:30) = Đúng giờ
  if (normIn > '09:00:00') {
    return 'Đi muộn';
  }
  if (checkOutTime) {
    const normOut = checkOutTime.length === 5 ? `${checkOutTime}:00` : checkOutTime.slice(0, 8);
    const worked = computeWorkedMinutes(normIn, normOut);
    if (worked !== null && worked < 480) {
      return 'Về sớm';
    }
  }
  return 'Đúng giờ';
};

function extractAttendanceErr(err: any, fallback: string): Error {
  const detail = err?.response?.data?.detail;
  return new Error(typeof detail === 'string' ? detail : fallback);
}

export const AttendanceModel = {
  getTodayDateString,
  getNowTimeString,
  computeAttendanceStatus,

  getLocalAttendances(): AttendanceRecord[] {
    return [];
  },

  /**
   * Lấy danh sách chấm công của tất cả nhân viên theo Ngày (dành cho Admin/HR).
   * Gọi trực tiếp GET /api/attendances/daily (admin_or_hr), KHÔNG gọi /api/users hay /api/roles.
   */
  async getDailyAttendances(targetDate: string): Promise<AttendanceRecord[]> {
    try {
      const res = await apiClient.get('/attendances/daily', {
        params: { target_date: targetDate },
        timeout: 6000,
      });
      return res.data?.data && Array.isArray(res.data.data) ? res.data.data : [];
    } catch (err: any) {
      throw extractAttendanceErr(err, 'Không thể tải danh sách chấm công theo ngày.');
    }
  },

  async getMyAttendances(): Promise<AttendanceRecord[]> {
    try {
      const res = await apiClient.get('/attendances/me', { timeout: 5000 });
      return res.data?.data && Array.isArray(res.data.data) ? res.data.data : [];
    } catch (err: any) {
      throw extractAttendanceErr(err, 'Không thể tải lịch sử chấm công của bạn.');
    }
  },

  async getMyTodayRecord(): Promise<AttendanceRecord | null> {
    const todayStr = getTodayDateString();
    try {
      const res = await apiClient.get('/attendances/today/me', {
        params: { target_date: todayStr },
        timeout: 5000,
      });
      return res.data && 'data' in res.data ? res.data.data : null;
    } catch (err: any) {
      throw extractAttendanceErr(err, 'Không thể tải dữ liệu chấm công hôm nay.');
    }
  },

  async selfCheckIn(): Promise<{ message: string; record: AttendanceRecord }> {
    const dateStr = getTodayDateString();
    const timeStr = getNowTimeString();
    try {
      const res = await apiClient.post(
        '/attendances/check-in',
        { date: dateStr, time_str: timeStr },
        { timeout: 5000 }
      );
      if (res.data?.data) {
        return { message: res.data.message || 'Check-in thành công!', record: res.data.data };
      }
      throw new Error('Máy chủ không trả về dữ liệu Check-in.');
    } catch (err: any) {
      throw extractAttendanceErr(err, 'Không thể thực hiện Check-in. Vui lòng thử lại.');
    }
  },

  async selfCheckOut(): Promise<{ message: string; record: AttendanceRecord }> {
    const dateStr = getTodayDateString();
    const timeStr = getNowTimeString();
    try {
      const res = await apiClient.post(
        '/attendances/check-out',
        { date: dateStr, time_str: timeStr },
        { timeout: 5000 }
      );
      if (res.data?.data) {
        return { message: res.data.message || 'Check-out thành công!', record: res.data.data };
      }
      throw new Error('Máy chủ không trả về dữ liệu Check-out.');
    } catch (err: any) {
      throw extractAttendanceErr(err, 'Không thể thực hiện Check-out. Vui lòng thử lại.');
    }
  },

  async getUserAttendances(_userId: number): Promise<AttendanceRecord[]> {
    return AttendanceModel.getMyAttendances();
  },

  async getTodayRecord(_userId: number): Promise<AttendanceRecord | null> {
    return AttendanceModel.getMyTodayRecord();
  },

  /**
   * Check-in: chỉ gọi API backend, lỗi thì ném lỗi rõ ràng.
   */
  async checkIn(
    userId: number,
    targetDate?: string,
    customTimeStr?: string,
    allowOverride: boolean = false
  ): Promise<{ message: string; record: AttendanceRecord }> {
    const dateStr = targetDate || getTodayDateString();
    const rawTime = customTimeStr || getNowTimeString();
    const timeStr = rawTime.length === 5 ? `${rawTime}:00` : rawTime;

    const endpoint = allowOverride ? '/attendances/manual-check-in' : '/attendances/check-in';
    try {
      const res = await apiClient.post(
        endpoint,
        {
          user_id: userId,
          date: dateStr,
          time_str: timeStr,
          allow_override: allowOverride,
        },
        { timeout: 5000 }
      );
      if (res.data?.data) {
        return { message: res.data.message || 'Check-in thành công!', record: res.data.data };
      }
      throw new Error('Máy chủ không trả về dữ liệu Check-in.');
    } catch (err: any) {
      throw extractAttendanceErr(err, 'Không thể thực hiện Check-in. Vui lòng thử lại.');
    }
  },

  /**
   * Check-out: chỉ gọi API backend, lỗi thì ném lỗi rõ ràng.
   */
  async checkOut(
    userId: number,
    targetDate?: string,
    customTimeStr?: string,
    allowOverride: boolean = false
  ): Promise<{ message: string; record: AttendanceRecord }> {
    const dateStr = targetDate || getTodayDateString();
    const rawTime = customTimeStr || getNowTimeString();
    const timeStr = rawTime.length === 5 ? `${rawTime}:00` : rawTime;

    const endpoint = allowOverride ? '/attendances/manual-check-out' : '/attendances/check-out';
    try {
      const res = await apiClient.post(
        endpoint,
        {
          user_id: userId,
          date: dateStr,
          time_str: timeStr,
          allow_override: allowOverride,
        },
        { timeout: 5000 }
      );
      if (res.data?.data) {
        return { message: res.data.message || 'Check-out thành công!', record: res.data.data };
      }
      throw new Error('Máy chủ không trả về dữ liệu Check-out.');
    } catch (err: any) {
      throw extractAttendanceErr(err, 'Không thể thực hiện Check-out. Vui lòng thử lại.');
    }
  },

  /**
   * Báo cáo chấm công tháng từ Backend API (không fallback localStorage)
   */
  async getMonthlyReport(
    month: number,
    year: number,
    department: string = 'Tất cả'
  ): Promise<MonthlyAttendanceSummary[]> {
    try {
      const res = await apiClient.get('/attendances/monthly-report', {
        params: { month, year, department },
        timeout: 6000,
      });
      return res.data?.data && Array.isArray(res.data.data) ? res.data.data : [];
    } catch (err: any) {
      throw extractAttendanceErr(err, 'Không thể tải báo cáo chấm công tháng từ máy chủ.');
    }
  },

  /**
   * Phân tích AI chấm công từ Backend API
   */
  async generateAIInsights(
    month: number,
    year: number,
    department: string,
    reportData: MonthlyAttendanceSummary[],
    forceFallback: boolean = false
  ): Promise<AIInsightsResponse> {
    try {
      const res = await apiClient.post(
        '/attendances/ai-insights',
        {
          month,
          year,
          department,
          report_data: reportData,
          force_fallback: forceFallback,
        },
        { timeout: 25000 }
      );
      if (res.data?.markdown) {
        return res.data;
      }
      throw new Error('Máy chủ không trả về nội dung phân tích AI.');
    } catch (err: any) {
      throw extractAttendanceErr(err, 'Không thể tạo báo cáo phân tích AI lúc này.');
    }
  },
};

