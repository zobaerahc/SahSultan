import { useEffect, useState } from 'react';
import { isSafeMediaUrl } from '../types';

interface DoctorAvatarProps {
  nameEn: string;
  nameBn: string;
  photoUrl?: string;
  doctorId: number;
  size?: 'sm' | 'md' | 'card' | 'profile';
  className?: string;
}

const ARCHIVAL_TINTS = [
  { bg: 'bg-[#EEF2FA]', text: 'text-[#1B3589]', stroke: '#1B3589' },
  { bg: 'bg-[#E9F6EE]', text: 'text-[#0B7A41]', stroke: '#0B7A41' },
  { bg: 'bg-[#FBF5E2]', text: 'text-[#8C6715]', stroke: '#B88A1E' },
  { bg: 'bg-[#FBECEC]', text: 'text-[#A61B21]', stroke: '#C81E25' },
];

function extractInitials(nameEn: string, nameBn: string): string {
  const cleanedEn = nameEn
    .replace(/\b(dr|prof|assoc|asst|md|mst|mrs|mr|ms|brig|gen|lt|col)\.?/gi, ' ')
    .trim();
  const parts = cleanedEn.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }
  if (parts.length === 1 && parts[0].length >= 2) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  const bnClean = nameBn.replace(/^(ডা\.|ডাঃ|অধ্যাপক|মোঃ|মোছাঃ)\s*/g, '').trim();
  return bnClean.slice(0, 2) || 'DR';
}

export function DoctorAvatar({
  nameEn,
  nameBn,
  photoUrl,
  doctorId,
  size = 'md',
  className = '',
}: DoctorAvatarProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [photoUrl]);

  const validUrl = isSafeMediaUrl(photoUrl) ? photoUrl : '';
  const tint = ARCHIVAL_TINTS[Math.abs(doctorId) % ARCHIVAL_TINTS.length];
  const initials = extractInitials(nameEn, nameBn);

  const sizeClass =
    size === 'sm'
      ? 'w-11 h-11 rounded-md text-xs'
      : size === 'md'
      ? 'w-16 h-16 rounded-md text-base'
      : size === 'profile'
      ? 'w-28 h-28 sm:w-32 sm:h-32 rounded-lg text-2xl'
      : 'w-full aspect-[4/3] rounded-t-lg text-3xl';

  if (validUrl && !failed) {
    return (
      <div className={`relative overflow-hidden bg-[#EEF2EE] shrink-0 ${sizeClass} ${className}`}>
        <img
          src={validUrl}
          alt={nameBn || nameEn}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover object-top block"
        />
      </div>
    );
  }

  if (size === 'card') {
    return (
      <div
        className={`relative overflow-hidden flex flex-col items-center justify-center ${tint.bg} ${sizeClass} ${className}`}
      >
        <svg
          viewBox="0 0 120 120"
          className="w-24 h-24 opacity-20 absolute bottom-0 right-3 pointer-events-none"
          fill="none"
          aria-hidden="true"
        >
          <circle cx="60" cy="36" r="18" stroke={tint.stroke} strokeWidth="2.5" />
          <path
            d="M26 106C26 84 41 68 60 68C79 68 94 84 94 106"
            stroke={tint.stroke}
            strokeWidth="2.5"
            strokeLinecap="round"
          />
          <path
            d="M48 69V84C48 90.6 53.4 96 60 96C66.6 96 72 90.6 72 84V69"
            stroke={tint.stroke}
            strokeWidth="2.2"
          />
        </svg>
        <div
          className={`w-18 h-18 rounded-full border border-current/20 bg-white/90 shadow-xs flex items-center justify-center font-display font-bold text-2xl tracking-wide ${tint.text}`}
        >
          {initials}
        </div>
      </div>
    );
  }

  return (
    <div
      className={`flex items-center justify-center font-display font-bold tracking-wide shrink-0 border border-[#DCE2EE] ${tint.bg} ${tint.text} ${sizeClass} ${className}`}
    >
      {initials}
    </div>
  );
}
