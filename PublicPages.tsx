import { useMemo, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  Calendar,
  Check,
  Clock,
  MapPin,
  Phone,
  Search,
  X,
} from 'lucide-react';
import {
  DAYS_OF_WEEK,
  formatDoctorFeeInline,
  formatReadableDate,
  formatTime12,
  getDayKeyFromDate,
  getDayMeta,
  getTodayIso,
  hasFollowupFee,
  type Appointment,
  type Category,
  type DayKey,
  type Doctor,
  type SiteSettings,
} from '../types';
import { api } from '../utils/api';
import { ClinicPadHeader } from './ClinicPadHeader';
import { DoctorAvatar } from './DoctorAvatar';
import { BookingSlipView } from './BookingSlipView';

export type PublicTab = 'home' | 'doctors' | 'appointments' | 'categories';

function doctorMatchesQuery(doc: Doctor, cat: Category | undefined, q: string): boolean {
  const needle = q.trim().toLowerCase();
  if (!needle) return true;
  const haystack = [
    doc.name_bn,
    doc.name_en,
    doc.degrees,
    doc.designation,
    doc.category_name_bn,
    doc.category_name_en,
    doc.diseases_treated,
    doc.room_no,
    cat?.name_bn,
    cat?.name_en,
    cat?.diseases,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  return haystack.includes(needle);
}

function getVisitingLabel(doc: Doctor): string {
  return (
    doc.visit_time_label ||
    `${formatTime12(doc.visit_start)} – ${formatTime12(doc.visit_end)}`
  );
}

function formatDaysShortBn(days: DayKey[]): string {
  if (days.length === 7) return 'প্রতিদিন (শনি – শুক্র)';
  return DAYS_OF_WEEK.filter((d) => days.includes(d.key))
    .map((d) => d.shortBn)
    .join(', ');
}

// ============================================================================
// HOME PAGE
// ============================================================================
interface HomePageProps {
  settings: SiteSettings;
  categories: Category[];
  doctors: Doctor[];
  today: string;
  todayDayKey: DayKey;
  onSelectDoctor: (doc: Doctor) => void;
  onNavigate: (tab: PublicTab) => void;
}

export function HomePage({
  settings,
  categories,
  doctors,
  today,
  todayDayKey,
  onSelectDoctor,
  onNavigate,
}: HomePageProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDay, setSelectedDay] = useState<DayKey | 'ALL'>(todayDayKey);

  const activeDoctors = useMemo(() => doctors.filter((d) => d.is_active), [doctors]);
  const catMap = useMemo(() => {
    const m = new Map<number, Category>();
    categories.forEach((c) => m.set(c.id, c));
    return m;
  }, [categories]);

  const isSearching = searchQuery.trim().length > 0;

  const displayedDoctors = useMemo(() => {
    if (isSearching) {
      return activeDoctors.filter((d) =>
        doctorMatchesQuery(d, catMap.get(d.category_id), searchQuery)
      );
    }
    if (selectedDay === 'ALL') return activeDoctors;
    return activeDoctors.filter((d) => d.chamber_days.includes(selectedDay));
  }, [activeDoctors, catMap, isSearching, searchQuery, selectedDay]);

  const todayDoctorsCount = useMemo(
    () => activeDoctors.filter((d) => d.chamber_days.includes(todayDayKey)).length,
    [activeDoctors, todayDayKey]
  );

  const todayMeta = getDayMeta(todayDayKey);
  const selectedDayMeta = selectedDay === 'ALL' ? null : getDayMeta(selectedDay);
  const highlights = useMemo(
    () =>
      settings.about_highlights
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
    [settings.about_highlights]
  );

  return (
    <div className="no-print">
      {/* Official Hospital Identity Header with Logo */}
      <ClinicPadHeader settings={settings} variant="banner" />

      {/* Harmonized Royal Blue Operational Notice Strip with Gold Highlight */}
      {settings.hero_notice && (
        <div className="bg-[#1B3589] text-white border-b-2 border-[#D4A62A]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs sm:text-sm">
            <p className="text-white/95 leading-snug">{settings.hero_notice}</p>
            <button
              type="button"
              onClick={() => onNavigate('appointments')}
              className="inline-flex items-center gap-1.5 font-semibold text-[#FDE68A] hover:text-white underline underline-offset-4 transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
            >
              সরাসরি অ্যাপয়েন্টমেন্ট নিন
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Primary Section: Today's Doctors + Unified Search */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 pb-6 border-b border-[#DCE2EE]">
          <div className="space-y-1.5 max-w-2xl">
            <p className="text-xs sm:text-[13px] font-semibold text-[#0B7A41] tabular-nums">
              {formatReadableDate(today)} · আজ মোট {todayDoctorsCount} জন বিশেষজ্ঞ ডাক্তার বসবেন
            </p>
            <h2 className="text-2xl sm:text-3xl font-bold text-[#111B33] font-display tracking-tight">
              {isSearching
                ? `সার্চ ফলাফল (${displayedDoctors.length})`
                : selectedDay === todayDayKey
                ? 'আজকে যেসকল ডাক্তার রোগী দেখবেন'
                : selectedDay === 'ALL'
                ? 'সকল বিশেষজ্ঞ ডাক্তারবৃন্দ'
                : `${selectedDayMeta?.bn} চেম্বার করবেন`}
            </h2>
            <p className="text-sm text-[#4A5875]">
              যেকোনো ডাক্তারের বক্সে ক্লিক করে বিস্তারিত প্রোফাইল দেখুন এবং অনলাইনে সিরিয়াল বুক করুন।
            </p>
          </div>

          {/* Unified Search Bar (Category / Disease OR Doctor Name) */}
          <div className="w-full lg:w-[410px] shrink-0">
            <label htmlFor="home-search" className="sr-only">
              ডাক্তারের নাম অথবা ক্যাটাগরি লিখে সার্চ করুন
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-[#1B3589] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="home-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ডাক্তারের নাম বা বিভাগ/রোগ লিখে সার্চ করুন..."
                className="w-full h-11 pl-10 pr-9 rounded-lg border border-[#C6CFE0] bg-white text-sm text-[#111B33] placeholder:text-[#6B7894] shadow-2xs focus:border-[#1B3589]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="সার্চ মুছুন"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 flex items-center justify-center text-[#4A5875] hover:text-[#111B33] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Interactive Day Filter Bar */}
        {!isSearching && (
          <div className="mt-5 flex items-center gap-1.5 overflow-x-auto pb-1">
            <div className="inline-flex items-center gap-1 p-1 bg-[#E9EEF7] rounded-lg">
              <button
                type="button"
                onClick={() => setSelectedDay(todayDayKey)}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  selectedDay === todayDayKey
                    ? 'bg-[#1B3589] text-white shadow-xs'
                    : 'text-[#314061] hover:text-[#111B33]'
                }`}
              >
                আজ ({todayMeta.shortBn})
              </button>
              {DAYS_OF_WEEK.filter((d) => d.key !== todayDayKey).map((day) => (
                <button
                  key={day.key}
                  type="button"
                  onClick={() => setSelectedDay(day.key)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    selectedDay === day.key
                      ? 'bg-white text-[#1B3589] font-semibold shadow-xs'
                      : 'text-[#4A5875] hover:text-[#111B33]'
                  }`}
                >
                  {day.shortBn}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setSelectedDay('ALL')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  selectedDay === 'ALL'
                    ? 'bg-white text-[#1B3589] font-semibold shadow-xs'
                    : 'text-[#4A5875] hover:text-[#111B33]'
                }`}
              >
                সকল
              </button>
            </div>
          </div>
        )}

        {/* Doctor Boxes Grid */}
        {displayedDoctors.length === 0 ? (
          <div className="mt-8 bg-white border border-[#DCE2EE] rounded-lg p-10 text-center space-y-3">
            <p className="text-base font-semibold text-[#111B33] font-display">
              {isSearching
                ? `"${searchQuery}" এর জন্য কোনো ডাক্তার বা বিভাগ পাওয়া যায়নি।`
                : 'এই দিনে কোনো ডাক্তারের চেম্বার নির্ধারিত নেই।'}
            </p>
            <p className="text-sm text-[#4A5875]">
              অন্য দিন নির্বাচন করুন অথবা সকল ডাক্তারের তালিকা দেখুন।
            </p>
            <div className="pt-1 flex items-center justify-center gap-3">
              {isSearching ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="px-4 py-2 rounded-md bg-[#1B3589] text-white text-sm font-medium hover:bg-[#122461] cursor-pointer"
                >
                  সার্চ রিসেট করুন
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setSelectedDay('ALL')}
                  className="px-4 py-2 rounded-md bg-[#1B3589] text-white text-sm font-medium hover:bg-[#122461] cursor-pointer"
                >
                  সকল ডাক্তার দেখুন
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="mt-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {displayedDoctors.map((doc) => {
              const sitsToday = doc.chamber_days.includes(todayDayKey);
              return (
                <button
                  key={doc.id}
                  type="button"
                  onClick={() => onSelectDoctor(doc)}
                  className="group text-left bg-white border border-[#DCE2EE] hover:border-[#1B3589] hover:-translate-y-0.5 hover:shadow-md rounded-xl p-5 transition-all duration-150 flex flex-col justify-between cursor-pointer focus-visible:ring-2 focus-visible:ring-[#1B3589]"
                >
                  <div>
                    <div className="flex items-start gap-4">
                      <DoctorAvatar
                        nameEn={doc.name_en}
                        nameBn={doc.name_bn}
                        photoUrl={doc.photo_url}
                        doctorId={doc.id}
                        size="md"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs text-[#4A5875] truncate">
                          {doc.category_name_bn}
                          {sitsToday && (
                            <span className="text-[#0B7A41] font-semibold"> · আজ বসবেন</span>
                          )}
                        </p>
                        <h3 className="text-lg font-bold text-[#111B33] font-display leading-snug mt-0.5 group-hover:text-[#1B3589] transition-colors">
                          {doc.name_bn}
                        </h3>
                        <p className="text-xs font-medium text-[#0B7A41] line-clamp-2 mt-0.5">
                          {doc.degrees}
                        </p>
                      </div>
                    </div>

                    {doc.designation && (
                      <p className="text-xs text-[#4A5875] mt-3.5 line-clamp-1">
                        {doc.designation}
                      </p>
                    )}

                    <div className="mt-4 pt-3.5 border-t border-[#EDF1F8] space-y-1.5 text-xs sm:text-[13px]">
                      <div className="flex items-center gap-2 text-[#111B33] font-medium">
                        <Clock className="w-3.5 h-3.5 text-[#0B7A41] shrink-0" />
                        <span>{getVisitingLabel(doc)}</span>
                      </div>
                      <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 text-[#4A5875]">
                        <span className="truncate">{doc.room_no || 'রিসেপশন'}</span>
                        <span className="font-mono tabular-nums text-[#111B33] font-semibold text-xs shrink-0">
                          নতুন ৳{doc.fee}
                          {hasFollowupFee(doc.followup_fee) && (
                            <span className="text-[#4A5875] font-medium">
                              {' '}· পুরাতন ৳{doc.followup_fee}
                            </span>
                          )}
                        </span>
                      </div>
                      {(isSearching || selectedDay === 'ALL') && (
                        <p className="text-xs text-[#5B6882] pt-0.5">
                          দিন: {formatDaysShortBn(doc.chamber_days)}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="mt-4 pt-3 border-t border-[#EDF1F8] flex items-center justify-between text-xs font-semibold text-[#1B3589]">
                    <span>প্রোফাইল ও সিরিয়াল বুকিং</span>
                    <ArrowRight className="w-4 h-4 transition-transform duration-150 group-hover:translate-x-1" />
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {/* Quick Navigation Strip */}
        <div className="mt-9 grid grid-cols-1 sm:grid-cols-3 bg-white border border-[#DCE2EE] rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-[#DCE2EE]">
          <div className="flex items-center justify-between p-5">
            <div>
              <p className="text-xs text-[#4A5875]">মোট বিশেষজ্ঞ চিকিৎসক</p>
              <p className="text-2xl font-bold font-mono tabular-nums text-[#1B3589] mt-0.5">
                {activeDoctors.length}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('doctors')}
              className="text-xs font-semibold text-[#1B3589] hover:underline cursor-pointer whitespace-nowrap shrink-0"
            >
              সকল ডাক্তার →
            </button>
          </div>
          <div className="flex items-center justify-between p-5">
            <div>
              <p className="text-xs text-[#4A5875]">মোট চিকিৎসা বিভাগ</p>
              <p className="text-2xl font-bold font-mono tabular-nums text-[#0B7A41] mt-0.5">
                {categories.length}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('categories')}
              className="text-xs font-semibold text-[#0B7A41] hover:underline cursor-pointer whitespace-nowrap shrink-0"
            >
              বিভাগসমূহ →
            </button>
          </div>
          <div className="flex items-center justify-between p-5 bg-[#FDF8E7]/60 rounded-b-xl sm:rounded-bl-none sm:rounded-r-xl">
            <div>
              <p className="text-xs text-[#7B5B13] font-medium">রোগ অনুযায়ী সিরিয়াল</p>
              <p className="text-sm font-mono font-bold tabular-nums text-[#C81E25] mt-1">
                {settings.serial_phone}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('appointments')}
              className="px-4 py-2 rounded-md bg-[#0B7A41] text-white text-xs font-semibold hover:bg-[#085E32] transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              সিরিয়াল নিন
            </button>
          </div>
        </div>
      </section>

      {/* Dynamic About Us Section */}
      <section className="bg-white border-t border-[#DCE2EE] py-12 sm:py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          <div className="lg:col-span-7 space-y-4">
            <p className="text-xs font-semibold text-[#8F6B16]">
              প্রতিষ্ঠান পরিচিতি · {settings.reg_codes}
            </p>
            <h2 className="text-2xl sm:text-3xl font-bold text-[#1B3589] font-display">
              {settings.about_title}
            </h2>
            <p className="text-[15px] text-[#2F3E5C] leading-relaxed max-w-2xl whitespace-pre-line">
              {settings.about_body}
            </p>
            {highlights.length > 0 && (
              <ul className="pt-3 grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm text-[#111B33]">
                {highlights.map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-[#0B7A41] shrink-0 mt-0.5" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="lg:col-span-5 bg-[#F5F7FB] border border-[#DCE2EE] rounded-xl p-6">
            <h3 className="text-base font-bold text-[#1B3589] font-display pb-3 border-b border-[#DCE2EE]">
              যোগাযোগ ও সময়সূচী
            </h3>
            <dl className="divide-y divide-[#E4E9F3] text-sm">
              <div className="py-3 flex items-start gap-3">
                <MapPin className="w-4 h-4 text-[#1B3589] shrink-0 mt-0.5" />
                <div>
                  <dt className="text-xs text-[#4A5875]">ঠিকানা</dt>
                  <dd className="font-medium text-[#111B33] mt-0.5">{settings.address}</dd>
                </div>
              </div>
              <div className="py-3 flex items-start gap-3">
                <Phone className="w-4 h-4 text-[#C81E25] shrink-0 mt-0.5" />
                <div>
                  <dt className="text-xs text-[#4A5875]">সিরিয়াল নাম্বার</dt>
                  <dd className="font-mono font-semibold text-[#C81E25] tabular-nums mt-0.5">
                    {settings.serial_phone}
                  </dd>
                  <dt className="text-xs text-[#4A5875] mt-2">ম্যানেজার</dt>
                  <dd className="font-mono font-medium text-[#111B33] tabular-nums mt-0.5">
                    {settings.manager_phone}
                  </dd>
                </div>
              </div>
              <div className="py-3 flex items-start gap-3">
                <Clock className="w-4 h-4 text-[#0B7A41] shrink-0 mt-0.5" />
                <div>
                  <dt className="text-xs text-[#4A5875]">খোলা থাকার সময়</dt>
                  <dd className="text-[#111B33] mt-0.5">{settings.opening_hours}</dd>
                </div>
              </div>
            </dl>
          </div>
        </div>
      </section>
    </div>
  );
}

// ============================================================================
// DOCTORS DIRECTORY PAGE (Clean patient-facing portrait cards, no upload button)
// ============================================================================
interface DoctorsPageProps {
  categories: Category[];
  doctors: Doctor[];
  todayDayKey: DayKey;
  onSelectDoctor: (doc: Doctor) => void;
}

export function DoctorsPage({
  categories,
  doctors,
  todayDayKey,
  onSelectDoctor,
}: DoctorsPageProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCat, setSelectedCat] = useState<number | 'all'>('all');

  const catMap = useMemo(() => {
    const m = new Map<number, Category>();
    categories.forEach((c) => m.set(c.id, c));
    return m;
  }, [categories]);

  const activeDoctors = useMemo(() => doctors.filter((d) => d.is_active), [doctors]);

  const filtered = useMemo(() => {
    return activeDoctors.filter((d) => {
      if (selectedCat !== 'all' && d.category_id !== selectedCat) return false;
      return doctorMatchesQuery(d, catMap.get(d.category_id), searchQuery);
    });
  }, [activeDoctors, catMap, searchQuery, selectedCat]);

  return (
    <section className="no-print max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 pb-6 border-b border-[#DCE2EE]">
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-[#0B7A41] tabular-nums">
            মোট {activeDoctors.length} জন বিশেষজ্ঞ চিকিৎসক · {categories.length} টি বিভাগ
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#1B3589] font-display">
            সকল ডাক্তারবৃন্দ
          </h1>
          <p className="text-sm text-[#4A5875]">
            ডাক্তারের নাম অথবা বিভাগ/রোগ লিখে খুঁজুন। যেকোনো কার্ডে ক্লিক করে প্রোফাইল ও সিরিয়াল বুক করুন।
          </p>
        </div>

        {/* Unified Search Bar */}
        <div className="w-full lg:w-[400px] shrink-0">
          <label htmlFor="doctors-search" className="sr-only">
            ডাক্তার বা বিভাগ সার্চ করুন
          </label>
          <div className="relative">
            <Search className="w-4 h-4 text-[#1B3589] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="doctors-search"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ডাক্তারের নাম বা ক্যাটাগরি লিখে সার্চ করুন..."
              className="w-full h-11 pl-10 pr-9 rounded-lg border border-[#C6CFE0] bg-white text-sm text-[#111B33] placeholder:text-[#6B7894] shadow-2xs focus:border-[#1B3589]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="সার্চ মুছুন"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 flex items-center justify-center text-[#4A5875] hover:text-[#111B33] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Category Filter Buttons */}
      <div className="mt-5 flex items-center gap-1.5 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => setSelectedCat('all')}
          className={`px-3.5 py-2 text-xs font-semibold rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            selectedCat === 'all'
              ? 'bg-[#1B3589] text-white border-[#1B3589]'
              : 'bg-white text-[#314061] border-[#DCE2EE] hover:border-[#1B3589]'
          }`}
        >
          সকল বিভাগ ({activeDoctors.length})
        </button>
        {categories.map((cat) => {
          const count = activeDoctors.filter((d) => d.category_id === cat.id).length;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCat(cat.id)}
              className={`px-3.5 py-2 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                selectedCat === cat.id
                  ? 'bg-[#1B3589] text-white border-[#1B3589]'
                  : 'bg-white text-[#314061] border-[#DCE2EE] hover:border-[#1B3589]'
              }`}
            >
              {cat.name_bn} ({count})
            </button>
          );
        })}
      </div>

      {/* Portrait Cards Grid */}
      {filtered.length === 0 ? (
        <div className="mt-8 bg-white border border-[#DCE2EE] rounded-xl p-12 text-center space-y-3">
          <p className="text-base font-semibold text-[#111B33] font-display">
            কোনো ডাক্তার খুঁজে পাওয়া যায়নি
          </p>
          <p className="text-sm text-[#4A5875]">
            সার্চ শব্দ পরিবর্তন করুন অথবা সকল বিভাগ দেখুন।
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setSelectedCat('all');
            }}
            className="px-4 py-2 rounded-md bg-[#1B3589] text-white text-sm font-medium hover:bg-[#122461] cursor-pointer"
          >
            ফিল্টার মুছুন
          </button>
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
          {filtered.map((doc) => {
            const sitsToday = doc.chamber_days.includes(todayDayKey);
            return (
              <article
                key={doc.id}
                className="group bg-white border border-[#DCE2EE] rounded-xl overflow-hidden flex flex-col justify-between hover:border-[#1B3589] hover:-translate-y-0.5 hover:shadow-md transition-all duration-150"
              >
                <div>
                  <button
                    type="button"
                    onClick={() => onSelectDoctor(doc)}
                    className="block w-full cursor-pointer text-left"
                  >
                    <DoctorAvatar
                      nameEn={doc.name_en}
                      nameBn={doc.name_bn}
                      photoUrl={doc.photo_url}
                      doctorId={doc.id}
                      size="card"
                    />
                  </button>

                  <div className="p-4 space-y-1.5">
                    <p className="text-xs text-[#4A5875] truncate">
                      {doc.category_name_bn}
                      {sitsToday && (
                        <span className="text-[#0B7A41] font-semibold"> · আজ বসবেন</span>
                      )}
                    </p>
                    <h2 className="text-base font-bold text-[#111B33] font-display leading-snug">
                      <button
                        type="button"
                        onClick={() => onSelectDoctor(doc)}
                        className="text-left group-hover:text-[#1B3589] transition-colors cursor-pointer"
                      >
                        {doc.name_bn}
                      </button>
                    </h2>
                    <p className="text-xs font-medium text-[#0B7A41] line-clamp-2 min-h-[2rem]">
                      {doc.degrees}
                    </p>
                    {doc.designation && (
                      <p className="text-xs text-[#4A5875] line-clamp-1">{doc.designation}</p>
                    )}

                    <div className="pt-2.5 mt-2 border-t border-[#EDF1F8] space-y-1 text-xs text-[#314061]">
                      <p className="flex items-center gap-1.5 font-medium text-[#111B33]">
                        <Clock className="w-3.5 h-3.5 text-[#0B7A41] shrink-0" />
                        <span className="truncate">{getVisitingLabel(doc)}</span>
                      </p>
                      <p className="flex items-center gap-1.5 text-[#4A5875]">
                        <Calendar className="w-3.5 h-3.5 text-[#1B3589] shrink-0" />
                        <span className="truncate">{formatDaysShortBn(doc.chamber_days)}</span>
                      </p>
                    </div>
                  </div>
                </div>

                <div className="px-4 py-3 border-t border-[#EDF1F8] flex items-center justify-between gap-2 bg-[#F8FAFD]">
                  <div className="text-xs font-mono tabular-nums leading-tight">
                    <span className="block font-semibold text-[#111B33]">
                      নতুন ৳{doc.fee}
                    </span>
                    {hasFollowupFee(doc.followup_fee) && (
                      <span className="block text-[11px] font-medium text-[#4A5875] mt-0.5">
                        পুরাতন ৳{doc.followup_fee}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onSelectDoctor(doc)}
                    className="px-3.5 py-1.5 rounded-md bg-[#0B7A41] text-white text-xs font-semibold hover:bg-[#085E32] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    সিরিয়াল বুক করুন
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}

// ============================================================================
// APPOINTMENTS PAGE (Step 1: Select Disease -> Step 2: Matching Doctor -> Book)
// ============================================================================
interface AppointmentsPageProps {
  settings: SiteSettings;
  categories: Category[];
  doctors: Doctor[];
  todayDayKey: DayKey;
  onBooked?: (appointment: Appointment) => void;
}

interface DiseaseOption {
  value: string;
  label: string;
  categoryId: number;
  categoryNameBn: string;
}

export function AppointmentsPage({
  settings,
  categories,
  doctors,
  todayDayKey,
  onBooked,
}: AppointmentsPageProps) {
  const activeDoctors = useMemo(() => doctors.filter((d) => d.is_active), [doctors]);

  const diseaseOptions = useMemo(() => {
    const specific: DiseaseOption[] = [];
    const seen = new Set<string>();
    for (const cat of categories) {
      const items = cat.diseases
        .split(/[,،\n]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      for (const disease of items) {
        const key = `${cat.id}::${disease.toLowerCase()}`;
        if (!seen.has(key)) {
          seen.add(key);
          specific.push({
            value: `disease:${cat.id}:${disease}`,
            label: `${disease} (${cat.name_bn})`,
            categoryId: cat.id,
            categoryNameBn: cat.name_bn,
          });
        }
      }
    }
    return specific;
  }, [categories]);

  const [selectedDiseaseKey, setSelectedDiseaseKey] = useState('');
  const [selectedDoctorId, setSelectedDoctorId] = useState('');
  const [appointmentDate, setAppointmentDate] = useState(getTodayIso());
  const [patientName, setPatientName] = useState('');
  const [patientAge, setPatientAge] = useState('');
  const [patientPhone, setPatientPhone] = useState('');
  const [patientAddress, setPatientAddress] = useState('');
  const [referenceBy, setReferenceBy] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [confirmed, setConfirmed] = useState<Appointment | null>(null);

  const { matchingDoctors, selectedDiseaseLabel } = useMemo(() => {
    if (!selectedDiseaseKey) {
      return { matchingDoctors: [] as Doctor[], selectedDiseaseLabel: '' };
    }
    if (selectedDiseaseKey.startsWith('cat:')) {
      const catId = Number(selectedDiseaseKey.slice(4));
      const cat = categories.find((c) => c.id === catId);
      return {
        matchingDoctors: activeDoctors.filter((d) => d.category_id === catId),
        selectedDiseaseLabel: cat?.name_bn ?? '',
      };
    }
    if (selectedDiseaseKey.startsWith('disease:')) {
      const [, catIdStr, ...rest] = selectedDiseaseKey.split(':');
      const catId = Number(catIdStr);
      const diseaseName = rest.join(':');
      const lower = diseaseName.toLowerCase();
      const matched = activeDoctors.filter(
        (d) =>
          d.category_id === catId ||
          d.diseases_treated.toLowerCase().includes(lower)
      );
      return {
        matchingDoctors: matched,
        selectedDiseaseLabel: diseaseName,
      };
    }
    return { matchingDoctors: [] as Doctor[], selectedDiseaseLabel: '' };
  }, [activeDoctors, categories, selectedDiseaseKey]);

  const selectedDoctor = useMemo(
    () => matchingDoctors.find((d) => String(d.id) === selectedDoctorId) ?? null,
    [matchingDoctors, selectedDoctorId]
  );

  const handleDiseaseChange = (val: string) => {
    setSelectedDiseaseKey(val);
    setSelectedDoctorId('');
    setError('');
  };

  const selectedDayKey = getDayKeyFromDate(appointmentDate);
  const selectedDayMeta = getDayMeta(selectedDayKey);
  const sitsOnSelectedDay = selectedDoctor
    ? selectedDoctor.chamber_days.includes(selectedDayKey)
    : true;

  const todayDoctorsCount = activeDoctors.filter((d) =>
    d.chamber_days.includes(todayDayKey)
  ).length;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (!selectedDiseaseKey) {
      setError('প্রথমে রোগ / ডিজিজ অথবা বিভাগ সিলেক্ট করুন।');
      return;
    }
    if (!selectedDoctor) {
      setError('ডাক্তারের নাম সিলেক্ট করুন।');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.createAppointment({
        doctor_id: selectedDoctor.id,
        appointment_date: appointmentDate,
        patient_name: patientName,
        patient_age: patientAge,
        patient_address: patientAddress,
        patient_phone: patientPhone,
        reference_by: referenceBy,
        disease_selected: selectedDiseaseLabel,
      });
      setConfirmed(res.appointment);
      onBooked?.(res.appointment);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'অ্যাপয়েন্টমেন্ট সেভ করা যায়নি।');
    } finally {
      setSubmitting(false);
    }
  };

  const resetForm = () => {
    setConfirmed(null);
    setSelectedDiseaseKey('');
    setSelectedDoctorId('');
    setAppointmentDate(getTodayIso());
    setPatientName('');
    setPatientAge('');
    setPatientPhone('');
    setPatientAddress('');
    setReferenceBy('');
    setError('');
  };

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
      <div className="no-print pb-6 border-b border-[#DCE2EE] space-y-1.5">
        <p className="text-xs font-semibold text-[#0B7A41]">
          অনলাইন সিরিয়াল বুকিং · তাৎক্ষণিক কনফার্মেশন
        </p>
        <h1 className="text-2xl sm:text-3xl font-bold text-[#1B3589] font-display">
          ডাক্তারের অ্যাপয়েন্টমেন্ট নিন
        </h1>
        <p className="text-sm text-[#4A5875]">
          প্রথমে আপনার রোগ (ডিজিজ) বা বিভাগ নির্বাচন করুন, এরপর সংশ্লিষ্ট ডাক্তারের নাম ও তারিখ দিয়ে ফর্মটি পূরণ করুন।
        </p>
      </div>

      {confirmed ? (
        <div className="mt-7 max-w-3xl mx-auto">
          <BookingSlipView
            appointment={confirmed}
            settings={settings}
            onBookAnother={resetForm}
          />
        </div>
      ) : (
        <div className="no-print mt-7 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Booking Form */}
          <form
            onSubmit={handleSubmit}
            className="lg:col-span-7 bg-white border border-[#DCE2EE] rounded-xl p-6 sm:p-8 space-y-5"
          >
            {/* Step 1: Disease / Category */}
            <div>
              <label
                htmlFor="appt-disease"
                className="block text-sm font-semibold text-[#111B33] mb-1.5"
              >
                ১. ডিজিজ / রোগ অথবা বিভাগ সিলেক্ট করুন *
              </label>
              <select
                id="appt-disease"
                required
                value={selectedDiseaseKey}
                onChange={(e) => handleDiseaseChange(e.target.value)}
                className="w-full h-11 px-3 rounded-lg border border-[#C6CFE0] bg-white text-sm text-[#111B33] focus:border-[#1B3589]"
              >
                <option value="">-- রোগ বা বিভাগ নির্বাচন করুন --</option>
                <optgroup label="বিভাগসমূহ (Departments)">
                  {categories.map((cat) => (
                    <option key={`cat-${cat.id}`} value={`cat:${cat.id}`}>
                      {cat.name_bn} — {cat.name_en}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="নির্দিষ্ট রোগ (Diseases / Symptoms)">
                  {diseaseOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </optgroup>
              </select>
            </div>

            {/* Step 2: Matching Doctor Dropdown */}
            <div>
              <label
                htmlFor="appt-doctor"
                className="block text-sm font-semibold text-[#111B33] mb-1.5"
              >
                ২. ডাক্তারের নাম সিলেক্ট করুন *
              </label>
              <select
                id="appt-doctor"
                required
                disabled={!selectedDiseaseKey || matchingDoctors.length === 0}
                value={selectedDoctorId}
                onChange={(e) => setSelectedDoctorId(e.target.value)}
                className="w-full h-11 px-3 rounded-lg border border-[#C6CFE0] bg-white text-sm text-[#111B33] focus:border-[#1B3589] disabled:bg-[#F1F4FA] disabled:text-[#6B7894]"
              >
                {!selectedDiseaseKey ? (
                  <option value="">প্রথমে উপরের ঘর থেকে ডিজিজ সিলেক্ট করুন</option>
                ) : matchingDoctors.length === 0 ? (
                  <option value="">এই বিভাগে বর্তমানে কোনো ডাক্তার যুক্ত নেই</option>
                ) : (
                  <>
                    <option value="">
                      -- সংশ্লিষ্ট ডাক্তার নির্বাচন করুন ({matchingDoctors.length} জন) --
                    </option>
                    {matchingDoctors.map((doc) => (
                      <option key={doc.id} value={String(doc.id)}>
                        {doc.name_bn} — {getVisitingLabel(doc)} ({formatDoctorFeeInline(doc.fee, doc.followup_fee)})
                      </option>
                    ))}
                  </>
                )}
              </select>

              {selectedDoctor && (
                <div className="mt-3 p-3.5 rounded-lg bg-[#EEF2FA]/60 border border-[#D4DDF0] flex items-start gap-3 text-xs sm:text-sm">
                  <DoctorAvatar
                    nameEn={selectedDoctor.name_en}
                    nameBn={selectedDoctor.name_bn}
                    photoUrl={selectedDoctor.photo_url}
                    doctorId={selectedDoctor.id}
                    size="sm"
                  />
                  <div className="space-y-0.5 text-[#314061]">
                    <p className="font-semibold text-[#1B3589]">{selectedDoctor.name_bn}</p>
                    <p className="text-xs text-[#0B7A41]">{selectedDoctor.degrees}</p>
                    <p className="text-xs">
                      সময়: <strong className="text-[#111B33]">{getVisitingLabel(selectedDoctor)}</strong>
                      {' · '}
                      দিন: {formatDaysShortBn(selectedDoctor.chamber_days)}
                      {selectedDoctor.room_no ? ` · ${selectedDoctor.room_no}` : ''}
                    </p>
                    <p className="text-xs font-mono tabular-nums text-[#111B33]">
                      ভিজিট: <strong>নতুন ৳{selectedDoctor.fee}</strong>
                      {hasFollowupFee(selectedDoctor.followup_fee) && (
                        <span className="text-[#4A5875]">
                          {' '}· পুরাতন <strong className="text-[#111B33]">৳{selectedDoctor.followup_fee}</strong>
                        </span>
                      )}
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* Step 3: Date & Patient Details */}
            <div className="pt-3 border-t border-[#E6ECF5] grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="appt-date"
                  className="block text-sm font-semibold text-[#111B33] mb-1.5"
                >
                  ৩. তারিখ (Date) *
                </label>
                <input
                  id="appt-date"
                  type="date"
                  required
                  value={appointmentDate}
                  onChange={(e) => setAppointmentDate(e.target.value)}
                  className="w-full h-11 px-3 rounded-lg border border-[#C6CFE0] bg-white text-sm text-[#111B33] font-mono tabular-nums focus:border-[#1B3589]"
                />
                {selectedDoctor && !sitsOnSelectedDay && (
                  <p className="text-xs text-[#8F6B16] mt-1">
                    নোট: এই ডাক্তার সাধারণত {selectedDayMeta.bn} বসেন না (চেম্বার:{' '}
                    {formatDaysShortBn(selectedDoctor.chamber_days)})।
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="appt-phone"
                  className="block text-sm font-semibold text-[#111B33] mb-1.5"
                >
                  ৪. মোবাইল নাম্বার (Phone) *
                </label>
                <input
                  id="appt-phone"
                  type="tel"
                  required
                  maxLength={30}
                  placeholder="01XXXXXXXXX"
                  value={patientPhone}
                  onChange={(e) => setPatientPhone(e.target.value)}
                  className="w-full h-11 px-3 rounded-lg border border-[#C6CFE0] bg-white text-sm text-[#111B33] font-mono tabular-nums focus:border-[#1B3589]"
                />
              </div>

              <div>
                <label
                  htmlFor="appt-name"
                  className="block text-sm font-semibold text-[#111B33] mb-1.5"
                >
                  ৫. রোগীর নাম (Name) *
                </label>
                <input
                  id="appt-name"
                  type="text"
                  required
                  maxLength={120}
                  placeholder="রোগীর পূর্ণ নাম"
                  value={patientName}
                  onChange={(e) => setPatientName(e.target.value)}
                  className="w-full h-11 px-3 rounded-lg border border-[#C6CFE0] bg-white text-sm text-[#111B33] focus:border-[#1B3589]"
                />
              </div>

              <div>
                <label
                  htmlFor="appt-age"
                  className="block text-sm font-semibold text-[#111B33] mb-1.5"
                >
                  ৬. বয়স (Age) *
                </label>
                <input
                  id="appt-age"
                  type="text"
                  required
                  maxLength={20}
                  placeholder="যেমন: ৩২"
                  value={patientAge}
                  onChange={(e) => setPatientAge(e.target.value)}
                  className="w-full h-11 px-3 rounded-lg border border-[#C6CFE0] bg-white text-sm text-[#111B33] tabular-nums focus:border-[#1B3589]"
                />
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="appt-address"
                  className="block text-sm font-semibold text-[#111B33] mb-1.5"
                >
                  ৭. ঠিকানা (Address) *
                </label>
                <input
                  id="appt-address"
                  type="text"
                  required
                  maxLength={250}
                  placeholder="গ্রাম/মহল্লা, উপজেলা, জেলা"
                  value={patientAddress}
                  onChange={(e) => setPatientAddress(e.target.value)}
                  className="w-full h-11 px-3 rounded-lg border border-[#C6CFE0] bg-white text-sm text-[#111B33] focus:border-[#1B3589]"
                />
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="appt-ref"
                  className="block text-sm font-semibold text-[#111B33] mb-1.5"
                >
                  ৮. রেফারেন্স (Ref. — ঐচ্ছিক)
                </label>
                <input
                  id="appt-ref"
                  type="text"
                  maxLength={120}
                  placeholder="রেফারেন্সকারীর নাম (যদি থাকে)"
                  value={referenceBy}
                  onChange={(e) => setReferenceBy(e.target.value)}
                  className="w-full h-11 px-3 rounded-lg border border-[#C6CFE0] bg-white text-sm text-[#111B33] focus:border-[#1B3589]"
                />
              </div>
            </div>

            {error && (
              <p className="text-sm font-medium text-[#C81E25] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3.5 py-2.5">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full h-12 rounded-lg bg-[#0B7A41] text-white text-sm font-semibold hover:bg-[#085E32] transition-colors disabled:opacity-60 cursor-pointer"
            >
              {submitting ? 'সাবমিট হচ্ছে...' : 'অ্যাপয়েন্টমেন্ট সাবমিট করুন'}
            </button>
          </form>

          {/* Right: Clinic Instructions & Support */}
          <aside className="lg:col-span-5 space-y-6">
            <div className="bg-white border border-[#DCE2EE] rounded-xl p-6 space-y-4">
              <h2 className="text-base font-bold text-[#1B3589] font-display pb-3 border-b border-[#DCE2EE]">
                সিরিয়াল বুকিং নির্দেশিকা
              </h2>
              <ol className="space-y-3 text-sm text-[#314061] list-decimal list-inside leading-relaxed">
                <li>ডিজিজ অথবা বিভাগ সিলেক্ট করলেই কেবল সেই বিভাগের বিশেষজ্ঞ ডাক্তারদের নাম আসবে।</li>
                <li>সাবমিট করার সাথে সাথে আপনার সিরিয়াল নাম্বার এবং ডাক্তারের বসার সময় স্ক্রিনে দেখা যাবে।</li>
                <li>তথ্যটি স্বয়ংক্রিয়ভাবে হসপিটালের ডাটাবেজে সংরক্ষিত হবে।</li>
                <li>আপনি চাইলে কনফার্মেশন স্লিপটি প্রিন্ট বা PDF ডাউনলোড করে রাখতে পারবেন।</li>
              </ol>

              <dl className="pt-4 border-t border-[#E6ECF5] space-y-2.5 text-sm">
                <div className="flex items-center justify-between">
                  <dt className="text-[#4A5875]">আজকে চেম্বার ডাক্তার</dt>
                  <dd className="font-mono font-semibold tabular-nums text-[#0B7A41]">
                    {todayDoctorsCount} জন
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-[#4A5875]">সরাসরি সিরিয়াল</dt>
                  <dd className="font-mono font-semibold tabular-nums text-[#C81E25]">
                    {settings.serial_phone}
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-[#4A5875]">ম্যানেজার</dt>
                  <dd className="font-mono font-medium tabular-nums text-[#111B33]">
                    {settings.manager_phone}
                  </dd>
                </div>
                <div className="pt-2 text-xs text-[#4A5875]">
                  {settings.address} · {settings.opening_hours}
                </div>
              </dl>
            </div>
          </aside>
        </div>
      )}
    </section>
  );
}

// ============================================================================
// CATEGORIES PAGE (Departments + Every Doctor's Weekly Days & Hours)
// ============================================================================
interface CategoriesPageProps {
  categories: Category[];
  doctors: Doctor[];
  todayDayKey: DayKey;
  onSelectDoctor: (doc: Doctor) => void;
}

export function CategoriesPage({
  categories,
  doctors,
  todayDayKey,
  onSelectDoctor,
}: CategoriesPageProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const activeDoctors = useMemo(() => doctors.filter((d) => d.is_active), [doctors]);

  const filteredCategories = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return categories;
    return categories.filter((cat) => {
      const catMatch = [cat.name_bn, cat.name_en, cat.diseases, cat.description]
        .join(' ')
        .toLowerCase()
        .includes(q);
      if (catMatch) return true;
      return activeDoctors.some(
        (d) => d.category_id === cat.id && doctorMatchesQuery(d, cat, q)
      );
    });
  }, [activeDoctors, categories, searchQuery]);

  return (
    <section className="no-print max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 pb-6 border-b border-[#DCE2EE]">
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-[#0B7A41] tabular-nums">
            মোট {categories.length} টি বিভাগ · সাপ্তাহিক চেম্বার সময়সূচী
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#1B3589] font-display">
            সকল বিভাগ ও ডাক্তারদের সময়সূচী
          </h1>
          <p className="text-sm text-[#4A5875]">
            প্রতিটি বিভাগে কোন কোন ডাক্তার কোন কোন বার এবং কোন সময় থেকে কোন সময় পর্যন্ত চেম্বার করেন তার পূর্ণাঙ্গ তালিকা।
          </p>
        </div>

        <div className="w-full lg:w-[380px] shrink-0">
          <div className="relative">
            <Search className="w-4 h-4 text-[#1B3589] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="বিভাগ, রোগ বা ডাক্তারের নাম খুঁজুন..."
              className="w-full h-11 pl-10 pr-9 rounded-lg border border-[#C6CFE0] bg-white text-sm text-[#111B33] placeholder:text-[#6B7894] shadow-2xs focus:border-[#1B3589]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="সার্চ মুছুন"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 flex items-center justify-center text-[#4A5875] hover:text-[#111B33] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Category Schedule Sections */}
      <div className="mt-7 space-y-7">
        {filteredCategories.length === 0 ? (
          <div className="bg-white border border-[#DCE2EE] rounded-xl p-12 text-center space-y-3">
            <p className="text-base font-semibold text-[#111B33] font-display">
              কোনো বিভাগ খুঁজে পাওয়া যায়নি
            </p>
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="px-4 py-2 rounded-md bg-[#1B3589] text-white text-sm font-medium cursor-pointer"
            >
              সব বিভাগ দেখুন
            </button>
          </div>
        ) : (
          filteredCategories.map((cat, idx) => {
            const deptDoctors = activeDoctors.filter((d) => d.category_id === cat.id);
            return (
              <div
                key={cat.id}
                className="bg-white border border-[#DCE2EE] rounded-xl overflow-hidden"
              >
                <div className="px-5 sm:px-6 py-4 bg-[#F3F6FC] border-b border-[#DCE2EE] flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
                  <div>
                    <h2 className="text-lg sm:text-xl font-bold text-[#1B3589] font-display">
                      {String(idx + 1).padStart(2, '0')}. {cat.name_bn}
                    </h2>
                    <p className="text-xs text-[#4A5875] mt-0.5">
                      {cat.name_en}
                      {cat.diseases ? ` · ${cat.diseases}` : ''}
                    </p>
                  </div>
                  <span className="text-xs font-mono tabular-nums text-[#0B7A41] font-semibold shrink-0">
                    {deptDoctors.length} জন ডাক্তার
                  </span>
                </div>

                {cat.description && (
                  <p className="px-5 sm:px-6 py-3 text-sm text-[#4A5875] border-b border-[#EDF1F8]">
                    {cat.description}
                  </p>
                )}

                {deptDoctors.length === 0 ? (
                  <p className="px-5 sm:px-6 py-6 text-sm text-[#5B6882]">
                    এই বিভাগে এখনো কোনো ডাক্তার যুক্ত করা হয়নি।
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="border-b border-[#E4E9F3] text-xs font-semibold text-[#4A5875]">
                          <th className="py-3 px-5 sm:px-6">ডাক্তার ও যোগ্যতা</th>
                          <th className="py-3 px-4">চেম্বারের বার</th>
                          <th className="py-3 px-4">চেম্বারের সময়</th>
                          <th className="py-3 px-4">রুম ও ফি</th>
                          <th className="py-3 px-5 sm:px-6 text-right">সিরিয়াল</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EDF1F8]">
                        {deptDoctors.map((doc) => {
                          const sitsToday = doc.chamber_days.includes(todayDayKey);
                          return (
                            <tr
                              key={doc.id}
                              className="hover:bg-[#F8FAFD] transition-colors"
                            >
                              <td className="py-3.5 px-5 sm:px-6">
                                <div className="flex items-center gap-3">
                                  <DoctorAvatar
                                    nameEn={doc.name_en}
                                    nameBn={doc.name_bn}
                                    photoUrl={doc.photo_url}
                                    doctorId={doc.id}
                                    size="sm"
                                  />
                                  <div>
                                    <button
                                      type="button"
                                      onClick={() => onSelectDoctor(doc)}
                                      className="font-bold text-[#111B33] hover:text-[#1B3589] text-left font-display cursor-pointer"
                                    >
                                      {doc.name_bn}
                                    </button>
                                    <p className="text-xs text-[#0B7A41]">{doc.degrees}</p>
                                  </div>
                                </div>
                              </td>
                              <td className="py-3.5 px-4 text-xs sm:text-[13px]">
                                <p className="text-[#111B33]">
                                  {formatDaysShortBn(doc.chamber_days)}
                                </p>
                                {sitsToday && (
                                  <p className="text-[11px] font-semibold text-[#0B7A41] mt-0.5">
                                    আজ রোগী দেখছেন
                                  </p>
                                )}
                              </td>
                              <td className="py-3.5 px-4 text-xs sm:text-[13px] font-medium text-[#111B33] whitespace-nowrap">
                                {getVisitingLabel(doc)}
                              </td>
                              <td className="py-3.5 px-4 text-xs text-[#4A5875] whitespace-nowrap tabular-nums">
                                <p className="text-[#111B33]">{doc.room_no || 'রিসেপশন'}</p>
                                <p className="font-mono font-medium text-[#111B33] mt-0.5">
                                  নতুন: ৳{doc.fee}
                                </p>
                                {hasFollowupFee(doc.followup_fee) && (
                                  <p className="font-mono text-[#4A5875]">
                                    পুরাতন: ৳{doc.followup_fee}
                                  </p>
                                )}
                              </td>
                              <td className="py-3.5 px-5 sm:px-6 text-right whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => onSelectDoctor(doc)}
                                  className="px-3.5 py-2 rounded-md border border-[#1B3589] text-[#1B3589] text-xs font-semibold hover:bg-[#1B3589] hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
                                >
                                  সিরিয়াল নিন
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
