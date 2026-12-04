import { useEffect, useState } from 'react';
import { isSafeMediaUrl, type SiteSettings } from '../types';

export const DEFAULT_LOGO_URL = '/assets/aistudio/FB_IMG_1796373610394_c4556f7c.jpg';
export const DEFAULT_PAD_URL = '/assets/aistudio/20261204_134245_068a0924.jpg';

interface ClinicLogoProps {
  logoUrl?: string;
  alt?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

export function ClinicLogo({
  logoUrl,
  alt = 'Shah Sultan (R.) Hospital Logo',
  size = 'sm',
  className = '',
}: ClinicLogoProps) {
  const [failed, setFailed] = useState(false);
  const src = isSafeMediaUrl(logoUrl) && logoUrl ? logoUrl : DEFAULT_LOGO_URL;

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const sizeMap = {
    xs: 'w-8 h-8',
    sm: 'w-10 h-10',
    md: 'w-12 h-12',
    lg: 'w-16 h-16',
    xl: 'w-20 h-20 sm:w-24 sm:h-24',
  };

  if (failed) {
    return (
      <HospitalMonogram
        size={size === 'xl' ? 84 : size === 'lg' ? 64 : size === 'md' ? 48 : size === 'sm' ? 40 : 32}
      />
    );
  }

  return (
    <span
      className={`inline-flex items-center justify-center rounded-full bg-white ring-1 ring-[#D9B95B]/70 overflow-hidden shrink-0 ${sizeMap[size]} ${className}`}
    >
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="w-full h-full object-contain block"
      />
    </span>
  );
}

interface ClinicPadHeaderProps {
  settings: SiteSettings;
  variant?: 'banner' | 'print';
  className?: string;
}

export function ClinicPadHeader({
  settings,
  variant = 'banner',
  className = '',
}: ClinicPadHeaderProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const padUrl = isSafeMediaUrl(settings.pad_header_url) ? settings.pad_header_url : '';
  const showPadImage = Boolean(padUrl) && !imgFailed;

  useEffect(() => {
    setImgFailed(false);
  }, [padUrl]);

  if (variant === 'print') {
    return (
      <div
        className={`w-full bg-white pb-3 mb-4 border-b-2 border-[#1B3589] ${className}`}
        style={{ backgroundColor: '#FFFFFF', borderBottom: '2px solid #1B3589' }}
      >
        {showPadImage ? (
          <div className="w-full overflow-hidden">
            <img
              src={padUrl}
              alt={settings.site_name_en}
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="w-full h-auto max-h-[155px] object-contain mx-auto block"
            />
          </div>
        ) : (
          <div className="flex items-center justify-between gap-4 py-2 px-1">
            <ClinicLogo logoUrl={settings.logo_url} alt={settings.site_name_en} size="lg" />
            <div className="flex-1 text-center">
              <h1
                className="text-2xl font-bold leading-tight font-display"
                style={{ color: '#C81E25' }}
              >
                {settings.site_name_bn}
              </h1>
              <p
                className="text-base font-bold tracking-tight mt-0.5"
                style={{ color: '#1B3589' }}
              >
                {settings.site_name_en}
              </p>
              <p className="text-xs mt-1" style={{ color: '#273552' }}>
                {settings.address} &nbsp;·&nbsp; Serial: {settings.serial_phone} &nbsp;·&nbsp; Manager:{' '}
                {settings.manager_phone}
              </p>
              {settings.reg_codes && (
                <p className="text-[11px] font-mono mt-0.5" style={{ color: '#4A5875' }}>
                  Reg. Code: {settings.reg_codes}
                </p>
              )}
            </div>
            <div className="w-16 shrink-0" />
          </div>
        )}
      </div>
    );
  }

  return (
    <div className={`w-full bg-white border-b border-[#DCE2EE] ${className}`}>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6">
        <div className="flex flex-col md:flex-row items-center justify-center gap-4 sm:gap-6">
          <ClinicLogo
            logoUrl={settings.logo_url}
            alt={settings.site_name_en}
            size="xl"
            className="shadow-xs ring-2 ring-[#E5C96E]"
          />

          <div className="text-center md:text-left min-w-0">
            <h1 className="text-2xl sm:text-3xl lg:text-[2rem] font-bold font-display leading-tight tracking-tight">
              <span className="text-[#C81E25]">
                {settings.site_name_bn.includes('এন্ড')
                  ? settings.site_name_bn.split('এন্ড')[0].trim()
                  : settings.site_name_bn}
              </span>
              {settings.site_name_bn.includes('এন্ড') && (
                <span className="text-[#0B7A41]">
                  {' '}
                  এন্ড {settings.site_name_bn.split('এন্ড').slice(1).join('এন্ড').trim()}
                </span>
              )}
            </h1>
            <p className="text-sm sm:text-base lg:text-lg font-bold text-[#1B3589] mt-0.5 tracking-tight">
              {settings.site_name_en}
            </p>
            <div className="mt-2 flex flex-wrap items-center justify-center md:justify-start gap-x-3 gap-y-1 text-xs sm:text-[13px] text-[#4A5875]">
              <span>{settings.address}</span>
              <span aria-hidden="true" className="text-[#C3CCE0]">·</span>
              <span className="font-mono tabular-nums text-[#C81E25] font-semibold">
                Serial: {settings.serial_phone}
              </span>
              <span aria-hidden="true" className="text-[#C3CCE0]">·</span>
              <span className="font-mono tabular-nums text-[#111B33] font-medium">
                Manager: {settings.manager_phone}
              </span>
              {settings.reg_codes && (
                <>
                  <span aria-hidden="true" className="text-[#C3CCE0]">·</span>
                  <span className="font-mono tabular-nums text-[#8F6B16] font-medium">
                    Reg: {settings.reg_codes}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function HospitalMonogram({ size = 56 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <circle cx="32" cy="32" r="29" stroke="#1B3589" strokeWidth="2.5" fill="#FDF8E7" />
      <circle cx="32" cy="32" r="22" stroke="#1B3589" strokeWidth="1.5" fill="#FFFFFF" />
      <path
        d="M21 44C14 38 14 25 22 19C17 26 18 37 26 42C32 45 39 45 45 41C38 48 27 49 21 44Z"
        fill="#C81E25"
      />
      <text
        x="32"
        y="37"
        textAnchor="middle"
        fontSize="15"
        fontWeight="700"
        fill="#0B7A41"
        fontFamily="Plus Jakarta Sans, sans-serif"
      >
        SHD
      </text>
    </svg>
  );
}
