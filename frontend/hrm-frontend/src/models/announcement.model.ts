import { apiClient } from '../services/apiClient';

export interface AnnouncementDepartmentMeta {
  name: string;
  recipient_count: number;
}

export interface AnnouncementMeta {
  can_announce_all: boolean;
  all_recipient_count: number;
  departments: AnnouncementDepartmentMeta[];
  max_per_hour: number;
}

export interface AnnouncementRecord {
  id: number;
  title: string;
  body: string;
  target_type: 'all' | 'department';
  target_value: string | null;
  created_by: number;
  creator_name: string;
  created_at: string;
  recipient_count: number;
  read_count: number;
}

export interface CreateAnnouncementPayload {
  title: string;
  body: string;
  target_type: 'all' | 'department';
  target_value?: string | null;
}

function extractError(err: any, fallback: string): Error {
  const detail = err?.response?.data?.detail;
  if (typeof detail === 'string' && detail.trim()) {
    return new Error(detail.trim());
  }
  if (Array.isArray(detail) && detail[0]?.msg) {
    return new Error(String(detail[0].msg));
  }
  if (err?.code === 'ECONNABORTED') {
    return new Error('Hết thời gian chờ phản hồi từ máy chủ.');
  }
  if (!err?.response) {
    return new Error('Không thể kết nối máy chủ.');
  }
  return new Error(fallback);
}

export const AnnouncementModel = {
  async getMeta(): Promise<AnnouncementMeta> {
    try {
      const res = await apiClient.get<{
        success: boolean;
        can_announce_all: boolean;
        all_recipient_count: number;
        departments: AnnouncementDepartmentMeta[];
        max_per_hour: number;
      }>('/announcements/meta');
      return {
        can_announce_all: Boolean(res.data?.can_announce_all),
        all_recipient_count: Number(res.data?.all_recipient_count ?? 0),
        departments: Array.isArray(res.data?.departments) ? res.data.departments : [],
        max_per_hour: Number(res.data?.max_per_hour ?? 10),
      };
    } catch (err) {
      throw extractError(err, 'Không tải được cấu hình gửi thông báo.');
    }
  },

  async listAnnouncements(): Promise<{ data: AnnouncementRecord[]; can_announce_all: boolean }> {
    try {
      const res = await apiClient.get<{
        success: boolean;
        data: AnnouncementRecord[];
        can_announce_all: boolean;
      }>('/announcements');
      if (!res.data || !Array.isArray(res.data.data)) {
        throw new Error('Dữ liệu lịch sử thông báo không hợp lệ.');
      }
      return {
        data: res.data.data,
        can_announce_all: Boolean(res.data.can_announce_all),
      };
    } catch (err: any) {
      if (err instanceof Error && !err.hasOwnProperty('response') && !err.hasOwnProperty('isAxiosError')) {
        throw err;
      }
      throw extractError(err, 'Không tải được lịch sử thông báo đã gửi.');
    }
  },

  async createAnnouncement(
    payload: CreateAnnouncementPayload
  ): Promise<{ recipient_count: number; data: AnnouncementRecord }> {
    try {
      const res = await apiClient.post<{
        success: boolean;
        recipient_count: number;
        data: AnnouncementRecord;
      }>('/announcements', payload);
      return {
        recipient_count: Number(res.data?.recipient_count ?? 0),
        data: res.data.data,
      };
    } catch (err) {
      throw extractError(err, 'Không thể gửi thông báo chung.');
    }
  },

  async deleteAnnouncement(id: number): Promise<number> {
    try {
      const res = await apiClient.delete<{
        success: boolean;
        deleted_notifications: number;
      }>(`/announcements/${id}`);
      return Number(res.data?.deleted_notifications ?? 0);
    } catch (err) {
      throw extractError(err, 'Không thể xóa thông báo chung.');
    }
  },
};
