import type {
  Appointment,
  AppointmentStatus,
  BootstrapResponse,
  Category,
  Doctor,
  RecycleBinData,
  SiteSettings,
} from '../types';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string> | undefined),
  };
  if (options.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const res = await fetch(path, {
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(data?.error || 'সার্ভারে সংযোগে সমস্যা হয়েছে।', res.status);
  }
  return data as T;
}

export const api = {
  // Public
  bootstrap: () => request<BootstrapResponse>('/api/bootstrap'),

  createAppointment: (payload: {
    doctor_id: number;
    appointment_date: string;
    patient_name: string;
    patient_age: string;
    patient_address: string;
    patient_phone: string;
    reference_by?: string;
    disease_selected?: string;
  }) =>
    request<{ appointment: Appointment; message: string }>('/api/appointments', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Auth
  login: (username: string, password: string) =>
    request<{ token: string; username: string; isDefaultPassword: boolean }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),

  logout: (token: string) =>
    request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }, token),

  changePassword: (
    token: string,
    payload: { currentPassword: string; newPassword: string; newUsername?: string }
  ) =>
    request<{ ok: boolean; username: string; message: string }>(
      '/api/auth/change-password',
      { method: 'POST', body: JSON.stringify(payload) },
      token
    ),

  // Upload (<= 100KB verified on server)
  uploadImage: (token: string, dataUrl: string) =>
    request<{ url: string; bytes: number }>(
      '/api/upload',
      { method: 'POST', body: JSON.stringify({ dataUrl }) },
      token
    ),

  // Admin Appointments
  getAppointments: (
    token: string,
    params: {
      date?: string;
      dateFrom?: string;
      dateTo?: string;
      doctorId?: string;
      status?: string;
      search?: string;
    } = {}
  ) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v && v !== 'all') qs.set(k, v);
    });
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<{ appointments: Appointment[]; total: number }>(
      `/api/admin/appointments${suffix}`,
      {},
      token
    );
  },

  updateAppointmentStatus: (token: string, id: number, status: AppointmentStatus) =>
    request<{ appointment: Appointment }>(
      `/api/admin/appointments/${id}`,
      { method: 'PATCH', body: JSON.stringify({ status }) },
      token
    ),

  deleteAppointment: (token: string, id: number) =>
    request<{ ok: boolean }>(`/api/admin/appointments/${id}`, { method: 'DELETE' }, token),

  // Admin Doctors
  createDoctor: (token: string, payload: Omit<Doctor, 'id' | 'deleted_at' | 'category_name_bn' | 'category_name_en'>) =>
    request<{ doctor: Doctor }>(
      '/api/admin/doctors',
      { method: 'POST', body: JSON.stringify(payload) },
      token
    ),

  updateDoctor: (
    token: string,
    id: number,
    payload: Partial<Omit<Doctor, 'id' | 'deleted_at' | 'category_name_bn' | 'category_name_en'>>
  ) =>
    request<{ doctor: Doctor }>(
      `/api/admin/doctors/${id}`,
      { method: 'PUT', body: JSON.stringify(payload) },
      token
    ),

  updateDoctorPhoto: (token: string, id: number, photo_url: string) =>
    request<{ doctor: Doctor }>(
      `/api/admin/doctors/${id}/photo`,
      { method: 'PATCH', body: JSON.stringify({ photo_url }) },
      token
    ),

  deleteDoctor: (token: string, id: number) =>
    request<{ ok: boolean }>(`/api/admin/doctors/${id}`, { method: 'DELETE' }, token),

  // Admin Categories
  createCategory: (token: string, payload: Omit<Category, 'id' | 'deleted_at'>) =>
    request<{ category: Category }>(
      '/api/admin/categories',
      { method: 'POST', body: JSON.stringify(payload) },
      token
    ),

  updateCategory: (token: string, id: number, payload: Partial<Omit<Category, 'id' | 'deleted_at'>>) =>
    request<{ category: Category }>(
      `/api/admin/categories/${id}`,
      { method: 'PUT', body: JSON.stringify(payload) },
      token
    ),

  deleteCategory: (token: string, id: number) =>
    request<{ ok: boolean }>(`/api/admin/categories/${id}`, { method: 'DELETE' }, token),

  // Admin Site Settings
  updateSettings: (token: string, payload: Partial<SiteSettings>) =>
    request<{ settings: SiteSettings }>(
      '/api/admin/settings',
      { method: 'PUT', body: JSON.stringify(payload) },
      token
    ),

  // Recycle Bin
  getRecycleBin: (token: string) =>
    request<RecycleBinData>('/api/admin/recycle-bin', {}, token),

  restoreFromBin: (token: string, type: 'appointment' | 'doctor' | 'category', id: number) =>
    request<{ ok: boolean }>(
      '/api/admin/recycle-bin/restore',
      { method: 'POST', body: JSON.stringify({ type, id }) },
      token
    ),

  permanentDeleteFromBin: (token: string, type: 'appointment' | 'doctor' | 'category', id: number) =>
    request<{ ok: boolean }>(
      '/api/admin/recycle-bin/permanent',
      { method: 'DELETE', body: JSON.stringify({ type, id }) },
      token
    ),

  emptyRecycleBin: (token: string) =>
    request<{ ok: boolean }>('/api/admin/recycle-bin/empty', { method: 'DELETE' }, token),

  downloadSourceZip: async (token: string): Promise<{ blob: Blob; filename: string; fileCount: number }> => {
    const res = await fetch('/api/admin/export-source', {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new ApiError(data?.error || 'ZIP ডাউনলোড করা যায়নি।', res.status);
    }
    const blob = await res.blob();
    const fileCount = Number(res.headers.get('X-Export-File-Count') || '0');
    return {
      blob,
      filename: 'shah-sultan-hospital-github.zip',
      fileCount,
    };
  },
};
