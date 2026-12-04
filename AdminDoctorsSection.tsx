import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Camera, Pencil, Plus, Trash2, X } from 'lucide-react';
import {
  DAYS_OF_WEEK,
  formatChamberTimeBn,
  hasFollowupFee,
  type Category,
  type DayKey,
  type Doctor,
} from '../types';
import { api } from '../utils/api';
import { compressImageUnder100KB, formatFileSizeKB } from '../utils/imageCompress';
import { DoctorAvatar } from './DoctorAvatar';

interface AdminDoctorsSectionProps {
  token: string;
  doctors: Doctor[];
  categories: Category[];
  defaultSerialPhone: string;
  onRefresh: () => Promise<void>;
  onToast: (type: 'ok' | 'err', msg: string) => void;
}

interface DoctorFormState {
  name_bn: string;
  name_en: string;
  category_id: number;
  degrees: string;
  designation: string;
  institution: string;
  experience_years: string;
  chamber_days: DayKey[];
  visit_start: string;
  visit_end: string;
  visit_time_label: string;
  room_no: string;
  fee: string;
  followup_fee: string;
  phone: string;
  diseases_treated: string;
  bio: string;
  photo_url: string;
  is_active: boolean;
}

function emptyForm(defaultCatId: number, defaultPhone: string): DoctorFormState {
  return {
    name_bn: '',
    name_en: '',
    category_id: defaultCatId,
    degrees: '',
    designation: '',
    institution: '',
    experience_years: '5',
    chamber_days: ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu'],
    visit_start: '16:00',
    visit_end: '20:00',
    visit_time_label: formatChamberTimeBn('16:00', '20:00'),
    room_no: '',
    fee: '500',
    followup_fee: '',
    phone: defaultPhone,
    diseases_treated: '',
    bio: '',
    photo_url: '',
    is_active: true,
  };
}

export function AdminDoctorsSection({
  token,
  doctors,
  categories,
  defaultSerialPhone,
  onRefresh,
  onToast,
}: AdminDoctorsSectionProps) {
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<string>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState<DoctorFormState>(() =>
    emptyForm(categories[0]?.id ?? 0, defaultSerialPhone)
  );
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [compressionNote, setCompressionNote] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [formError, setFormError] = useState('');
  const fileRef = useRef<HTMLInputElement | null>(null);

  const filtered = doctors.filter((d) => {
    if (catFilter !== 'all' && String(d.category_id) !== catFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return [d.name_bn, d.name_en, d.degrees, d.category_name_bn, d.room_no]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
      .includes(q);
  });

  const openAdd = () => {
    setEditingId(null);
    setForm(emptyForm(categories[0]?.id ?? 0, defaultSerialPhone));
    setCompressionNote('');
    setFormError('');
    setModalOpen(true);
  };

  const openEdit = (doc: Doctor) => {
    setEditingId(doc.id);
    setForm({
      name_bn: doc.name_bn,
      name_en: doc.name_en,
      category_id: doc.category_id,
      degrees: doc.degrees,
      designation: doc.designation,
      institution: doc.institution,
      experience_years: String(doc.experience_years || 0),
      chamber_days: [...doc.chamber_days],
      visit_start: doc.visit_start || '16:00',
      visit_end: doc.visit_end || '20:00',
      visit_time_label:
        doc.visit_time_label || formatChamberTimeBn(doc.visit_start, doc.visit_end),
      room_no: doc.room_no,
      fee: String(doc.fee ?? 500),
      followup_fee: hasFollowupFee(doc.followup_fee) ? String(doc.followup_fee) : '',
      phone: doc.phone || defaultSerialPhone,
      diseases_treated: doc.diseases_treated,
      bio: doc.bio,
      photo_url: doc.photo_url,
      is_active: doc.is_active,
    });
    setCompressionNote('');
    setFormError('');
    setModalOpen(true);
  };

  const toggleDay = (day: DayKey) => {
    setForm((prev) => {
      const exists = prev.chamber_days.includes(day);
      return {
        ...prev,
        chamber_days: exists
          ? prev.chamber_days.filter((d) => d !== day)
          : [...prev.chamber_days, day],
      };
    });
  };

  const handlePhotoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setFormError('');
    try {
      const compressed = await compressImageUnder100KB(file, {
        maxWidth: 720,
        maxHeight: 720,
      });
      const res = await api.uploadImage(token, compressed.dataUrl);
      setForm((prev) => ({ ...prev, photo_url: res.url }));
      setCompressionNote(
        `কম্প্রেসড: ${formatFileSizeKB(compressed.originalBytes)} → ${formatFileSizeKB(res.bytes)} (≤100KB)`
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'ছবি আপলোড ব্যর্থ হয়েছে।');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!form.category_id) {
      setFormError('অনুগ্রহ করে প্রথমে একটি বিভাগ তৈরি বা নির্বাচন করুন।');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name_bn: form.name_bn.trim(),
        name_en: form.name_en.trim() || form.name_bn.trim(),
        category_id: Number(form.category_id),
        degrees: form.degrees.trim(),
        designation: form.designation.trim(),
        institution: form.institution.trim(),
        experience_years: Number(form.experience_years) || 0,
        chamber_days: form.chamber_days,
        visit_start: form.visit_start,
        visit_end: form.visit_end,
        visit_time_label:
          form.visit_time_label.trim() ||
          formatChamberTimeBn(form.visit_start, form.visit_end),
        room_no: form.room_no.trim(),
        fee: Math.max(0, Math.round(Number(form.fee) || 0)),
        followup_fee:
          form.followup_fee.trim() !== '' && Number(form.followup_fee) > 0
            ? Math.round(Number(form.followup_fee))
            : null,
        phone: form.phone.trim(),
        diseases_treated: form.diseases_treated.trim(),
        bio: form.bio.trim(),
        photo_url: form.photo_url.trim(),
        is_active: form.is_active,
      };
      if (editingId) {
        await api.updateDoctor(token, editingId, payload);
        onToast('ok', 'ডাক্তারের তথ্য আপডেট করা হয়েছে।');
      } else {
        await api.createDoctor(token, payload);
        onToast('ok', 'নতুন ডাক্তার সফলভাবে যুক্ত করা হয়েছে।');
      }
      setModalOpen(false);
      await onRefresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'সংরক্ষণ ব্যর্থ হয়েছে।');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await api.deleteDoctor(token, id);
      setConfirmDeleteId(null);
      onToast('ok', 'ডাক্তার রিসাইকেল বিনে সরানো হয়েছে।');
      await onRefresh();
    } catch (err) {
      onToast('err', err instanceof Error ? err.message : 'মুছতে সমস্যা হয়েছে।');
    }
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ডাক্তারের নাম বা ডিগ্রি খুঁজুন..."
            className="h-10 px-3 rounded-md border border-[#C6CFE0] bg-white text-sm text-[#111B33] w-full sm:w-64 focus:border-[#1B3589]"
          />
          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            className="h-10 px-3 rounded-md border border-[#C6CFE0] bg-white text-sm text-[#111B33] focus:border-[#1B3589]"
          >
            <option value="all">সকল বিভাগ ({doctors.length})</option>
            {categories.map((c) => (
              <option key={c.id} value={String(c.id)}>
                {c.name_bn}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={openAdd}
          className="inline-flex items-center justify-center gap-2 h-10 px-4 rounded-md bg-[#1B3589] text-white text-sm font-semibold hover:bg-[#122461] transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          নতুন ডাক্তার যুক্ত করুন
        </button>
      </div>

      {/* Doctors Table */}
      <div className="bg-white border border-[#DCE2EE] rounded-lg overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-sm font-medium text-[#111B33]">কোনো ডাক্তার পাওয়া যায়নি।</p>
            <button
              type="button"
              onClick={openAdd}
              className="px-4 py-2 rounded-md bg-[#1B3589] text-white text-xs font-semibold cursor-pointer"
            >
              প্রথম ডাক্তার যুক্ত করুন
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-[#F3F6FC] border-b border-[#DCE2EE] text-xs font-semibold text-[#4A5875]">
                  <th className="py-3 px-4">ডাক্তার</th>
                  <th className="py-3 px-4">বিভাগ</th>
                  <th className="py-3 px-4">চেম্বারের দিন ও সময়</th>
                  <th className="py-3 px-4 text-right">ভিজিট ফি</th>
                  <th className="py-3 px-4">অবস্থা</th>
                  <th className="py-3 px-4 text-right">অ্যাকশন</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EDF1F8]">
                {filtered.map((doc) => {
                  const daysStr =
                    doc.chamber_days.length === 7
                      ? 'প্রতিদিন'
                      : DAYS_OF_WEEK.filter((d) => doc.chamber_days.includes(d.key))
                          .map((d) => d.shortBn)
                          .join(', ');
                  return (
                    <tr key={doc.id} className="hover:bg-[#F8FAFD]">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          <DoctorAvatar
                            nameEn={doc.name_en}
                            nameBn={doc.name_bn}
                            photoUrl={doc.photo_url}
                            doctorId={doc.id}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <p className="font-semibold text-[#111B33] truncate">{doc.name_bn}</p>
                            <p className="text-xs text-[#4A5875] truncate max-w-[240px]">
                              {doc.degrees}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-[#111B33] whitespace-nowrap">
                        {doc.category_name_bn}
                        {doc.room_no && (
                          <p className="text-[#4A5875] mt-0.5">{doc.room_no}</p>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs">
                        <p className="font-medium text-[#111B33]">
                          {doc.visit_time_label || `${doc.visit_start} - ${doc.visit_end}`}
                        </p>
                        <p className="text-[#4A5875] mt-0.5">{daysStr || '—'}</p>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs whitespace-nowrap">
                        <p className="font-semibold text-[#111B33]">নতুন: ৳{doc.fee}</p>
                        {hasFollowupFee(doc.followup_fee) && (
                          <p className="text-[#4A5875] mt-0.5">পুরাতন: ৳{doc.followup_fee}</p>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs whitespace-nowrap">
                        <span
                          className={
                            doc.is_active
                              ? 'text-[#1B3589] font-semibold'
                              : 'text-[#6B7C70] font-medium'
                          }
                        >
                          {doc.is_active ? 'সক্রিয়' : 'নিষ্ক্রিয়'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {confirmDeleteId === doc.id ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleDelete(doc.id)}
                              className="px-2.5 py-1 rounded text-xs font-semibold bg-[#C81E25] text-white cursor-pointer"
                            >
                              নিশ্চিত মুছুন
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1 rounded text-xs text-[#4A5875] border border-[#DCE2EE] cursor-pointer"
                            >
                              বাতিল
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEdit(doc)}
                              title="এডিট করুন"
                              className="p-2 rounded-md text-[#314061] hover:text-[#1B3589] hover:bg-[#EEF2FA] cursor-pointer"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(doc.id)}
                              title="রিসাইকেল বিনে পাঠান"
                              className="p-2 rounded-md text-[#314061] hover:text-[#C81E25] hover:bg-[#FEF2F2] cursor-pointer"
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
        )}
      </div>

      {/* Add / Edit Doctor Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-6 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
        >
          <div className="w-full max-w-3xl bg-white rounded-xl border border-[#DCE2EE] shadow-xl max-h-[92vh] overflow-y-auto">
            <div className="sticky top-0 z-10 flex items-center justify-between px-6 py-4 bg-white border-b border-[#DCE2EE]">
              <h3 className="text-lg font-bold text-[#111B33] font-display">
                {editingId ? 'ডাক্তারের তথ্য এডিট করুন' : 'নতুন ডাক্তার যুক্ত করুন'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="w-9 h-9 rounded-md flex items-center justify-center text-[#4A5875] hover:bg-[#EEF2FA] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-5">
              {/* Photo Upload Row (auto <= 100KB) */}
              <div className="flex flex-col sm:flex-row sm:items-center gap-4 pb-5 border-b border-[#E6ECF5]">
                <DoctorAvatar
                  nameEn={form.name_en || 'DR'}
                  nameBn={form.name_bn || 'ডা.'}
                  photoUrl={form.photo_url}
                  doctorId={editingId ?? 0}
                  size="profile"
                />
                <div className="space-y-2">
                  <p className="text-sm font-semibold text-[#111B33]">
                    ডাক্তারের ছবি (স্বয়ংক্রিয়ভাবে ≤ 100KB)
                  </p>
                  <p className="text-xs text-[#4A5875]">
                    যেকোনো সাইজের JPG, PNG বা WebP ছবি আপলোড করলে তা স্বয়ংক্রিয়ভাবে 100KB এর ভিতরে রিসাইজ ও কম্প্রেস হয়ে সংরক্ষিত হবে।
                  </p>
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handlePhotoUpload}
                    className="hidden"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={uploading}
                      onClick={() => fileRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-[#1B3589] text-[#1B3589] text-xs font-semibold hover:bg-[#EEF2FA] cursor-pointer disabled:opacity-60"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      {uploading ? 'কম্প্রেস ও আপলোড হচ্ছে...' : 'ছবি নির্বাচন করুন'}
                    </button>
                    {form.photo_url && (
                      <button
                        type="button"
                        onClick={() => {
                          setForm((p) => ({ ...p, photo_url: '' }));
                          setCompressionNote('');
                        }}
                        className="px-3 py-2 rounded-md text-xs text-[#C81E25] hover:bg-[#FEF2F2] cursor-pointer"
                      >
                        ছবি সরান
                      </button>
                    )}
                  </div>
                  {compressionNote && (
                    <p className="text-xs font-mono text-[#1B3589]">{compressionNote}</p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#111B33] mb-1">
                    নাম (বাংলায়) *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.name_bn}
                    onChange={(e) => setForm((p) => ({ ...p, name_bn: e.target.value }))}
                    placeholder="ডা. মোঃ ..."
                    className="w-full h-10 px-3 rounded-md border border-[#C6CFE0] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#111B33] mb-1">
                    Name (English)
                  </label>
                  <input
                    type="text"
                    value={form.name_en}
                    onChange={(e) => setForm((p) => ({ ...p, name_en: e.target.value }))}
                    placeholder="Dr. Md. ..."
                    className="w-full h-10 px-3 rounded-md border border-[#C6CFE0] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#111B33] mb-1">
                    বিভাগ / Category *
                  </label>
                  <select
                    required
                    value={form.category_id}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, category_id: Number(e.target.value) }))
                    }
                    className="w-full h-10 px-3 rounded-md border border-[#C6CFE0] text-sm bg-white"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name_bn} ({c.name_en})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#111B33] mb-1">
                    ডিগ্রি ও যোগ্যতা *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.degrees}
                    onChange={(e) => setForm((p) => ({ ...p, degrees: e.target.value }))}
                    placeholder="MBBS, BCS (Health), FCPS"
                    className="w-full h-10 px-3 rounded-md border border-[#C6CFE0] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#111B33] mb-1">
                    পদবী (Designation)
                  </label>
                  <input
                    type="text"
                    value={form.designation}
                    onChange={(e) => setForm((p) => ({ ...p, designation: e.target.value }))}
                    placeholder="কনসালটেন্ট / সহকারী অধ্যাপক"
                    className="w-full h-10 px-3 rounded-md border border-[#C6CFE0] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#111B33] mb-1">
                    কর্মস্থল (Institution)
                  </label>
                  <input
                    type="text"
                    value={form.institution}
                    onChange={(e) => setForm((p) => ({ ...p, institution: e.target.value }))}
                    placeholder="শজিমেক হাসপাতাল, বগুড়া"
                    className="w-full h-10 px-3 rounded-md border border-[#C6CFE0] text-sm"
                  />
                </div>
              </div>

              {/* Chamber Days Checkboxes */}
              <div>
                <label className="block text-xs font-semibold text-[#111B33] mb-2">
                  সাপ্তাহিক চেম্বারের বার নির্বাচন করুন *
                </label>
                <div className="flex flex-wrap gap-2">
                  {DAYS_OF_WEEK.map((d) => {
                    const checked = form.chamber_days.includes(d.key);
                    return (
                      <button
                        key={d.key}
                        type="button"
                        onClick={() => toggleDay(d.key)}
                        className={`px-3 py-1.5 rounded-md text-xs font-semibold border transition-colors cursor-pointer ${
                          checked
                            ? 'bg-[#1B3589] text-white border-[#1B3589]'
                            : 'bg-white text-[#314061] border-[#C6CFE0] hover:border-[#1B3589]'
                        }`}
                      >
                        {d.bn}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Time & Room & Fee */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#111B33] mb-1">
                    শুরুর সময়
                  </label>
                  <input
                    type="time"
                    value={form.visit_start}
                    onChange={(e) => {
                      const start = e.target.value;
                      setForm((p) => ({
                        ...p,
                        visit_start: start,
                        visit_time_label: formatChamberTimeBn(start, p.visit_end),
                      }));
                    }}
                    className="w-full h-10 px-3 rounded-md border border-[#C6CFE0] text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#111B33] mb-1">
                    শেষের সময়
                  </label>
                  <input
                    type="time"
                    value={form.visit_end}
                    onChange={(e) => {
                      const end = e.target.value;
                      setForm((p) => ({
                        ...p,
                        visit_end: end,
                        visit_time_label: formatChamberTimeBn(p.visit_start, end),
                      }));
                    }}
                    className="w-full h-10 px-3 rounded-md border border-[#C6CFE0] text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#111B33] mb-1">
                    প্রদর্শিত সময় (বাংলা/টেক্সট)
                  </label>
                  <input
                    type="text"
                    value={form.visit_time_label}
                    onChange={(e) => setForm((p) => ({ ...p, visit_time_label: e.target.value }))}
                    placeholder="বিকাল ৪:০০ – রাত ৮:০০"
                    className="w-full h-10 px-3 rounded-md border border-[#C6CFE0] text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-[#111B33] mb-1">
                    চেম্বার রুম নং
                  </label>
                  <input
                    type="text"
                    value={form.room_no}
                    onChange={(e) => setForm((p) => ({ ...p, room_no: e.target.value }))}
                    placeholder="রুম ১০১ (নিচতলা)"
                    className="w-full h-10 px-3 rounded-md border border-[#C6CFE0] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#111B33] mb-1">
                    নতুন রোগী ফি (টাকা) *
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={50000}
                    required
                    value={form.fee}
                    onChange={(e) => setForm((p) => ({ ...p, fee: e.target.value }))}
                    placeholder="500"
                    className="w-full h-10 px-3 rounded-md border border-[#C6CFE0] text-sm font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#111B33] mb-1">
                    পুরাতন রোগী ফি (ঐচ্ছিক)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={50000}
                    value={form.followup_fee}
                    onChange={(e) => setForm((p) => ({ ...p, followup_fee: e.target.value }))}
                    placeholder="না থাকলে খালি রাখুন"
                    className="w-full h-10 px-3 rounded-md border border-[#C6CFE0] text-sm font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#111B33] mb-1">
                    অভিজ্ঞতা (বছর)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={80}
                    value={form.experience_years}
                    onChange={(e) => setForm((p) => ({ ...p, experience_years: e.target.value }))}
                    className="w-full h-10 px-3 rounded-md border border-[#C6CFE0] text-sm font-mono tabular-nums"
                  />
                </div>
              </div>
              <p className="text-[11px] text-[#5B6882] -mt-2">
                পুরাতন রোগীর ভিজিট ফি খালি রাখলে চার্ট ও ডাক্তার তালিকায় শুধুমাত্র নতুন রোগীর ফি দেখানো হবে।
              </p>

              <div>
                <label className="block text-xs font-semibold text-[#111B33] mb-1">
                  যেসব রোগের চিকিৎসা করেন (কমা দিয়ে আলাদা করুন)
                </label>
                <input
                  type="text"
                  value={form.diseases_treated}
                  onChange={(e) => setForm((p) => ({ ...p, diseases_treated: e.target.value }))}
                  placeholder="জ্বর, উচ্চ রক্তচাপ, গ্যাস্ট্রিক, বুকে ব্যথা"
                  className="w-full h-10 px-3 rounded-md border border-[#C6CFE0] text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#111B33] mb-1">
                  সংক্ষিপ্ত পরিচিতি (Bio)
                </label>
                <textarea
                  rows={3}
                  value={form.bio}
                  onChange={(e) => setForm((p) => ({ ...p, bio: e.target.value }))}
                  placeholder="ডাক্তারের বিশেষজ্ঞতা ও অভিজ্ঞতা সম্পর্কে লিখুন..."
                  className="w-full p-3 rounded-md border border-[#C6CFE0] text-sm"
                />
              </div>

              <div className="flex items-center justify-between pt-1">
                <label className="inline-flex items-center gap-2 text-sm text-[#111B33] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.is_active}
                    onChange={(e) => setForm((p) => ({ ...p, is_active: e.target.checked }))}
                    className="w-4 h-4 accent-[#1B3589]"
                  />
                  <span>সাইটে সক্রিয় (রোগী দেখতে পারবেন)</span>
                </label>
                <div className="text-xs text-[#4A5875]">
                  সিরিয়াল হটলাইন:
                  <input
                    type="text"
                    value={form.phone}
                    onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                    className="ml-2 h-8 w-36 px-2 rounded border border-[#C6CFE0] font-mono text-xs text-[#111B33]"
                  />
                </div>
              </div>

              {formError && (
                <p className="text-xs font-medium text-[#C81E25] bg-[#FEF2F2] border border-[#FECACA] rounded-md px-3 py-2">
                  {formError}
                </p>
              )}

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#E6ECF5]">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-md border border-[#DCE2EE] text-sm font-medium text-[#314061] hover:bg-[#F3F6FC] cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={saving || uploading}
                  className="px-5 py-2 rounded-md bg-[#1B3589] text-white text-sm font-semibold hover:bg-[#122461] disabled:opacity-60 cursor-pointer"
                >
                  {saving ? 'সংরক্ষণ হচ্ছে...' : editingId ? 'আপডেট করুন' : 'ডাক্তার যুক্ত করুন'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
