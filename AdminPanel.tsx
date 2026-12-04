import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  CalendarDays,
  Download,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  Menu,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  Settings,
  Stethoscope,
  Trash2,
  X,
} from 'lucide-react';
import {
  formatReadableDate,
  getOffsetDateIso,
  getTodayIso,
  type Appointment,
  type AppointmentStatus,
  type Category,
  type DayKey,
  type Doctor,
  type RecycleBinData,
  type SiteSettings,
} from '../types';
import { api } from '../utils/api';
import { exportElementToPdf } from '../utils/pdfExport';
import { ClinicLogo, ClinicPadHeader } from './ClinicPadHeader';
import { AdminDoctorsSection } from './AdminDoctorsSection';
import { AdminSettingsSection } from './AdminSettingsSection';

export type AdminSection =
  | 'overview'
  | 'appointments'
  | 'doctors'
  | 'categories'
  | 'settings'
  | 'recycle';

interface AdminPanelProps {
  token: string;
  adminUsername: string;
  isDefaultPassword: boolean;
  settings: SiteSettings;
  categories: Category[];
  doctors: Doctor[];
  today: string;
  todayDayKey: DayKey;
  onExitToSite: () => void;
  onLogout: () => void;
  onRefreshBootstrap: () => Promise<void>;
  onSettingsUpdated: (settings: SiteSettings) => void;
  onPasswordChanged: (newUsername: string) => void;
}

const STATUS_LABELS: Record<AppointmentStatus, { bn: string; color: string }> = {
  pending: { bn: 'অপেক্ষমাণ', color: 'text-[#8F6B16]' },
  confirmed: { bn: 'নিশ্চিত', color: 'text-[#0B7A41]' },
  completed: { bn: 'সম্পন্ন', color: 'text-[#1B3589]' },
  cancelled: { bn: 'বাতিল', color: 'text-[#C81E25]' },
};

export function AdminPanel({
  token,
  adminUsername,
  isDefaultPassword,
  settings,
  categories,
  doctors,
  today,
  todayDayKey,
  onExitToSite,
  onLogout,
  onRefreshBootstrap,
  onSettingsUpdated,
  onPasswordChanged,
}: AdminPanelProps) {
  const [section, setSection] = useState<AdminSection>('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  const showToast = useCallback((type: 'ok' | 'err', msg: string) => {
    setToast({ type, msg });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(t);
  }, [toast]);

  // Appointments state
  const [dateMode, setDateMode] = useState<'single' | 'range' | 'all'>('single');
  const [filterDate, setFilterDate] = useState(today || getTodayIso());
  const [dateFrom, setDateFrom] = useState(today || getTodayIso());
  const [dateTo, setDateTo] = useState(today || getTodayIso());
  const [filterDoctor, setFilterDoctor] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [searchAppt, setSearchAppt] = useState('');
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [loadingAppts, setLoadingAppts] = useState(false);
  const [todayCount, setTodayCount] = useState(0);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [confirmDeleteApptId, setConfirmDeleteApptId] = useState<number | null>(null);
  const printSheetRef = useRef<HTMLDivElement | null>(null);

  // Quick walk-in appointment modal
  const [walkInOpen, setWalkInOpen] = useState(false);
  const [walkInDoctorId, setWalkInDoctorId] = useState(String(doctors[0]?.id ?? ''));
  const [walkInDate, setWalkInDate] = useState(getTodayIso());
  const [walkInName, setWalkInName] = useState('');
  const [walkInAge, setWalkInAge] = useState('');
  const [walkInPhone, setWalkInPhone] = useState('');
  const [walkInAddress, setWalkInAddress] = useState('');
  const [walkInRef, setWalkInRef] = useState('');
  const [walkInSaving, setWalkInSaving] = useState(false);

  // Categories modal state
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editingCatId, setEditingCatId] = useState<number | null>(null);
  const [catNameBn, setCatNameBn] = useState('');
  const [catNameEn, setCatNameEn] = useState('');
  const [catDiseases, setCatDiseases] = useState('');
  const [catDesc, setCatDesc] = useState('');
  const [catOrder, setCatOrder] = useState('0');
  const [catSaving, setCatSaving] = useState(false);
  const [confirmDeleteCatId, setConfirmDeleteCatId] = useState<number | null>(null);

  // Recycle Bin state
  const [binTab, setBinTab] = useState<'appointments' | 'doctors' | 'categories'>('appointments');
  const [binData, setBinData] = useState<RecycleBinData>({
    appointments: [],
    doctors: [],
    categories: [],
  });
  const [loadingBin, setLoadingBin] = useState(false);
  const [confirmPermKey, setConfirmPermKey] = useState<string | null>(null);
  const [confirmEmptyBin, setConfirmEmptyBin] = useState(false);

  const loadAppointments = useCallback(async () => {
    setLoadingAppts(true);
    try {
      const params: Record<string, string> = {};
      if (dateMode === 'single' && filterDate) params.date = filterDate;
      if (dateMode === 'range') {
        if (dateFrom) params.dateFrom = dateFrom;
        if (dateTo) params.dateTo = dateTo;
      }
      if (filterDoctor !== 'all') params.doctorId = filterDoctor;
      if (filterStatus !== 'all') params.status = filterStatus;
      if (searchAppt.trim()) params.search = searchAppt.trim();

      const res = await api.getAppointments(token, params);
      setAppointments(res.appointments);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'অ্যাপয়েন্টমেন্ট লোড হয়নি।');
    } finally {
      setLoadingAppts(false);
    }
  }, [dateFrom, dateMode, dateTo, filterDate, filterDoctor, filterStatus, searchAppt, showToast, token]);

  const loadTodayCount = useCallback(async () => {
    try {
      const res = await api.getAppointments(token, { date: today || getTodayIso() });
      setTodayCount(res.total);
    } catch {
      // silent
    }
  }, [today, token]);

  const loadRecycleBin = useCallback(async () => {
    setLoadingBin(true);
    try {
      const res = await api.getRecycleBin(token);
      setBinData(res);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'রিসাইকেল বিন লোড হয়নি।');
    } finally {
      setLoadingBin(false);
    }
  }, [showToast, token]);

  useEffect(() => {
    loadTodayCount();
    loadRecycleBin();
  }, [loadTodayCount, loadRecycleBin]);

  useEffect(() => {
    if (section === 'appointments' || section === 'overview') {
      loadAppointments();
    }
    if (section === 'recycle') {
      loadRecycleBin();
    }
  }, [section, loadAppointments, loadRecycleBin]);

  const totalBinCount =
    binData.appointments.length + binData.doctors.length + binData.categories.length;

  const todayDoctorsCount = useMemo(
    () => doctors.filter((d) => d.is_active && d.chamber_days.includes(todayDayKey)).length,
    [doctors, todayDayKey]
  );

  const reportSubtitle = useMemo(() => {
    const parts: string[] = [];
    if (dateMode === 'single') {
      parts.push(`তারিখ: ${formatReadableDate(filterDate)}`);
    } else if (dateMode === 'range') {
      parts.push(`তারিখ: ${dateFrom} থেকে ${dateTo}`);
    } else {
      parts.push('সকল তারিখ');
    }
    if (filterDoctor !== 'all') {
      const d = doctors.find((x) => String(x.id) === filterDoctor);
      if (d) parts.push(`ডাক্তার: ${d.name_bn}`);
    } else {
      parts.push('সকল ডাক্তার');
    }
    if (filterStatus !== 'all') {
      parts.push(`অবস্থা: ${STATUS_LABELS[filterStatus as AppointmentStatus]?.bn ?? filterStatus}`);
    }
    return parts.join('  ·  ');
  }, [dateFrom, dateMode, dateTo, doctors, filterDate, filterDoctor, filterStatus]);

  const handleStatusChange = async (id: number, status: AppointmentStatus) => {
    try {
      await api.updateAppointmentStatus(token, id, status);
      setAppointments((prev) => prev.map((a) => (a.id === id ? { ...a, status } : a)));
      showToast('ok', 'অবস্থা আপডেট করা হয়েছে।');
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'আপডেট ব্যর্থ হয়েছে।');
    }
  };

  const handleSoftDeleteAppt = async (id: number) => {
    try {
      await api.deleteAppointment(token, id);
      setConfirmDeleteApptId(null);
      await Promise.all([loadAppointments(), loadTodayCount(), loadRecycleBin()]);
      showToast('ok', 'অ্যাপয়েন্টমেন্ট রিসাইকেল বিনে সরানো হয়েছে।');
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'মুছতে সমস্যা হয়েছে।');
    }
  };

  const handleDownloadPdf = async () => {
    if (!printSheetRef.current || downloadingPdf) return;
    setDownloadingPdf(true);
    try {
      const el = printSheetRef.current;
      // Temporarily reveal off-screen for clean capture
      const prevDisplay = el.style.display;
      const prevPos = el.style.position;
      const prevLeft = el.style.left;
      const prevWidth = el.style.width;
      el.style.display = 'block';
      el.style.position = 'fixed';
      el.style.left = '-9999px';
      el.style.top = '0';
      el.style.width = '920px';

      const dateTag =
        dateMode === 'single'
          ? filterDate
          : dateMode === 'range'
          ? `${dateFrom}_to_${dateTo}`
          : 'all-dates';

      await exportElementToPdf(el, `appointments-${dateTag}.pdf`);

      el.style.display = prevDisplay;
      el.style.position = prevPos;
      el.style.left = prevLeft;
      el.style.width = prevWidth;
      showToast('ok', 'অ্যাপয়েন্টমেন্ট PDF সফলভাবে ডাউনলোড হয়েছে।');
    } catch {
      showToast('err', 'PDF ডাউনলোডে সমস্যা হয়েছে। প্রিন্ট অপশন ব্যবহার করে Save as PDF চেষ্টা করুন।');
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handleWalkInSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setWalkInSaving(true);
    try {
      await api.createAppointment({
        doctor_id: Number(walkInDoctorId),
        appointment_date: walkInDate,
        patient_name: walkInName,
        patient_age: walkInAge,
        patient_phone: walkInPhone,
        patient_address: walkInAddress,
        reference_by: walkInRef,
      });
      setWalkInOpen(false);
      setWalkInName('');
      setWalkInAge('');
      setWalkInPhone('');
      setWalkInAddress('');
      setWalkInRef('');
      await Promise.all([loadAppointments(), loadTodayCount()]);
      showToast('ok', 'নতুন সিরিয়াল সফলভাবে যুক্ত করা হয়েছে।');
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'সিরিয়াল যুক্ত হয়নি।');
    } finally {
      setWalkInSaving(false);
    }
  };

  // Category CRUD handlers
  const openAddCat = () => {
    setEditingCatId(null);
    setCatNameBn('');
    setCatNameEn('');
    setCatDiseases('');
    setCatDesc('');
    setCatOrder(String(categories.length + 1));
    setCatModalOpen(true);
  };

  const openEditCat = (cat: Category) => {
    setEditingCatId(cat.id);
    setCatNameBn(cat.name_bn);
    setCatNameEn(cat.name_en);
    setCatDiseases(cat.diseases);
    setCatDesc(cat.description);
    setCatOrder(String(cat.sort_order));
    setCatModalOpen(true);
  };

  const handleSaveCat = async (e: FormEvent) => {
    e.preventDefault();
    setCatSaving(true);
    try {
      const payload = {
        name_bn: catNameBn.trim(),
        name_en: catNameEn.trim() || catNameBn.trim(),
        diseases: catDiseases.trim(),
        description: catDesc.trim(),
        sort_order: Number(catOrder) || 0,
      };
      if (editingCatId) {
        await api.updateCategory(token, editingCatId, payload);
        showToast('ok', 'বিভাগ আপডেট করা হয়েছে।');
      } else {
        await api.createCategory(token, payload);
        showToast('ok', 'নতুন বিভাগ যুক্ত করা হয়েছে।');
      }
      setCatModalOpen(false);
      await onRefreshBootstrap();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'সংরক্ষণ ব্যর্থ হয়েছে।');
    } finally {
      setCatSaving(false);
    }
  };

  const handleDeleteCat = async (id: number) => {
    try {
      await api.deleteCategory(token, id);
      setConfirmDeleteCatId(null);
      await Promise.all([onRefreshBootstrap(), loadRecycleBin()]);
      showToast('ok', 'বিভাগ রিসাইকেল বিনে সরানো হয়েছে।');
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'মুছতে সমস্যা হয়েছে।');
    }
  };

  // Recycle Bin handlers
  const handleRestore = async (type: 'appointment' | 'doctor' | 'category', id: number) => {
    try {
      await api.restoreFromBin(token, type, id);
      await Promise.all([onRefreshBootstrap(), loadAppointments(), loadTodayCount(), loadRecycleBin()]);
      showToast('ok', 'তথ্যটি সফলভাবে পুনরুদ্ধার করা হয়েছে।');
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'পুনরুদ্ধার ব্যর্থ হয়েছে।');
    }
  };

  const handlePermanentDelete = async (
    type: 'appointment' | 'doctor' | 'category',
    id: number
  ) => {
    try {
      await api.permanentDeleteFromBin(token, type, id);
      setConfirmPermKey(null);
      await loadRecycleBin();
      showToast('ok', 'তথ্যটি স্থায়ীভাবে মুছে ফেলা হয়েছে।');
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'স্থায়ীভাবে মুছা যায়নি।');
    }
  };

  const handleEmptyBin = async () => {
    try {
      await api.emptyRecycleBin(token);
      setConfirmEmptyBin(false);
      await loadRecycleBin();
      showToast('ok', 'রিসাইকেল বিন খালি করা হয়েছে।');
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'খালি করতে সমস্যা হয়েছে।');
    }
  };

  const navItems: Array<{
    id: AdminSection;
    label: string;
    icon: typeof LayoutDashboard;
    count?: number;
  }> = [
    { id: 'overview', label: 'ড্যাশবোর্ড', icon: LayoutDashboard },
    { id: 'appointments', label: 'Appointments', icon: CalendarDays, count: todayCount },
    { id: 'doctors', label: 'ডাক্তারবৃন্দ', icon: Stethoscope, count: doctors.length },
    { id: 'categories', label: 'বিভাগ / ক্যাটাগরি', icon: FolderKanban, count: categories.length },
    { id: 'settings', label: 'সাইট সেটিংস', icon: Settings },
    { id: 'recycle', label: 'রিসাইকেল বিন', icon: Trash2, count: totalBinCount },
  ];

  const activeNavLabel = navItems.find((n) => n.id === section)?.label ?? 'ড্যাশবোর্ড';

  return (
    <div className="min-h-screen flex bg-[#F5F7FB] text-[#111B33]">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="no-print fixed inset-0 z-40 bg-black/40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar (256px) */}
      <aside
        className={`no-print fixed lg:sticky top-0 left-0 z-50 h-screen w-64 bg-white border-r border-[#DCE2EE] flex flex-col justify-between transition-transform duration-200 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div>
          <div className="h-1 w-full bg-gradient-to-r from-[#1B3589] via-[#0B7A41] to-[#D4A62A]" />
          <div className="h-16 px-4 border-b border-[#DCE2EE] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <ClinicLogo logoUrl={settings.logo_url} alt={settings.site_name_en} size="xs" />
              <div className="min-w-0">
                <p className="text-sm font-bold text-[#1B3589] font-display truncate">
                  {settings.nav_brand}
                </p>
                <p className="text-[11px] text-[#5B6882] truncate">Admin · ID: {adminUsername}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              className="lg:hidden p-1.5 rounded text-[#4A5875] hover:bg-[#EEF2FA] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <nav className="p-3 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setSection(item.id);
                    setSidebarOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-3 py-2.5 rounded-md text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#EEF2FA] text-[#1B3589] font-semibold'
                      : 'text-[#314061] hover:bg-[#F3F6FC] hover:text-[#111B33]'
                  }`}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.count !== undefined && (
                    <span className="text-xs font-mono tabular-nums text-[#5B6882]">
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-3 border-t border-[#DCE2EE] space-y-1">
          <button
            type="button"
            onClick={onExitToSite}
            className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-md text-sm font-medium text-[#314061] hover:bg-[#F3F6FC] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span>ওয়েবসাইটে ফিরুন</span>
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-md text-sm font-medium text-[#C81E25] hover:bg-[#FEF2F2] cursor-pointer"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            <span>লগআউট</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Breadcrumb Bar */}
        <header className="no-print sticky top-0 z-30 h-16 bg-white border-b border-[#DCE2EE] px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="মেন্যু খুলুন"
              className="lg:hidden p-2 rounded-md text-[#314061] hover:bg-[#EEF2FA] cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-[#5B6882] hidden sm:inline">Admin</span>
              <span className="text-[#C6CFE0] hidden sm:inline">/</span>
              <h1 className="font-bold text-[#111B33] font-display truncate">{activeNavLabel}</h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {section === 'appointments' && (
              <>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-[#DCE2EE] bg-white text-xs font-semibold text-[#111B33] hover:border-[#1B3589] cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">প্রিন্ট</span>
                </button>
                <button
                  type="button"
                  disabled={downloadingPdf}
                  onClick={handleDownloadPdf}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#1B3589] text-white text-xs font-semibold hover:bg-[#122461] disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{downloadingPdf ? 'তৈরি হচ্ছে...' : 'PDF ডাউনলোড'}</span>
                </button>
              </>
            )}
            {section !== 'appointments' && (
              <button
                type="button"
                onClick={() => setSection('appointments')}
                className="px-3.5 py-2 rounded-md bg-[#1B3589] text-white text-xs font-semibold hover:bg-[#122461] cursor-pointer whitespace-nowrap shrink-0"
              >
                অ্যাপয়েন্টমেন্ট দেখুন
              </button>
            )}
          </div>
        </header>

        {/* Main Viewport */}
        <main className="no-print flex-1 p-4 sm:p-6 lg:p-8 max-w-[1400px] w-full mx-auto space-y-6">
          {toast && (
            <div
              className={`flex items-center justify-between gap-3 px-4 py-3 rounded-md border text-sm font-medium ${
                toast.type === 'ok'
                  ? 'bg-[#EAF7F0] border-[#AEE0C4] text-[#1B3589]'
                  : 'bg-[#FEF2F2] border-[#FECACA] text-[#C81E25]'
              }`}
            >
              <span>{toast.msg}</span>
              <button
                type="button"
                onClick={() => setToast(null)}
                className="opacity-70 hover:opacity-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* OVERVIEW */}
          {section === 'overview' && (
            <div className="space-y-6">
              {isDefaultPassword && (
                <div className="bg-[#FFF7ED] border border-[#FED7AA] rounded-lg px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs sm:text-sm text-[#9A3412]">
                  <span>
                    নিরাপত্তা বার্তা: বর্তমানে ডিফল্ট পাসওয়ার্ড চালু আছে। সেটিংস থেকে আপনার নতুন পাসওয়ার্ড সেট করুন।
                  </span>
                  <button
                    type="button"
                    onClick={() => setSection('settings')}
                    className="font-semibold underline underline-offset-4 whitespace-nowrap shrink-0 self-start sm:self-auto cursor-pointer"
                  >
                    পাসওয়ার্ড পরিবর্তন →
                  </button>
                </div>
              )}

              {/* 4-column flat stat strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-[#DCE2EE] rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-[#DCE2EE]">
                <div className="p-5">
                  <p className="text-xs text-[#4A5875]">আজকের অ্যাপয়েন্টমেন্ট</p>
                  <p className="text-3xl font-bold font-mono tabular-nums text-[#1B3589] mt-1">
                    {todayCount}
                  </p>
                  <p className="text-[11px] text-[#5B6882] mt-1 tabular-nums">
                    {formatReadableDate(today)}
                  </p>
                </div>
                <div className="p-5 border-l border-[#DCE2EE] lg:border-l-0">
                  <p className="text-xs text-[#4A5875]">আজকের চেম্বার ডাক্তার</p>
                  <p className="text-3xl font-bold font-mono tabular-nums text-[#111B33] mt-1">
                    {todayDoctorsCount}
                  </p>
                  <p className="text-[11px] text-[#5B6882] mt-1">সক্রিয় বিশেষজ্ঞ</p>
                </div>
                <div className="p-5">
                  <p className="text-xs text-[#4A5875]">মোট ডাক্তার / বিভাগ</p>
                  <p className="text-3xl font-bold font-mono tabular-nums text-[#111B33] mt-1">
                    {doctors.length}{' '}
                    <span className="text-lg text-[#5B6882] font-normal">/ {categories.length}</span>
                  </p>
                  <p className="text-[11px] text-[#5B6882] mt-1">তালিকাভুক্ত</p>
                </div>
                <div className="p-5 border-l border-[#DCE2EE] lg:border-l-0">
                  <p className="text-xs text-[#4A5875]">রিসাইকেল বিন</p>
                  <p className="text-3xl font-bold font-mono tabular-nums text-[#111B33] mt-1">
                    {totalBinCount}
                  </p>
                  <button
                    type="button"
                    onClick={() => setSection('recycle')}
                    className="text-[11px] text-[#1B3589] hover:underline mt-1 cursor-pointer"
                  >
                    বিন দেখুন →
                  </button>
                </div>
              </div>

              {/* Recent/Today's Appointments Quick Table */}
              <div className="bg-white border border-[#DCE2EE] rounded-lg overflow-hidden">
                <div className="px-5 py-4 border-b border-[#DCE2EE] flex items-center justify-between">
                  <h2 className="text-base font-bold font-display text-[#111B33]">
                    সাম্প্রতিক অ্যাপয়েন্টমেন্ট ({appointments.length})
                  </h2>
                  <button
                    type="button"
                    onClick={() => setSection('appointments')}
                    className="text-xs font-semibold text-[#1B3589] hover:underline cursor-pointer"
                  >
                    ফিল্টার, প্রিন্ট ও PDF →
                  </button>
                </div>
                {appointments.length === 0 ? (
                  <p className="p-8 text-center text-sm text-[#5B6882]">
                    নির্বাচিত তারিখে কোনো অ্যাপয়েন্টমেন্ট নেই।
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="bg-[#F3F6FC] border-b border-[#DCE2EE] text-xs font-semibold text-[#4A5875]">
                          <th className="py-2.5 px-4">সিরিয়াল</th>
                          <th className="py-2.5 px-4">রোগীর নাম ও বয়স</th>
                          <th className="py-2.5 px-4">মোবাইল</th>
                          <th className="py-2.5 px-4">ডাক্তার</th>
                          <th className="py-2.5 px-4">তারিখ ও সময়</th>
                          <th className="py-2.5 px-4">অবস্থা</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EDF1F8]">
                        {appointments.slice(0, 8).map((a) => (
                          <tr key={a.id} className="hover:bg-[#F8FAFD]">
                            <td className="py-2.5 px-4 font-mono font-bold tabular-nums text-[#C81E25]">
                              #{String(a.serial_no).padStart(2, '0')}
                            </td>
                            <td className="py-2.5 px-4">
                              <p className="font-medium text-[#111B33]">{a.patient_name}</p>
                              <p className="text-xs text-[#4A5875]">{a.patient_age} বছর · {a.patient_address}</p>
                            </td>
                            <td className="py-2.5 px-4 font-mono text-xs tabular-nums">
                              {a.patient_phone}
                            </td>
                            <td className="py-2.5 px-4 text-xs font-medium text-[#111B33]">
                              {a.doctor_name_bn}
                            </td>
                            <td className="py-2.5 px-4 text-xs tabular-nums text-[#4A5875]">
                              {a.appointment_date} · {a.visit_time}
                            </td>
                            <td className="py-2.5 px-4 text-xs font-semibold">
                              <span className={STATUS_LABELS[a.status]?.color}>
                                {STATUS_LABELS[a.status]?.bn}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* APPOINTMENTS MANAGEMENT + DATE FILTER + PRINT + PDF */}
          {section === 'appointments' && (
            <div className="space-y-5">
              {/* Filter Bar */}
              <div className="bg-white border border-[#DCE2EE] rounded-lg p-4 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  {/* Quick Date Mode Buttons */}
                  <div className="inline-flex items-center gap-1 p-1 bg-[#E9EEF7] rounded-md">
                    <button
                      type="button"
                      onClick={() => {
                        setDateMode('single');
                        setFilterDate(getTodayIso());
                      }}
                      className={`px-3 py-1.5 text-xs font-semibold rounded cursor-pointer whitespace-nowrap ${
                        dateMode === 'single' && filterDate === getTodayIso()
                          ? 'bg-white text-[#1B3589] shadow-xs'
                          : 'text-[#4A5875] hover:text-[#111B33]'
                      }`}
                    >
                      আজ
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDateMode('single');
                        setFilterDate(getOffsetDateIso(1));
                      }}
                      className={`px-3 py-1.5 text-xs font-semibold rounded cursor-pointer whitespace-nowrap ${
                        dateMode === 'single' && filterDate === getOffsetDateIso(1)
                          ? 'bg-white text-[#1B3589] shadow-xs'
                          : 'text-[#4A5875] hover:text-[#111B33]'
                      }`}
                    >
                      আগামীকাল
                    </button>
                    <button
                      type="button"
                      onClick={() => setDateMode('range')}
                      className={`px-3 py-1.5 text-xs font-semibold rounded cursor-pointer whitespace-nowrap ${
                        dateMode === 'range'
                          ? 'bg-white text-[#1B3589] shadow-xs'
                          : 'text-[#4A5875] hover:text-[#111B33]'
                      }`}
                    >
                      তারিখ রেঞ্জ
                    </button>
                    <button
                      type="button"
                      onClick={() => setDateMode('all')}
                      className={`px-3 py-1.5 text-xs font-semibold rounded cursor-pointer whitespace-nowrap ${
                        dateMode === 'all'
                          ? 'bg-white text-[#1B3589] shadow-xs'
                          : 'text-[#4A5875] hover:text-[#111B33]'
                      }`}
                    >
                      সকল তারিখ
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setWalkInDoctorId(String(doctors[0]?.id ?? ''));
                      setWalkInDate(dateMode === 'single' ? filterDate : getTodayIso());
                      setWalkInOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-[#1B3589] text-[#1B3589] text-xs font-semibold hover:bg-[#EEF2FA] cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    ম্যানুয়াল সিরিয়াল যোগ করুন
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {dateMode === 'single' && (
                    <div>
                      <label className="block text-[11px] font-semibold text-[#4A5875] mb-1">
                        তারিখ (Date)
                      </label>
                      <input
                        type="date"
                        value={filterDate}
                        onChange={(e) => setFilterDate(e.target.value)}
                        className="w-full h-9 px-2.5 rounded-md border border-[#C6CFE0] text-sm font-mono tabular-nums"
                      />
                    </div>
                  )}
                  {dateMode === 'range' && (
                    <>
                      <div>
                        <label className="block text-[11px] font-semibold text-[#4A5875] mb-1">
                          শুরুর তারিখ
                        </label>
                        <input
                          type="date"
                          value={dateFrom}
                          onChange={(e) => setDateFrom(e.target.value)}
                          className="w-full h-9 px-2.5 rounded-md border border-[#C6CFE0] text-sm font-mono tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-[#4A5875] mb-1">
                          শেষের তারিখ
                        </label>
                        <input
                          type="date"
                          value={dateTo}
                          onChange={(e) => setDateTo(e.target.value)}
                          className="w-full h-9 px-2.5 rounded-md border border-[#C6CFE0] text-sm font-mono tabular-nums"
                        />
                      </div>
                    </>
                  )}
                  <div>
                    <label className="block text-[11px] font-semibold text-[#4A5875] mb-1">
                      ডাক্তার ফিল্টার
                    </label>
                    <select
                      value={filterDoctor}
                      onChange={(e) => setFilterDoctor(e.target.value)}
                      className="w-full h-9 px-2.5 rounded-md border border-[#C6CFE0] text-sm bg-white"
                    >
                      <option value="all">সকল ডাক্তার</option>
                      {doctors.map((d) => (
                        <option key={d.id} value={String(d.id)}>
                          {d.name_bn}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#4A5875] mb-1">
                      স্ট্যাটাস
                    </label>
                    <select
                      value={filterStatus}
                      onChange={(e) => setFilterStatus(e.target.value)}
                      className="w-full h-9 px-2.5 rounded-md border border-[#C6CFE0] text-sm bg-white"
                    >
                      <option value="all">সকল অবস্থা</option>
                      <option value="confirmed">নিশ্চিত</option>
                      <option value="pending">অপেক্ষমাণ</option>
                      <option value="completed">সম্পন্ন</option>
                      <option value="cancelled">বাতিল</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#4A5875] mb-1">
                      সার্চ (নাম / ফোন / Ref.)
                    </label>
                    <input
                      type="search"
                      value={searchAppt}
                      onChange={(e) => setSearchAppt(e.target.value)}
                      placeholder="রোগীর নাম বা মোবাইল..."
                      className="w-full h-9 px-2.5 rounded-md border border-[#C6CFE0] text-sm"
                    />
                  </div>
                </div>
              </div>

              {/* Result summary */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#4A5875]">
                <span>{reportSubtitle}</span>
                <span className="font-mono tabular-nums font-semibold text-[#111B33]">
                  মোট সিরিয়াল: {appointments.length} টি
                </span>
              </div>

              {/* Data Table */}
              <div className="bg-white border border-[#DCE2EE] rounded-lg overflow-hidden">
                {loadingAppts ? (
                  <div className="p-8 text-center text-sm text-[#5B6882]">লোড হচ্ছে...</div>
                ) : appointments.length === 0 ? (
                  <div className="p-10 text-center space-y-2">
                    <p className="text-sm font-semibold text-[#111B33]">
                      এই ফিল্টারে কোনো অ্যাপয়েন্টমেন্ট পাওয়া যায়নি।
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setDateMode('all');
                        setFilterDoctor('all');
                        setFilterStatus('all');
                        setSearchAppt('');
                      }}
                      className="text-xs font-semibold text-[#1B3589] hover:underline cursor-pointer"
                    >
                      সকল অ্যাপয়েন্টমেন্ট দেখুন
                    </button>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="bg-[#F3F6FC] border-b border-[#DCE2EE] text-xs font-semibold text-[#4A5875]">
                          <th className="py-3 px-3">সিরিয়াল</th>
                          <th className="py-3 px-3">তারিখ</th>
                          <th className="py-3 px-3">রোগীর নাম ও বয়স</th>
                          <th className="py-3 px-3">মোবাইল ও ঠিকানা</th>
                          <th className="py-3 px-3">Ref.</th>
                          <th className="py-3 px-3">ডাক্তার ও সময়</th>
                          <th className="py-3 px-3">অবস্থা</th>
                          <th className="py-3 px-3 text-right">মুছুন</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EDF1F8]">
                        {appointments.map((a) => (
                          <tr key={a.id} className="hover:bg-[#F8FAFD]">
                            <td className="py-3 px-3 font-mono font-bold tabular-nums text-[#C81E25] whitespace-nowrap">
                              #{String(a.serial_no).padStart(2, '0')}
                            </td>
                            <td className="py-3 px-3 font-mono text-xs tabular-nums whitespace-nowrap text-[#314061]">
                              {a.appointment_date}
                            </td>
                            <td className="py-3 px-3">
                              <p className="font-semibold text-[#111B33]">{a.patient_name}</p>
                              <p className="text-xs text-[#4A5875] tabular-nums">
                                বয়স: {a.patient_age}
                                {a.disease_selected ? ` · ${a.disease_selected}` : ''}
                              </p>
                            </td>
                            <td className="py-3 px-3 text-xs">
                              <p className="font-mono tabular-nums font-medium text-[#111B33]">
                                {a.patient_phone}
                              </p>
                              <p className="text-[#4A5875] max-w-[200px] truncate">
                                {a.patient_address}
                              </p>
                            </td>
                            <td className="py-3 px-3 text-xs text-[#314061]">
                              {a.reference_by || '—'}
                            </td>
                            <td className="py-3 px-3 text-xs">
                              <p className="font-semibold text-[#111B33]">{a.doctor_name_bn}</p>
                              <p className="text-[#1B3589]">{a.visit_time}</p>
                            </td>
                            <td className="py-3 px-3">
                              <select
                                value={a.status}
                                onChange={(e) =>
                                  handleStatusChange(a.id, e.target.value as AppointmentStatus)
                                }
                                className={`h-8 px-2 rounded border border-[#C6CFE0] bg-white text-xs font-semibold ${
                                  STATUS_LABELS[a.status]?.color
                                }`}
                              >
                                <option value="confirmed">নিশ্চিত</option>
                                <option value="pending">অপেক্ষমাণ</option>
                                <option value="completed">সম্পন্ন</option>
                                <option value="cancelled">বাতিল</option>
                              </select>
                            </td>
                            <td className="py-3 px-3 text-right whitespace-nowrap">
                              {confirmDeleteApptId === a.id ? (
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => handleSoftDeleteAppt(a.id)}
                                    className="px-2 py-1 rounded bg-[#C81E25] text-white text-[11px] font-semibold cursor-pointer"
                                  >
                                    নিশ্চিত
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteApptId(null)}
                                    className="px-1.5 py-1 rounded border border-[#DCE2EE] text-[11px] cursor-pointer"
                                  >
                                    না
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteApptId(a.id)}
                                  title="রিসাইকেল বিনে পাঠান"
                                  className="p-1.5 rounded text-[#4A5875] hover:text-[#C81E25] hover:bg-[#FEF2F2] cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* DOCTORS */}
          {section === 'doctors' && (
            <AdminDoctorsSection
              token={token}
              doctors={doctors}
              categories={categories}
              defaultSerialPhone={settings.serial_phone}
              onRefresh={async () => {
                await Promise.all([onRefreshBootstrap(), loadRecycleBin()]);
              }}
              onToast={showToast}
            />
          )}

          {/* CATEGORIES */}
          {section === 'categories' && (
            <div className="space-y-5">
              <div className="flex items-center justify-between">
                <p className="text-sm text-[#4A5875]">
                  মোট {categories.length} টি সক্রিয় বিভাগ। প্রতিটি বিভাগের রোগের নাম (কমা দিয়ে) অ্যাপয়েন্টমেন্ট ফর্মে ডিজিজ সিলেকশনে ব্যবহৃত হয়।
                </p>
                <button
                  type="button"
                  onClick={openAddCat}
                  className="inline-flex items-center gap-2 h-10 px-4 rounded-md bg-[#1B3589] text-white text-sm font-semibold hover:bg-[#122461] cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  নতুন বিভাগ যোগ করুন
                </button>
              </div>

              <div className="bg-white border border-[#DCE2EE] rounded-lg overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="bg-[#F3F6FC] border-b border-[#DCE2EE] text-xs font-semibold text-[#4A5875]">
                        <th className="py-3 px-4 w-16">ক্রম</th>
                        <th className="py-3 px-4">বিভাগের নাম</th>
                        <th className="py-3 px-4">সংশ্লিষ্ট রোগ / ডিজিজ</th>
                        <th className="py-3 px-4 text-right">ডাক্তার</th>
                        <th className="py-3 px-4 text-right">অ্যাকশন</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EDF1F8]">
                      {categories.map((cat) => {
                        const docCount = doctors.filter((d) => d.category_id === cat.id).length;
                        return (
                          <tr key={cat.id} className="hover:bg-[#F8FAFD]">
                            <td className="py-3 px-4 font-mono tabular-nums text-xs text-[#4A5875]">
                              {cat.sort_order}
                            </td>
                            <td className="py-3 px-4">
                              <p className="font-semibold text-[#111B33]">{cat.name_bn}</p>
                              <p className="text-xs text-[#4A5875]">{cat.name_en}</p>
                            </td>
                            <td className="py-3 px-4 text-xs text-[#314061] max-w-md">
                              {cat.diseases || '—'}
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums text-xs font-semibold text-[#1B3589]">
                              {docCount}
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              {confirmDeleteCatId === cat.id ? (
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteCat(cat.id)}
                                    className="px-2.5 py-1 rounded bg-[#C81E25] text-white text-xs font-semibold cursor-pointer"
                                  >
                                    নিশ্চিত
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteCatId(null)}
                                    className="px-2 py-1 rounded border border-[#DCE2EE] text-xs cursor-pointer"
                                  >
                                    বাতিল
                                  </button>
                                </div>
                              ) : (
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => openEditCat(cat)}
                                    className="p-2 rounded text-[#314061] hover:text-[#1B3589] hover:bg-[#EEF2FA] cursor-pointer"
                                  >
                                    <Pencil className="w-4 h-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteCatId(cat.id)}
                                    className="p-2 rounded text-[#314061] hover:text-[#C81E25] hover:bg-[#FEF2F2] cursor-pointer"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* SITE SETTINGS */}
          {section === 'settings' && (
            <AdminSettingsSection
              token={token}
              settings={settings}
              adminUsername={adminUsername}
              isDefaultPassword={isDefaultPassword}
              onSettingsUpdated={onSettingsUpdated}
              onPasswordChanged={onPasswordChanged}
              onToast={showToast}
            />
          )}

          {/* RECYCLE BIN */}
          {section === 'recycle' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex items-center gap-1 p-1 bg-[#E9EEF7] rounded-lg">
                  <button
                    type="button"
                    onClick={() => setBinTab('appointments')}
                    className={`px-3.5 py-2 text-xs font-semibold rounded-md cursor-pointer ${
                      binTab === 'appointments'
                        ? 'bg-white text-[#1B3589] shadow-xs'
                        : 'text-[#4A5875]'
                    }`}
                  >
                    অ্যাপয়েন্টমেন্ট ({binData.appointments.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setBinTab('doctors')}
                    className={`px-3.5 py-2 text-xs font-semibold rounded-md cursor-pointer ${
                      binTab === 'doctors'
                        ? 'bg-white text-[#1B3589] shadow-xs'
                        : 'text-[#4A5875]'
                    }`}
                  >
                    ডাক্তার ({binData.doctors.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setBinTab('categories')}
                    className={`px-3.5 py-2 text-xs font-semibold rounded-md cursor-pointer ${
                      binTab === 'categories'
                        ? 'bg-white text-[#1B3589] shadow-xs'
                        : 'text-[#4A5875]'
                    }`}
                  >
                    বিভাগ ({binData.categories.length})
                  </button>
                </div>

                {totalBinCount > 0 && (
                  confirmEmptyBin ? (
                    <div className="inline-flex items-center gap-2">
                      <span className="text-xs text-[#C81E25] font-medium">সব স্থায়ীভাবে মুছবেন?</span>
                      <button
                        type="button"
                        onClick={handleEmptyBin}
                        className="px-3 py-1.5 rounded bg-[#C81E25] text-white text-xs font-semibold cursor-pointer"
                      >
                        হ্যাঁ, খালি করুন
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmEmptyBin(false)}
                        className="px-3 py-1.5 rounded border border-[#DCE2EE] bg-white text-xs cursor-pointer"
                      >
                        বাতিল
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmEmptyBin(true)}
                      className="px-3.5 py-2 rounded-md border border-[#FECACA] bg-white text-[#C81E25] text-xs font-semibold hover:bg-[#FEF2F2] cursor-pointer"
                    >
                      রিসাইকেল বিন খালি করুন
                    </button>
                  )
                )}
              </div>

              <div className="bg-white border border-[#DCE2EE] rounded-lg overflow-hidden">
                {loadingBin ? (
                  <p className="p-8 text-center text-sm text-[#5B6882]">লোড হচ্ছে...</p>
                ) : binTab === 'appointments' ? (
                  binData.appointments.length === 0 ? (
                    <p className="p-10 text-center text-sm text-[#5B6882]">
                      রিসাইকেল বিনে কোনো মুছে ফেলা অ্যাপয়েন্টমেন্ট নেই।
                    </p>
                  ) : (
                    <div className="divide-y divide-[#EDF1F8]">
                      {binData.appointments.map((a) => {
                        const key = `a-${a.id}`;
                        return (
                          <div
                            key={a.id}
                            className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                          >
                            <div className="text-sm">
                              <p className="font-semibold text-[#111B33]">
                                #{String(a.serial_no).padStart(2, '0')} · {a.patient_name} ({a.patient_phone})
                              </p>
                              <p className="text-xs text-[#4A5875] mt-0.5 tabular-nums">
                                {a.doctor_name_bn} · তারিখ: {a.appointment_date} · মুছা হয়েছে:{' '}
                                {a.deleted_at?.slice(0, 10)}
                              </p>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleRestore('appointment', a.id)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-[#1B3589] text-[#1B3589] text-xs font-semibold hover:bg-[#EEF2FA] cursor-pointer"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                পুনরুদ্ধার
                              </button>
                              {confirmPermKey === key ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handlePermanentDelete('appointment', a.id)}
                                    className="px-2.5 py-1.5 rounded bg-[#C81E25] text-white text-xs font-semibold cursor-pointer"
                                  >
                                    নিশ্চিত মুছুন
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmPermKey(null)}
                                    className="px-2 py-1.5 rounded border border-[#DCE2EE] text-xs cursor-pointer"
                                  >
                                    না
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmPermKey(key)}
                                  className="px-3 py-1.5 rounded text-xs text-[#C81E25] hover:bg-[#FEF2F2] cursor-pointer"
                                >
                                  স্থায়ী মুছুন
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )
                ) : binTab === 'doctors' ? (
                  binData.doctors.length === 0 ? (
                    <p className="p-10 text-center text-sm text-[#5B6882]">
                      রিসাইকেল বিনে কোনো মুছে ফেলা ডাক্তার নেই।
                    </p>
                  ) : (
                    <div className="divide-y divide-[#EDF1F8]">
                      {binData.doctors.map((d) => {
                        const key = `d-${d.id}`;
                        return (
                          <div
                            key={d.id}
                            className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                          >
                            <div className="text-sm">
                              <p className="font-semibold text-[#111B33]">{d.name_bn}</p>
                              <p className="text-xs text-[#4A5875] mt-0.5">
                                {d.category_name_bn} · {d.degrees} · মুছা হয়েছে: {d.deleted_at?.slice(0, 10)}
                              </p>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleRestore('doctor', d.id)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-[#1B3589] text-[#1B3589] text-xs font-semibold hover:bg-[#EEF2FA] cursor-pointer"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                পুনরুদ্ধার
                              </button>
                              {confirmPermKey === key ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handlePermanentDelete('doctor', d.id)}
                                    className="px-2.5 py-1.5 rounded bg-[#C81E25] text-white text-xs font-semibold cursor-pointer"
                                  >
                                    নিশ্চিত মুছুন
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmPermKey(null)}
                                    className="px-2 py-1.5 rounded border border-[#DCE2EE] text-xs cursor-pointer"
                                  >
                                    না
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmPermKey(key)}
                                  className="px-3 py-1.5 rounded text-xs text-[#C81E25] hover:bg-[#FEF2F2] cursor-pointer"
                                >
                                  স্থায়ী মুছুন
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )
                ) : binData.categories.length === 0 ? (
                  <p className="p-10 text-center text-sm text-[#5B6882]">
                    রিসাইকেল বিনে কোনো মুছে ফেলা বিভাগ নেই।
                  </p>
                ) : (
                  <div className="divide-y divide-[#EDF1F8]">
                    {binData.categories.map((c) => {
                      const key = `c-${c.id}`;
                      return (
                        <div
                          key={c.id}
                          className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="text-sm">
                            <p className="font-semibold text-[#111B33]">
                              {c.name_bn} ({c.name_en})
                            </p>
                            <p className="text-xs text-[#4A5875] mt-0.5">
                              মুছা হয়েছে: {c.deleted_at?.slice(0, 10)}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleRestore('category', c.id)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-[#1B3589] text-[#1B3589] text-xs font-semibold hover:bg-[#EEF2FA] cursor-pointer"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              পুনরুদ্ধার
                            </button>
                            {confirmPermKey === key ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handlePermanentDelete('category', c.id)}
                                  className="px-2.5 py-1.5 rounded bg-[#C81E25] text-white text-xs font-semibold cursor-pointer"
                                >
                                  নিশ্চিত মুছুন
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmPermKey(null)}
                                  className="px-2 py-1.5 rounded border border-[#DCE2EE] text-xs cursor-pointer"
                                >
                                  না
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmPermKey(key)}
                                className="px-3 py-1.5 rounded text-xs text-[#C81E25] hover:bg-[#FEF2F2] cursor-pointer"
                              >
                                স্থায়ী মুছুন
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </main>
      </div>

      {/* PRINT & PDF SHEET (Hidden on screen, visible on @media print & html2canvas capture) */}
      <div
        ref={printSheetRef}
        className="print-only print-sheet bg-white p-6"
        style={{ backgroundColor: '#FFFFFF', color: '#111B33' }}
      >
        <ClinicPadHeader settings={settings} variant="print" />

        <div className="flex items-end justify-between border-b border-[#C6CFE0] pb-2.5 mb-3">
          <div>
            <h2 className="text-lg font-bold font-display" style={{ color: '#1B3589' }}>
              অ্যাপয়েন্টমেন্ট / রোগীর সিরিয়াল তালিকা
            </h2>
            <p className="text-xs mt-0.5" style={{ color: '#314061' }}>
              {reportSubtitle}
            </p>
          </div>
          <div className="text-right text-xs" style={{ color: '#314061' }}>
            <p className="font-mono font-semibold tabular-nums">
              মোট রোগী: {appointments.length} জন
            </p>
            <p className="text-[11px] mt-0.5">
              প্রিন্ট: {new Date().toLocaleDateString('en-GB')}
            </p>
          </div>
        </div>

        <table
          className="w-full text-left border-collapse text-[11px]"
          style={{ borderColor: '#C6CFE0' }}
        >
          <thead>
            <tr style={{ backgroundColor: '#EEF3EF', color: '#111B33' }}>
              <th className="py-2 px-2 border border-[#C6CFE0] w-12">Sl.</th>
              <th className="py-2 px-2 border border-[#C6CFE0] w-20">তারিখ</th>
              <th className="py-2 px-2 border border-[#C6CFE0]">রোগীর নাম</th>
              <th className="py-2 px-2 border border-[#C6CFE0] w-12">বয়স</th>
              <th className="py-2 px-2 border border-[#C6CFE0] w-28">মোবাইল</th>
              <th className="py-2 px-2 border border-[#C6CFE0]">ঠিকানা</th>
              <th className="py-2 px-2 border border-[#C6CFE0] w-24">Ref.</th>
              <th className="py-2 px-2 border border-[#C6CFE0]">ডাক্তার ও সময়</th>
              <th className="py-2 px-2 border border-[#C6CFE0] w-16">অবস্থা</th>
            </tr>
          </thead>
          <tbody>
            {appointments.length === 0 ? (
              <tr>
                <td
                  colSpan={9}
                  className="py-6 px-3 border border-[#C6CFE0] text-center text-[#5B6882]"
                >
                  কোনো অ্যাপয়েন্টমেন্ট পাওয়া যায়নি।
                </td>
              </tr>
            ) : (
              appointments.map((a) => (
                <tr key={a.id}>
                  <td className="py-1.5 px-2 border border-[#C6CFE0] font-mono font-bold tabular-nums">
                    #{String(a.serial_no).padStart(2, '0')}
                  </td>
                  <td className="py-1.5 px-2 border border-[#C6CFE0] font-mono tabular-nums">
                    {a.appointment_date}
                  </td>
                  <td className="py-1.5 px-2 border border-[#C6CFE0] font-semibold">
                    {a.patient_name}
                  </td>
                  <td className="py-1.5 px-2 border border-[#C6CFE0] tabular-nums">
                    {a.patient_age}
                  </td>
                  <td className="py-1.5 px-2 border border-[#C6CFE0] font-mono tabular-nums">
                    {a.patient_phone}
                  </td>
                  <td className="py-1.5 px-2 border border-[#C6CFE0]">{a.patient_address}</td>
                  <td className="py-1.5 px-2 border border-[#C6CFE0]">
                    {a.reference_by || '—'}
                  </td>
                  <td className="py-1.5 px-2 border border-[#C6CFE0]">
                    <div className="font-semibold">{a.doctor_name_bn}</div>
                    <div className="text-[10px]" style={{ color: '#4A5875' }}>
                      {a.visit_time}
                    </div>
                  </td>
                  <td className="py-1.5 px-2 border border-[#C6CFE0]">
                    {STATUS_LABELS[a.status]?.bn ?? a.status}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>

        <div className="mt-10 pt-3 flex items-center justify-between text-[11px] text-[#4A5875]">
          <span>
            {settings.site_name_en} · {settings.address}
          </span>
          <span className="border-t border-[#4A5875] pt-1 px-6 text-[#111B33]">
            স্বাক্ষর (রিসেপশন / ম্যানেজার)
          </span>
        </div>
      </div>

      {/* Category Add/Edit Modal */}
      {catModalOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setCatModalOpen(false);
          }}
        >
          <div className="w-full max-w-lg bg-white rounded-xl border border-[#DCE2EE] shadow-xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#DCE2EE]">
              <h3 className="text-base font-bold font-display text-[#111B33]">
                {editingCatId ? 'বিভাগ এডিট করুন' : 'নতুন বিভাগ যোগ করুন'}
              </h3>
              <button
                type="button"
                onClick={() => setCatModalOpen(false)}
                className="p-1.5 rounded text-[#4A5875] hover:bg-[#EEF2FA] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveCat} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#111B33] mb-1">
                  বিভাগের নাম (বাংলা) *
                </label>
                <input
                  type="text"
                  required
                  value={catNameBn}
                  onChange={(e) => setCatNameBn(e.target.value)}
                  placeholder="যেমন: চক্ষু বিভাগ"
                  className="w-full h-10 px-3 rounded-md border border-[#C6CFE0] text-sm"
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="block text-xs font-semibold text-[#111B33] mb-1">
                    Department Name (English)
                  </label>
                  <input
                    type="text"
                    value={catNameEn}
                    onChange={(e) => setCatNameEn(e.target.value)}
                    placeholder="Ophthalmology"
                    className="w-full h-10 px-3 rounded-md border border-[#C6CFE0] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#111B33] mb-1">ক্রম</label>
                  <input
                    type="number"
                    min={0}
                    value={catOrder}
                    onChange={(e) => setCatOrder(e.target.value)}
                    className="w-full h-10 px-3 rounded-md border border-[#C6CFE0] text-sm font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#111B33] mb-1">
                  সংশ্লিষ্ট রোগ / ডিজিজ (কমা দিয়ে লিখুন)
                </label>
                <input
                  type="text"
                  value={catDiseases}
                  onChange={(e) => setCatDiseases(e.target.value)}
                  placeholder="চোখ লাল হওয়া, ছানি, ঝাপসা দেখা, চশমা পরীক্ষা"
                  className="w-full h-10 px-3 rounded-md border border-[#C6CFE0] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#111B33] mb-1">
                  সংক্ষিপ্ত বিবরণ
                </label>
                <textarea
                  rows={2}
                  value={catDesc}
                  onChange={(e) => setCatDesc(e.target.value)}
                  className="w-full p-3 rounded-md border border-[#C6CFE0] text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-[#E6ECF5]">
                <button
                  type="button"
                  onClick={() => setCatModalOpen(false)}
                  className="px-4 py-2 rounded-md border border-[#DCE2EE] text-sm cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={catSaving}
                  className="px-5 py-2 rounded-md bg-[#1B3589] text-white text-sm font-semibold hover:bg-[#122461] disabled:opacity-60 cursor-pointer"
                >
                  {catSaving ? 'সেভ হচ্ছে...' : 'সংরক্ষণ করুন'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Manual Walk-in Appointment Modal */}
      {walkInOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setWalkInOpen(false);
          }}
        >
          <div className="w-full max-w-lg bg-white rounded-xl border border-[#DCE2EE] shadow-xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#DCE2EE]">
              <h3 className="text-base font-bold font-display text-[#111B33]">
                ম্যানুয়াল / রিসেপশন সিরিয়াল যোগ করুন
              </h3>
              <button
                type="button"
                onClick={() => setWalkInOpen(false)}
                className="p-1.5 rounded text-[#4A5875] hover:bg-[#EEF2FA] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleWalkInSubmit} className="p-6 space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#111B33] mb-1">ডাক্তার *</label>
                <select
                  required
                  value={walkInDoctorId}
                  onChange={(e) => setWalkInDoctorId(e.target.value)}
                  className="w-full h-10 px-3 rounded-md border border-[#C6CFE0] text-sm bg-white"
                >
                  {doctors.map((d) => (
                    <option key={d.id} value={String(d.id)}>
                      {d.name_bn} ({d.category_name_bn})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#111B33] mb-1">তারিখ *</label>
                  <input
                    type="date"
                    required
                    value={walkInDate}
                    onChange={(e) => setWalkInDate(e.target.value)}
                    className="w-full h-10 px-3 rounded-md border border-[#C6CFE0] text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#111B33] mb-1">মোবাইল *</label>
                  <input
                    type="tel"
                    required
                    value={walkInPhone}
                    onChange={(e) => setWalkInPhone(e.target.value)}
                    placeholder="01XXXXXXXXX"
                    className="w-full h-10 px-3 rounded-md border border-[#C6CFE0] text-sm font-mono"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="block text-xs font-semibold text-[#111B33] mb-1">রোগীর নাম *</label>
                  <input
                    type="text"
                    required
                    value={walkInName}
                    onChange={(e) => setWalkInName(e.target.value)}
                    className="w-full h-10 px-3 rounded-md border border-[#C6CFE0] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#111B33] mb-1">বয়স *</label>
                  <input
                    type="text"
                    required
                    value={walkInAge}
                    onChange={(e) => setWalkInAge(e.target.value)}
                    className="w-full h-10 px-3 rounded-md border border-[#C6CFE0] text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#111B33] mb-1">ঠিকানা *</label>
                <input
                  type="text"
                  required
                  value={walkInAddress}
                  onChange={(e) => setWalkInAddress(e.target.value)}
                  className="w-full h-10 px-3 rounded-md border border-[#C6CFE0] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#111B33] mb-1">Ref. (ঐচ্ছিক)</label>
                <input
                  type="text"
                  value={walkInRef}
                  onChange={(e) => setWalkInRef(e.target.value)}
                  className="w-full h-10 px-3 rounded-md border border-[#C6CFE0] text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-[#E6ECF5]">
                <button
                  type="button"
                  onClick={() => setWalkInOpen(false)}
                  className="px-4 py-2 rounded-md border border-[#DCE2EE] text-sm cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={walkInSaving}
                  className="px-5 py-2 rounded-md bg-[#1B3589] text-white text-sm font-semibold hover:bg-[#122461] disabled:opacity-60 cursor-pointer"
                >
                  {walkInSaving ? 'যোগ হচ্ছে...' : 'সিরিয়াল সংরক্ষণ'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
