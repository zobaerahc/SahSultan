import { useRef, useState } from 'react';
import { CheckCircle2, Clock, Download, Printer } from 'lucide-react';
import { formatReadableDate, type Appointment, type SiteSettings } from '../types';
import { ClinicPadHeader } from './ClinicPadHeader';
import { exportElementToPdf } from '../utils/pdfExport';

interface BookingSlipViewProps {
  appointment: Appointment;
  settings: SiteSettings;
  onBookAnother?: () => void;
  onClose?: () => void;
}

export function BookingSlipView({
  appointment,
  settings,
  onBookAnother,
  onClose,
}: BookingSlipViewProps) {
  const slipRef = useRef<HTMLDivElement | null>(null);
  const [downloading, setDownloading] = useState(false);

  const handleDownloadPdf = async () => {
    if (!slipRef.current || downloading) return;
    setDownloading(true);
    try {
      await exportElementToPdf(
        slipRef.current,
        `serial-${appointment.appointment_date}-no-${appointment.serial_no}.pdf`
      );
    } finally {
      setDownloading(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-5">
      {/* On-screen confirmation notice */}
      <div className="no-print border border-[#AEE0C4] bg-[#EAF7F0] rounded-lg p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <CheckCircle2 className="w-6 h-6 text-[#0B7A41] shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h3 className="text-lg font-bold text-[#0B7A41] font-display">
              সিরিয়াল বুকিং সফলভাবে সম্পন্ন হয়েছে!
            </h3>
            <p className="text-sm text-[#1E2B45] leading-relaxed">
              আপনার সিরিয়াল নাম্বার{' '}
              <strong className="font-mono tabular-nums text-[#C81E25] text-base">
                #{String(appointment.serial_no).padStart(2, '0')}
              </strong>
              । তথ্যটি আমাদের ডাটাবেজে সংরক্ষিত হয়েছে।
            </p>
            <div className="flex items-center gap-2 pt-1 text-sm font-semibold text-[#1B3589]">
              <Clock className="w-4 h-4 text-[#0B7A41] shrink-0" />
              <span>
                ডাক্তারের চেম্বার সময়: {appointment.visit_time}
                {appointment.room_no ? ` · ${appointment.room_no}` : ''}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Printable & PDF Exportable Official Slip */}
      <div
        ref={slipRef}
        className="print-sheet bg-white border border-[#DCE2EE] rounded-lg p-5 sm:p-7"
        style={{ backgroundColor: '#FFFFFF', color: '#111B33' }}
      >
        <ClinicPadHeader settings={settings} variant="print" />

        <div className="flex items-center justify-between gap-4 border-b border-[#DCE2EE] pb-3 mb-4">
          <div>
            <p className="text-xs text-[#4A5875]">অ্যাপয়েন্টমেন্ট কনফার্মেশন স্লিপ</p>
            <h4 className="text-lg font-bold text-[#1B3589] font-display">
              রোগীর সিরিয়াল বিবরণী
            </h4>
          </div>
          <div className="text-right">
            <p className="text-xs text-[#4A5875]">সিরিয়াল নং</p>
            <p
              className="text-3xl font-bold font-mono tabular-nums leading-none"
              style={{ color: '#C81E25' }}
            >
              #{String(appointment.serial_no).padStart(2, '0')}
            </p>
          </div>
        </div>

        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-3 text-sm">
          <div className="border-b border-[#EDF1F8] pb-2">
            <dt className="text-xs text-[#4A5875]">ডাক্তারের নাম</dt>
            <dd className="font-semibold text-[#111B33] mt-0.5">{appointment.doctor_name_bn}</dd>
            {appointment.doctor_degrees && (
              <dd className="text-xs text-[#0B7A41]">{appointment.doctor_degrees}</dd>
            )}
          </div>

          <div className="border-b border-[#EDF1F8] pb-2">
            <dt className="text-xs text-[#4A5875]">বিভাগ / রোগ</dt>
            <dd className="font-medium text-[#111B33] mt-0.5">
              {appointment.category_name_bn}
              {appointment.disease_selected ? ` · ${appointment.disease_selected}` : ''}
            </dd>
          </div>

          <div className="border-b border-[#EDF1F8] pb-2">
            <dt className="text-xs text-[#4A5875]">অ্যাপয়েন্টমেন্ট তারিখ</dt>
            <dd className="font-semibold text-[#111B33] mt-0.5 tabular-nums">
              {formatReadableDate(appointment.appointment_date)}
            </dd>
          </div>

          <div className="border-b border-[#EDF1F8] pb-2">
            <dt className="text-xs text-[#4A5875]">চেম্বারের সময় ও রুম</dt>
            <dd className="font-semibold mt-0.5" style={{ color: '#0B7A41' }}>
              {appointment.visit_time}
              {appointment.room_no ? ` · ${appointment.room_no}` : ''}
            </dd>
          </div>

          <div className="border-b border-[#EDF1F8] pb-2">
            <dt className="text-xs text-[#4A5875]">রোগীর নাম</dt>
            <dd className="font-semibold text-[#111B33] mt-0.5">{appointment.patient_name}</dd>
          </div>

          <div className="border-b border-[#EDF1F8] pb-2">
            <dt className="text-xs text-[#4A5875]">বয়স</dt>
            <dd className="font-medium text-[#111B33] mt-0.5 tabular-nums">
              {appointment.patient_age} বছর
            </dd>
          </div>

          <div className="border-b border-[#EDF1F8] pb-2">
            <dt className="text-xs text-[#4A5875]">মোবাইল নাম্বার</dt>
            <dd className="font-mono font-medium text-[#111B33] mt-0.5 tabular-nums">
              {appointment.patient_phone}
            </dd>
          </div>

          <div className="border-b border-[#EDF1F8] pb-2">
            <dt className="text-xs text-[#4A5875]">রেফারেন্স (Ref.)</dt>
            <dd className="font-medium text-[#111B33] mt-0.5">
              {appointment.reference_by || '—'}
            </dd>
          </div>

          <div className="sm:col-span-2 border-b border-[#EDF1F8] pb-2">
            <dt className="text-xs text-[#4A5875]">ঠিকানা</dt>
            <dd className="font-medium text-[#111B33] mt-0.5">{appointment.patient_address}</dd>
          </div>
        </dl>

        <div className="mt-5 pt-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#4A5875]">
          <span>
            অনুগ্রহ করে নির্ধারিত সময়ের ১৫ মিনিট পূর্বে রিসেপশনে উপস্থিত থাকুন।
          </span>
          <span className="font-mono tabular-nums font-medium text-[#C81E25]">
            হটলাইন: {settings.serial_phone}
          </span>
        </div>
      </div>

      {/* Action Buttons */}
      <div className="no-print flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={handlePrint}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-md bg-[#1B3589] text-white text-sm font-medium hover:bg-[#122461] transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Printer className="w-4 h-4" />
          প্রিন্ট করুন
        </button>
        <button
          type="button"
          onClick={handleDownloadPdf}
          disabled={downloading}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-md border border-[#0B7A41] text-[#0B7A41] bg-white text-sm font-medium hover:bg-[#E8F6EE] transition-colors disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4" />
          {downloading ? 'PDF তৈরি হচ্ছে...' : 'PDF ডাউনলোড'}
        </button>
        {onBookAnother && (
          <button
            type="button"
            onClick={onBookAnother}
            className="px-4 py-2.5 rounded-md border border-[#DCE2EE] text-[#111B33] bg-white text-sm font-medium hover:bg-[#EEF2FA] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            নতুন সিরিয়াল বুক করুন
          </button>
        )}
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="ml-auto px-4 py-2.5 rounded-md text-[#4A5875] text-sm font-medium hover:text-[#111B33] cursor-pointer whitespace-nowrap shrink-0"
          >
            বন্ধ করুন
          </button>
        )}
      </div>
    </div>
  );
}
