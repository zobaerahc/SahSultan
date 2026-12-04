import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Download, FolderArchive, KeyRound, RotateCcw, Save, Upload } from 'lucide-react';
import { isSafeMediaUrl, type SiteSettings } from '../types';
import { api } from '../utils/api';
import { compressImageUnder100KB, formatFileSizeKB } from '../utils/imageCompress';
import { DEFAULT_LOGO_URL, DEFAULT_PAD_URL } from './ClinicPadHeader';

interface AdminSettingsSectionProps {
  token: string;
  settings: SiteSettings;
  adminUsername: string;
  isDefaultPassword: boolean;
  onSettingsUpdated: (settings: SiteSettings) => void;
  onPasswordChanged: (newUsername: string) => void;
  onToast: (type: 'ok' | 'err', msg: string) => void;
}

type SettingsTab = 'header' | 'about' | 'footer' | 'security' | 'export';

export function AdminSettingsSection({
  token,
  settings,
  adminUsername,
  isDefaultPassword,
  onSettingsUpdated,
  onPasswordChanged,
  onToast,
}: AdminSettingsSectionProps) {
  const [subTab, setSubTab] = useState<SettingsTab>('header');
  const [form, setForm] = useState<SiteSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [uploadingField, setUploadingField] = useState<'pad' | 'logo' | null>(null);
  const [sizeInfo, setSizeInfo] = useState<{ pad?: string; logo?: string }>({});

  const padFileRef = useRef<HTMLInputElement | null>(null);
  const logoFileRef = useRef<HTMLInputElement | null>(null);

  // Password change state
  const [newUsername, setNewUsername] = useState(adminUsername);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwSaving, setPwSaving] = useState(false);
  const [pwError, setPwError] = useState('');
  const [downloadingZip, setDownloadingZip] = useState(false);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  useEffect(() => {
    setNewUsername(adminUsername);
  }, [adminUsername]);

  const handleImageUpload = async (
    e: ChangeEvent<HTMLInputElement>,
    field: 'pad' | 'logo'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingField(field);
    try {
      const compressed = await compressImageUnder100KB(
        file,
        field === 'pad'
          ? { maxWidth: 1400, maxHeight: 420 }
          : { maxWidth: 420, maxHeight: 420 }
      );
      const uploaded = await api.uploadImage(token, compressed.dataUrl);
      setForm((prev) => ({
        ...prev,
        [field === 'pad' ? 'pad_header_url' : 'logo_url']: uploaded.url,
      }));
      const note = `${formatFileSizeKB(compressed.originalBytes)} → ${formatFileSizeKB(
        uploaded.bytes
      )} (≤100KB)`;
      setSizeInfo((prev) => ({ ...prev, [field]: note }));
      onToast('ok', `ছবি কম্প্রেস ও আপলোড সম্পন্ন (${note})। সেভ বাটনে ক্লিক করে সংরক্ষণ করুন।`);
    } catch (err) {
      onToast('err', err instanceof Error ? err.message : 'ছবি আপলোড ব্যর্থ হয়েছে।');
    } finally {
      setUploadingField(null);
      e.target.value = '';
    }
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.updateSettings(token, form);
      onSettingsUpdated(res.settings);
      onToast('ok', 'সাইটের সেটিংস সফলভাবে সংরক্ষণ করা হয়েছে।');
    } catch (err) {
      onToast('err', err instanceof Error ? err.message : 'সেটিংস সেভ করা যায়নি।');
    } finally {
      setSaving(false);
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    setPwError('');
    if (newPassword !== confirmPassword) {
      setPwError('নতুন পাসওয়ার্ড এবং কনফার্ম পাসওয়ার্ড মেলেনি।');
      return;
    }
    if (newPassword.length < 4) {
      setPwError('নতুন পাসওয়ার্ড কমপক্ষে ৪ অক্ষরের হতে হবে।');
      return;
    }
    setPwSaving(true);
    try {
      const res = await api.changePassword(token, {
        currentPassword,
        newPassword,
        newUsername: newUsername.trim(),
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      onPasswordChanged(res.username);
      onToast('ok', res.message || 'পাসওয়ার্ড সফলভাবে পরিবর্তন হয়েছে।');
    } catch (err) {
      setPwError(err instanceof Error ? err.message : 'পাসওয়ার্ড পরিবর্তন ব্যর্থ হয়েছে।');
    } finally {
      setPwSaving(false);
    }
  };

  const handleDownloadGithubZip = async () => {
    setDownloadingZip(true);
    try {
      const { blob, filename, fileCount } = await api.downloadSourceZip(token);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      const countText = fileCount > 0 ? ` (${fileCount}টি ফাইল)` : '';
      onToast('ok', `GitHub সোর্স ZIP ডাউনলোড শুরু হয়েছে${countText}।`);
    } catch (err) {
      onToast('err', err instanceof Error ? err.message : 'ZIP ডাউনলোড ব্যর্থ হয়েছে।');
    } finally {
      setDownloadingZip(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Sub-navigation Tabs */}
      <div className="inline-flex items-center gap-1 p-1 bg-[#E9EEF7] rounded-lg overflow-x-auto max-w-full">
        {(
          [
            { id: 'header', label: 'হেডার ও প্যাড' },
            { id: 'about', label: 'এবাউট (About Us)' },
            { id: 'footer', label: 'ফুটার (Footer)' },
            { id: 'security', label: 'পাসওয়ার্ড পরিবর্তন' },
            { id: 'export', label: 'GitHub ZIP ডাউনলোড' },
          ] as Array<{ id: SettingsTab; label: string }>
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSubTab(tab.id)}
            className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              subTab === tab.id
                ? 'bg-white text-[#1B3589] shadow-xs'
                : 'text-[#4A5875] hover:text-[#111B33]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {subTab !== 'security' && subTab !== 'export' ? (
        <form
          onSubmit={handleSaveSettings}
          className="bg-white border border-[#DCE2EE] rounded-lg p-6 space-y-5 max-w-4xl"
        >
          {subTab === 'header' && (
            <>
              <div className="space-y-1 pb-3 border-b border-[#E6ECF5]">
                <h3 className="text-base font-bold text-[#111B33] font-display">
                  ডায়নামিক হেডার, প্যাড ও যোগাযোগ তথ্য
                </h3>
                <p className="text-xs text-[#4A5875]">
                  এখান থেকে সাইটের নাম, লোগো, অফিসিয়াল প্যাডের হেডার, ঠিকানা ও সিরিয়াল নাম্বার পরিবর্তন করুন। আপলোডকৃত সকল ছবি স্বয়ংক্রিয়ভাবে 100KB এর নিচে আসবে।
                </p>
              </div>

              {/* Official Pad Header Image */}
              <div className="space-y-2.5">
                <label className="block text-xs font-semibold text-[#111B33]">
                  অফিসিয়াল প্যাডের হেডার ছবি (প্রিন্ট, PDF ও হোমপেজে ব্যবহৃত হবে)
                </label>
                {isSafeMediaUrl(form.pad_header_url) && form.pad_header_url ? (
                  <div className="border border-[#DCE2EE] rounded-md p-2 bg-[#F8FAFD]">
                    <img
                      src={form.pad_header_url}
                      alt="Hospital Pad Header"
                      referrerPolicy="no-referrer"
                      className="w-full max-h-36 object-contain block mx-auto"
                    />
                  </div>
                ) : (
                  <p className="text-xs text-[#5B6882] py-3 px-4 border border-dashed border-[#C6CFE0] rounded-md">
                    কোনো প্যাড ছবি যুক্ত নেই — টেক্সট হেডার প্রদর্শিত হবে।
                  </p>
                )}
                <input
                  ref={padFileRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => handleImageUpload(e, 'pad')}
                  className="hidden"
                />
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={uploadingField === 'pad'}
                    onClick={() => padFileRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-[#1B3589] text-[#1B3589] text-xs font-semibold hover:bg-[#EEF2FA] cursor-pointer disabled:opacity-60"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {uploadingField === 'pad' ? 'কম্প্রেস হচ্ছে...' : 'নতুন প্যাড আপলোড (≤100KB)'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setForm((p) => ({ ...p, pad_header_url: DEFAULT_PAD_URL }))}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-[#DCE2EE] text-xs text-[#314061] hover:bg-[#F3F6FC] cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    ডিফল্ট প্যাড ফিরিয়ে আনুন
                  </button>
                  {form.pad_header_url && (
                    <button
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, pad_header_url: '' }))}
                      className="px-3 py-2 rounded-md text-xs text-[#C81E25] hover:bg-[#FEF2F2] cursor-pointer"
                    >
                      টেক্সট হেডার ব্যবহার করুন
                    </button>
                  )}
                </div>
                {sizeInfo.pad && (
                  <p className="text-xs font-mono text-[#1B3589]">কম্প্রেসড: {sizeInfo.pad}</p>
                )}
              </div>

              {/* Optional Logo Upload */}
              <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-[#EDF1F8]">
                <input
                  ref={logoFileRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => handleImageUpload(e, 'logo')}
                  className="hidden"
                />
                {isSafeMediaUrl(form.logo_url) && form.logo_url && (
                  <img
                    src={form.logo_url}
                    alt="Clinic Logo"
                    referrerPolicy="no-referrer"
                    className="w-14 h-14 object-contain border border-[#DCE2EE] rounded-md p-1 bg-white"
                  />
                )}
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-[#111B33]">
                    অফিসিয়াল লোগো (নেভিগেশন, হেডার, ফুটার ও এডমিন প্যানেলে প্রদর্শিত হয়)
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={uploadingField === 'logo'}
                      onClick={() => logoFileRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#C6CFE0] text-xs font-medium text-[#111B33] hover:border-[#1B3589] cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      {uploadingField === 'logo' ? 'আপলোড...' : 'লোগো পরিবর্তন (≤100KB)'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, logo_url: DEFAULT_LOGO_URL }))}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[#DCE2EE] text-xs text-[#314061] hover:bg-[#F3F6FC] cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      ডিফল্ট লোগো
                    </button>
                  </div>
                  {sizeInfo.logo && (
                    <p className="text-xs font-mono text-[#1B3589]">{sizeInfo.logo}</p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                <div>
                  <label className="block text-xs font-semibold text-[#111B33] mb-1">
                    হসপিটালের নাম (বাংলা)
                  </label>
                  <input
                    type="text"
                    value={form.site_name_bn}
                    onChange={(e) => setForm((p) => ({ ...p, site_name_bn: e.target.value }))}
                    className="w-full h-10 px-3 rounded-md border border-[#C6CFE0] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#111B33] mb-1">
                    Hospital Name (English)
                  </label>
                  <input
                    type="text"
                    value={form.site_name_en}
                    onChange={(e) => setForm((p) => ({ ...p, site_name_en: e.target.value }))}
                    className="w-full h-10 px-3 rounded-md border border-[#C6CFE0] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#111B33] mb-1">
                    মেন্যু বারের সংক্ষিপ্ত নাম
                  </label>
                  <input
                    type="text"
                    value={form.nav_brand}
                    onChange={(e) => setForm((p) => ({ ...p, nav_brand: e.target.value }))}
                    className="w-full h-10 px-3 rounded-md border border-[#C6CFE0] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#111B33] mb-1">
                    রেজিস্ট্রেশন কোড (Reg. Code)
                  </label>
                  <input
                    type="text"
                    value={form.reg_codes}
                    onChange={(e) => setForm((p) => ({ ...p, reg_codes: e.target.value }))}
                    className="w-full h-10 px-3 rounded-md border border-[#C6CFE0] text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#111B33] mb-1">
                    সিরিয়াল নাম্বার
                  </label>
                  <input
                    type="text"
                    value={form.serial_phone}
                    onChange={(e) => setForm((p) => ({ ...p, serial_phone: e.target.value }))}
                    className="w-full h-10 px-3 rounded-md border border-[#C6CFE0] text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#111B33] mb-1">
                    ম্যানেজার নাম্বার
                  </label>
                  <input
                    type="text"
                    value={form.manager_phone}
                    onChange={(e) => setForm((p) => ({ ...p, manager_phone: e.target.value }))}
                    className="w-full h-10 px-3 rounded-md border border-[#C6CFE0] text-sm font-mono"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#111B33] mb-1">
                    ঠিকানা (Address)
                  </label>
                  <input
                    type="text"
                    value={form.address}
                    onChange={(e) => setForm((p) => ({ ...p, address: e.target.value }))}
                    className="w-full h-10 px-3 rounded-md border border-[#C6CFE0] text-sm"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#111B33] mb-1">
                    হোমপেজ নোটিশ বার
                  </label>
                  <input
                    type="text"
                    value={form.hero_notice}
                    onChange={(e) => setForm((p) => ({ ...p, hero_notice: e.target.value }))}
                    className="w-full h-10 px-3 rounded-md border border-[#C6CFE0] text-sm"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#111B33] mb-1">
                    খোলা থাকার সময়সূচী
                  </label>
                  <input
                    type="text"
                    value={form.opening_hours}
                    onChange={(e) => setForm((p) => ({ ...p, opening_hours: e.target.value }))}
                    className="w-full h-10 px-3 rounded-md border border-[#C6CFE0] text-sm"
                  />
                </div>
              </div>
            </>
          )}

          {subTab === 'about' && (
            <>
              <div className="space-y-1 pb-3 border-b border-[#E6ECF5]">
                <h3 className="text-base font-bold text-[#111B33] font-display">
                  এবাউট (About Us) সেটিংস
                </h3>
                <p className="text-xs text-[#4A5875]">
                  হোমপেজে প্রদর্শিত প্রতিষ্ঠানের পরিচিতি ও বিশেষ সুবিধাসমূহ এখান থেকে পরিবর্তন করুন।
                </p>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#111B33] mb-1">
                  শিরোনাম (Heading)
                </label>
                <input
                  type="text"
                  value={form.about_title}
                  onChange={(e) => setForm((p) => ({ ...p, about_title: e.target.value }))}
                  className="w-full h-10 px-3 rounded-md border border-[#C6CFE0] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#111B33] mb-1">
                  বিস্তারিত বিবরণ
                </label>
                <textarea
                  rows={5}
                  value={form.about_body}
                  onChange={(e) => setForm((p) => ({ ...p, about_body: e.target.value }))}
                  className="w-full p-3 rounded-md border border-[#C6CFE0] text-sm leading-relaxed"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#111B33] mb-1">
                  বিশেষ সুবিধাসমূহ (প্রতি লাইনে একটি করে লিখুন)
                </label>
                <textarea
                  rows={5}
                  value={form.about_highlights}
                  onChange={(e) => setForm((p) => ({ ...p, about_highlights: e.target.value }))}
                  className="w-full p-3 rounded-md border border-[#C6CFE0] text-sm leading-relaxed"
                />
              </div>
            </>
          )}

          {subTab === 'footer' && (
            <>
              <div className="space-y-1 pb-3 border-b border-[#E6ECF5]">
                <h3 className="text-base font-bold text-[#111B33] font-display">
                  ফুটার (Footer) সেটিংস
                </h3>
                <p className="text-xs text-[#4A5875]">
                  ওয়েবসাইটের নিচের অংশের বিবরণ, ইমেইল ও কপিরাইট টেক্সট পরিবর্তন করুন।
                </p>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#111B33] mb-1">
                  ফুটার সংক্ষিপ্ত বিবরণ
                </label>
                <textarea
                  rows={3}
                  value={form.footer_text}
                  onChange={(e) => setForm((p) => ({ ...p, footer_text: e.target.value }))}
                  className="w-full p-3 rounded-md border border-[#C6CFE0] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#111B33] mb-1">
                  ইমেইল (ঐচ্ছিক)
                </label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                  className="w-full h-10 px-3 rounded-md border border-[#C6CFE0] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#111B33] mb-1">
                  কপিরাইট টেক্সট
                </label>
                <input
                  type="text"
                  value={form.footer_copyright}
                  onChange={(e) => setForm((p) => ({ ...p, footer_copyright: e.target.value }))}
                  className="w-full h-10 px-3 rounded-md border border-[#C6CFE0] text-sm"
                />
              </div>
            </>
          )}

          <div className="pt-4 border-t border-[#E6ECF5] flex justify-end">
            <button
              type="submit"
              disabled={saving || uploadingField !== null}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-[#1B3589] text-white text-sm font-semibold hover:bg-[#122461] disabled:opacity-60 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              {saving ? 'সেভ হচ্ছে...' : 'পরিবর্তন সংরক্ষণ করুন'}
            </button>
          </div>
        </form>
      ) : subTab === 'security' ? (
        <form
          onSubmit={handleChangePassword}
          className="bg-white border border-[#DCE2EE] rounded-lg p-6 space-y-4 max-w-lg"
        >
          <div className="flex items-start gap-3 pb-3 border-b border-[#E6ECF5]">
            <KeyRound className="w-5 h-5 text-[#1B3589] shrink-0 mt-0.5" />
            <div>
              <h3 className="text-base font-bold text-[#111B33] font-display">
                এডমিন লগইন আইডি ও পাসওয়ার্ড পরিবর্তন
              </h3>
              <p className="text-xs text-[#4A5875] mt-0.5">
                নিরাপত্তার জন্য বর্তমান (Current) পাসওয়ার্ড দিয়ে নতুন পাসওয়ার্ড সেট করুন।
              </p>
            </div>
          </div>

          {isDefaultPassword && (
            <p className="text-xs text-[#9A3412] bg-[#FFF7ED] border border-[#FED7AA] rounded-md px-3 py-2">
              আপনি বর্তমানে প্রাথমিক ডিফল্ট পাসওয়ার্ড ব্যবহার করছেন। সাইটটি প্রকাশ করার আগে একটি শক্তিশালী নতুন পাসওয়ার্ড সেট করার পরামর্শ দেওয়া হচ্ছে।
            </p>
          )}

          <div>
            <label className="block text-xs font-semibold text-[#111B33] mb-1">
              লগইন আইডি (Login ID)
            </label>
            <input
              type="text"
              required
              value={newUsername}
              onChange={(e) => setNewUsername(e.target.value)}
              className="w-full h-10 px-3 rounded-md border border-[#C6CFE0] text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#111B33] mb-1">
              বর্তমান পাসওয়ার্ড (Current Password) *
            </label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="বর্তমান পাসওয়ার্ড লিখুন"
              className="w-full h-10 px-3 rounded-md border border-[#C6CFE0] text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#111B33] mb-1">
              নতুন পাসওয়ার্ড (New Password) *
            </label>
            <input
              type="password"
              required
              minLength={4}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="কমপক্ষে ৪ অক্ষর"
              className="w-full h-10 px-3 rounded-md border border-[#C6CFE0] text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#111B33] mb-1">
              নতুন পাসওয়ার্ড নিশ্চিত করুন (Confirm) *
            </label>
            <input
              type="password"
              required
              minLength={4}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="আবার নতুন পাসওয়ার্ড লিখুন"
              className="w-full h-10 px-3 rounded-md border border-[#C6CFE0] text-sm"
            />
          </div>

          {pwError && (
            <p className="text-xs font-medium text-[#C81E25] bg-[#FEF2F2] border border-[#FECACA] rounded-md px-3 py-2">
              {pwError}
            </p>
          )}

          <button
            type="submit"
            disabled={pwSaving}
            className="w-full h-11 rounded-md bg-[#1B3589] text-white text-sm font-semibold hover:bg-[#122461] disabled:opacity-60 cursor-pointer"
          >
            {pwSaving ? 'আপডেট হচ্ছে...' : 'নতুন পাসওয়ার্ড সেভ করুন'}
          </button>
        </form>
      ) : (
        <div className="bg-white border border-[#DCE2EE] rounded-lg p-6 space-y-5 max-w-2xl">
          <div className="flex items-start gap-3 pb-3 border-b border-[#E6ECF5]">
            <FolderArchive className="w-5 h-5 text-[#0B7A41] shrink-0 mt-0.5" />
            <div>
              <h3 className="text-base font-bold text-[#111B33] font-display">
                GitHub রিপোজিটরির জন্য সম্পূর্ণ প্রজেক্ট (ZIP)
              </h3>
              <p className="text-xs text-[#4A5875] mt-0.5">
                সব সোর্স ফাইল, ফোল্ডার, লোগো, অফিসিয়াল প্যাড, README ও কনফিগারেশন একটি পরিচ্ছন্ন ZIP ফাইলে ডাউনলোড করুন।
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="p-3.5 rounded-md bg-[#F5F7FB] border border-[#DCE2EE] space-y-1.5">
              <p className="font-semibold text-[#1B3589]">যা যা থাকবে</p>
              <p className="text-[#314061] leading-relaxed">
                <span className="font-mono">src/</span>, <span className="font-mono">public/assets/</span> (লোগো ও প্যাড),{' '}
                <span className="font-mono">server.ts</span>, <span className="font-mono">package.json</span>,{' '}
                <span className="font-mono">index.html</span>, <span className="font-mono">vite.config.ts</span>,{' '}
                <span className="font-mono">tsconfig.json</span>, <span className="font-mono">.gitignore</span>,{' '}
                <span className="font-mono">.env.example</span>, <span className="font-mono">README.md</span>
              </p>
            </div>
            <div className="p-3.5 rounded-md bg-[#F5F7FB] border border-[#DCE2EE] space-y-1.5">
              <p className="font-semibold text-[#0B7A41]">নিরাপত্তার জন্য বাদ দেওয়া হয়েছে</p>
              <p className="text-[#314061] leading-relaxed">
                <span className="font-mono">node_modules/</span>, <span className="font-mono">dist/</span>,{' '}
                গোপন <span className="font-mono">.env</span> ফাইল এবং লোকাল ডাটাবেজ (<span className="font-mono">data/</span>) — যাতে রোগীর তথ্য বা পাসওয়ার্ড GitHub-এ না যায়।
              </p>
            </div>
          </div>

          <div className="pt-2 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleDownloadGithubZip}
              disabled={downloadingZip}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-[#0B7A41] text-white text-sm font-semibold hover:bg-[#085E32] disabled:opacity-60 transition-colors cursor-pointer"
            >
              <Download className="w-4 h-4" />
              {downloadingZip ? 'ZIP তৈরি হচ্ছে...' : 'shah-sultan-hospital-github.zip ডাউনলোড করুন'}
            </button>
          </div>

          <p className="text-xs text-[#4A5875] border-t border-[#E6ECF5] pt-3 leading-relaxed">
            এক্সট্র্যাক্ট করার পর ফাইল ও ফোল্ডারগুলো সরাসরি আপনার GitHub রিপোজিটরিতে আপলোড করুন। লোকালি বা সার্ভারে রান করতে{' '}
            <span className="font-mono text-[#111B33]">npm install</span> দিয়ে{' '}
            <span className="font-mono text-[#111B33]">npm run dev</span> (অথবা বিল্ড করে{' '}
            <span className="font-mono text-[#111B33]">npm run build &amp;&amp; npm start</span>) চালালেই হবে।
          </p>
        </div>
      )}
    </div>
  );
}
