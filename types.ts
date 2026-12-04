export type DayKey = 'Sat' | 'Sun' | 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri';

export interface DayMeta {
  key: DayKey;
  en: string;
  bn: string;
  shortBn: string;
  jsDay: number; // 0=Sun .. 6=Sat
}

export const DAYS_OF_WEEK: DayMeta[] = [
  { key: 'Sat', en: 'Saturday', bn: 'শনিবার', shortBn: 'শনি', jsDay: 6 },
  { key: 'Sun', en: 'Sunday', bn: 'রবিবার', shortBn: 'রবি', jsDay: 0 },
  { key: 'Mon', en: 'Monday', bn: 'সোমবার', shortBn: 'সোম', jsDay: 1 },
  { key: 'Tue', en: 'Tuesday', bn: 'মঙ্গলবার', shortBn: 'মঙ্গল', jsDay: 2 },
  { key: 'Wed', en: 'Wednesday', bn: 'বুধবার', shortBn: 'বুধ', jsDay: 3 },
  { key: 'Thu', en: 'Thursday', bn: 'বৃহস্পতিবার', shortBn: 'বৃহঃ', jsDay: 4 },
  { key: 'Fri', en: 'Friday', bn: 'শুক্রবার', shortBn: 'শুক্র', jsDay: 5 },
];

export function getDayKeyFromDate(dateStr?: string): DayKey {
  const date = dateStr ? new Date(`${dateStr}T12:00:00`) : new Date();
  const jsDay = date.getDay();
  return DAYS_OF_WEEK.find((d) => d.jsDay === jsDay)?.key ?? 'Sat';
}

export function getDayMeta(key: DayKey): DayMeta {
  return DAYS_OF_WEEK.find((d) => d.key === key) ?? DAYS_OF_WEEK[0];
}

export function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getOffsetDateIso(offsetDays: number): string {
  const now = new Date();
  now.setDate(now.getDate() + offsetDays);
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatReadableDate(iso: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const date = new Date(`${iso}T12:00:00`);
  const dayKey = getDayKeyFromDate(iso);
  const dayBn = getDayMeta(dayKey).bn;
  const [y, m, d] = iso.split('-');
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monthLabel = months[Math.max(0, Math.min(11, Number(m) - 1))];
  return `${d} ${monthLabel} ${y} (${dayBn})`;
}

export function formatTime12(time24: string): string {
  if (!time24) return '';
  if (/[AP]M/i.test(time24)) return time24;
  const [hStr, mStr] = time24.split(':');
  const h = Number(hStr);
  const m = mStr ?? '00';
  if (Number.isNaN(h)) return time24;
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(h12).padStart(2, '0')}:${m} ${period}`;
}

export function formatChamberTimeBn(start: string, end: string): string {
  const toBnPeriod = (t: string) => {
    const [hStr, mStr = '00'] = t.split(':');
    const h = Number(hStr);
    if (Number.isNaN(h)) return t;
    let label = 'সকাল';
    if (h >= 12 && h < 15) label = 'দুপুর';
    else if (h >= 15 && h < 18) label = 'বিকাল';
    else if (h >= 18 && h < 20) label = 'সন্ধ্যা';
    else if (h >= 20 || h < 5) label = 'রাত';
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return `${label} ${h12}:${mStr}`;
  };
  if (!start && !end) return 'যোগাযোগ সাপেক্ষে';
  return `${toBnPeriod(start)} – ${toBnPeriod(end)}`;
}

export function isSafeMediaUrl(url?: string | null): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (trimmed.startsWith('/assets/') || trimmed.startsWith('/uploads/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export interface Category {
  id: number;
  name_bn: string;
  name_en: string;
  diseases: string; // comma-separated diseases/symptoms
  description: string;
  sort_order: number;
  deleted_at: string | null;
}

export interface Doctor {
  id: number;
  name_bn: string;
  name_en: string;
  category_id: number;
  category_name_bn?: string;
  category_name_en?: string;
  degrees: string;
  designation: string;
  institution: string;
  experience_years: number;
  chamber_days: DayKey[];
  visit_start: string; // HH:mm
  visit_end: string;   // HH:mm
  visit_time_label: string;
  room_no: string;
  fee: number;
  followup_fee: number | null;
  phone: string;
  diseases_treated: string;
  bio: string;
  photo_url: string;
  is_active: boolean;
  deleted_at: string | null;
}

export function hasFollowupFee(followupFee?: number | null): followupFee is number {
  return typeof followupFee === 'number' && Number.isFinite(followupFee) && followupFee > 0;
}

export function formatDoctorFeeInline(fee: number, followupFee?: number | null): string {
  if (hasFollowupFee(followupFee)) {
    return `নতুন ৳${fee} · পুরাতন ৳${followupFee}`;
  }
  return `নতুন ৳${fee}`;
}

export type AppointmentStatus = 'pending' | 'confirmed' | 'completed' | 'cancelled';

export interface Appointment {
  id: number;
  serial_no: number;
  doctor_id: number;
  doctor_name_bn: string;
  doctor_name_en: string;
  doctor_degrees?: string;
  category_name_bn: string;
  category_name_en?: string;
  visit_time: string;
  room_no: string;
  appointment_date: string; // YYYY-MM-DD
  patient_name: string;
  patient_age: string;
  patient_address: string;
  patient_phone: string;
  reference_by: string;
  disease_selected: string;
  status: AppointmentStatus;
  created_at: string;
  deleted_at: string | null;
}

export interface SiteSettings {
  site_name_bn: string;
  site_name_en: string;
  nav_brand: string;
  reg_codes: string;
  address: string;
  serial_phone: string;
  manager_phone: string;
  email: string;
  pad_header_url: string;
  logo_url: string;
  hero_notice: string;
  hero_subtitle: string;
  opening_hours: string;
  about_title: string;
  about_body: string;
  about_highlights: string; // newline-separated highlights
  footer_text: string;
  footer_copyright: string;
}

export interface RecycleBinData {
  appointments: Appointment[];
  doctors: Doctor[];
  categories: Category[];
}

export interface BootstrapResponse {
  settings: SiteSettings;
  categories: Category[];
  doctors: Doctor[];
  today: string;
  todayDayKey: DayKey;
}
