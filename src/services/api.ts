import type {
  CouncilSettings,
  DashboardData,
  Invoice,
  InvoiceListResponse,
  NotificationItem,
} from '../types/invoice';

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers || {}),
    },
    ...options,
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const err = new Error(data.error || `Request failed (${response.status})`) as Error & {
      reasons?: string[];
      status?: number;
    };
    err.reasons = data.reasons;
    err.status = response.status;
    throw err;
  }
  return data as T;
}

export interface InvoiceQueryParams {
  search?: string;
  status?: string;
  dateFrom?: string;
  dateTo?: string;
  sortBy?: string;
  sortDir?: 'asc' | 'desc';
  page?: number;
  pageSize?: number;
  duplicateOnly?: boolean;
}

export const api = {
  getDashboard(): Promise<DashboardData> {
    return request<DashboardData>('/api/dashboard');
  },

  getInvoices(params: InvoiceQueryParams = {}): Promise<InvoiceListResponse> {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== '' && value !== null) {
        query.set(key, String(value));
      }
    });
    return request<InvoiceListResponse>(`/api/invoices?${query.toString()}`);
  },

  getInvoice(id: string): Promise<Invoice> {
    return request<Invoice>(`/api/invoices/${encodeURIComponent(id)}`);
  },

  updateInvoice(id: string, payload: Partial<Invoice>): Promise<Invoice> {
    return request<Invoice>(`/api/invoices/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  verifyInvoice(id: string): Promise<Invoice> {
    return request<Invoice>(`/api/invoices/${encodeURIComponent(id)}/verify`, {
      method: 'POST',
    });
  },

  flagInvoice(id: string, reason: string): Promise<Invoice> {
    return request<Invoice>(`/api/invoices/${encodeURIComponent(id)}/flag`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  },

  resolveDuplicate(id: string, action: 'confirm' | 'dismiss'): Promise<Invoice> {
    return request<Invoice>(`/api/invoices/${encodeURIComponent(id)}/duplicate-resolution`, {
      method: 'POST',
      body: JSON.stringify({ action }),
    });
  },

  uploadInvoice(file: File, onProgress?: (percent: number) => void): Promise<Invoice> {
    return new Promise((resolve, reject) => {
      const formData = new FormData();
      formData.append('file', file);

      const xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/invoices/upload');

      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && onProgress) {
          onProgress(Math.round((event.loaded / event.total) * 100));
        }
      };

      xhr.onload = () => {
        try {
          const parsed = JSON.parse(xhr.responseText || '{}');
          if (xhr.status >= 200 && xhr.status < 300) {
            resolve(parsed as Invoice);
          } else {
            reject(new Error(parsed.error || `Upload failed (${xhr.status})`));
          }
        } catch {
          reject(new Error('Unexpected server response during upload.'));
        }
      };

      xhr.onerror = () => {
        reject(new Error('Network error while uploading invoice document.'));
      };

      xhr.send(formData);
    });
  },

  getNotifications(): Promise<NotificationItem[]> {
    return request<NotificationItem[]>('/api/notifications');
  },

  markAllNotificationsRead(): Promise<NotificationItem[]> {
    return request<NotificationItem[]>('/api/notifications/read-all', { method: 'POST' });
  },

  markNotificationRead(id: string): Promise<NotificationItem[]> {
    return request<NotificationItem[]>(`/api/notifications/${encodeURIComponent(id)}/read`, {
      method: 'PATCH',
    });
  },

  getSettings(): Promise<CouncilSettings> {
    return request<CouncilSettings>('/api/settings');
  },

  updateSettings(settings: CouncilSettings): Promise<CouncilSettings> {
    return request<CouncilSettings>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(settings),
    });
  },
};
