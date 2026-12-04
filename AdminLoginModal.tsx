import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { api } from '../utils/api';
import { ClinicLogo } from './ClinicPadHeader';

interface AdminLoginModalProps {
  open: boolean;
  clinicName: string;
  logoUrl?: string;
  subtitle?: string;
  onClose: () => void;
  onSuccess: (token: string, username: string, isDefaultPassword: boolean) => void;
}

export function AdminLoginModal({
  open,
  clinicName,
  logoUrl,
  subtitle,
  onClose,
  onSuccess,
}: AdminLoginModalProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api.login(username.trim(), password);
      setUsername('');
      setPassword('');
      onSuccess(res.token, res.username, res.isDefaultPassword);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'লগইন ব্যর্থ হয়েছে।');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F1D47]/55 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-label="এডমিন লগইন"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md bg-white rounded-xl border border-[#DCE2EE] shadow-xl overflow-hidden">
        <div className="h-1 w-full bg-gradient-to-r from-[#1B3589] via-[#0B7A41] to-[#D4A62A]" />
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#DCE2EE]">
          <div className="flex items-center gap-3 min-w-0">
            <ClinicLogo logoUrl={logoUrl} alt={clinicName} size="sm" />
            <h2 className="text-base font-bold text-[#1B3589] font-display truncate">
              এডমিন প্যানেল লগইন
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="বন্ধ করুন"
            className="w-9 h-9 rounded-md flex items-center justify-center text-[#4A5875] hover:text-[#111B33] hover:bg-[#EEF2FA] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div>
            <p className="text-sm font-semibold text-[#111B33]">{clinicName}</p>
            <p className="text-xs text-[#4A5875] mt-0.5">
              {subtitle || 'ডাক্তার, ক্যাটাগরি, অ্যাপয়েন্টমেন্ট ও সাইট সেটিংস পরিচালনা করতে লগইন করুন।'}
            </p>
          </div>

          <div>
            <label
              htmlFor="admin-user"
              className="block text-xs font-semibold text-[#111B33] mb-1"
            >
              লগইন আইডি (Login ID)
            </label>
            <input
              id="admin-user"
              type="text"
              required
              autoFocus
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="লগইন আইডি লিখুন"
              className="w-full h-10 px-3 rounded-md border border-[#C6CFE0] bg-white text-sm text-[#111B33] focus:border-[#1B3589]"
            />
          </div>

          <div>
            <label
              htmlFor="admin-pass"
              className="block text-xs font-semibold text-[#111B33] mb-1"
            >
              পাসওয়ার্ড (Password)
            </label>
            <input
              id="admin-pass"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="পাসওয়ার্ড লিখুন"
              className="w-full h-10 px-3 rounded-md border border-[#C6CFE0] bg-white text-sm text-[#111B33] focus:border-[#1B3589]"
            />
          </div>

          {error && (
            <p className="text-xs font-medium text-[#C81E25] bg-[#FEF2F2] border border-[#FECACA] rounded-md px-3 py-2">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full h-11 rounded-md bg-[#1B3589] text-white text-sm font-semibold hover:bg-[#122461] transition-colors disabled:opacity-60 cursor-pointer"
          >
            {loading ? 'যাচাই হচ্ছে...' : 'লগইন করুন'}
          </button>

          <p className="text-[11px] text-[#5B6882] text-center">
            পরবর্তীতে সাইট সেটিংস থেকে বর্তমান পাসওয়ার্ড দিয়ে নতুন পাসওয়ার্ড সেট করা যাবে।
          </p>
        </form>
      </div>
    </div>
  );
}
