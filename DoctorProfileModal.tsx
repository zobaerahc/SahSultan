import { useEffect, useState, type FormEvent } from 'react';
import { Calendar, Clock, MapPin, Phone, X } from 'lucide-react';
import {
  DAYS_OF_WEEK,
  formatTime12,
  getDayKeyFromDate,
  getDayMeta,
  getTodayIso,
  hasFollowupFee,
  type Appointment,
  type Doctor,
  type SiteSettings,
} from '../types';
import { api } from '../utils/api';
import { DoctorAvatar } from './DoctorAvatar';
import { BookingSlipView } from './BookingSlipView';

interface DoctorProfileModalProps {
  doctor: Doctor | null;
  settings: SiteSettings;
  onClose: () => void;
  onBooked?: (appointment: Appointment) => void;
}

export function DoctorProfileModal({
  doctor,
  settings,
  onClose,
  onBooked,
}: DoctorProfileModalProps) {
  const [appointmentDate, setAppointmentDate] = useState(getTodayIso());
  const [patientName, setPatientName] = useState('');
  const [patientAge, setPatientAge] = useState('');
  const [patientAddress, setPatientAddress] = useState('');
  const [patientPhone, setPatientPhone] = useState('');
  const [referenceBy, setReferenceBy] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [confirmed, setConfirmed] = useState<Appointment | null>(null);

  useEffect(() => {
    if (!doctor) return;
    setAppointmentDate(getTodayIso());
    setPatientName('');
    setPatientAge('');
    setPatientAddress('');
    setPatientPhone('');
    setReferenceBy('');
    setError('');
    setConfirmed(null);
  }, [doctor]);

  useEffect(() => {
    if (!doctor) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [doctor, onClose]);

  if (!doctor) return null;

  const selectedDayKey = getDayKeyFromDate(appointmentDate);
  const sitsOnSelectedDay = doctor.chamber_days.includes(selectedDayKey);
  const selectedDayMeta = getDayMeta(selectedDayKey);
  const visitingHours =
    doctor.visit_time_label ||
    `${formatTime12(doctor.visit_start)} – ${formatTime12(doctor.visit_end)}`;

  const chamberDaysText = DAYS_OF_WEEK.filter((d) => doctor.chamber_days.includes(d.key))
    .map((d) => d.bn)
    .join(', ');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await api.createAppointment({
        doctor_id: doctor.id,
        appointment_date: appointmentDate,
        patient_name: patientName,
        patient_age: patientAge,
        patient_address: patientAddress,
        patient_phone: patientPhone,
        reference_by: referenceBy,
        disease_selected: doctor.category_name_bn || '',
      });
      setConfirmed(res.appointment);
      onBooked?.(res.appointment);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'বুকিং সম্পন্ন করা যায়নি।');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F1D47]/55 backdrop-blur-[1px] p-3 sm:p-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={`${doctor.name_bn} প্রোফাইল ও সিরিয়াল বুকিং`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-full max-w-4xl bg-white rounded-xl border border-[#DCE2EE] shadow-xl max-h-[92vh] overflow-y-auto">
        <div className="no-print h-1 w-full bg-gradient-to-r from-[#1B3589] via-[#0B7A41] to-[#D4A62A]" />

        {/* Top bar */}
        <div className="no-print sticky top-0 z-10 flex items-center justify-between gap-4 bg-white border-b border-[#DCE2EE] px-5 sm:px-7 py-4">
          <div className="min-w-0">
            <p className="text-xs text-[#4A5875] truncate">
              {doctor.category_name_bn}
              {doctor.category_name_en ? ` · ${doctor.category_name_en}` : ''}
            </p>
            <h2 className="text-lg sm:text-xl font-bold text-[#1B3589] font-display truncate">
              {doctor.name_bn}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="বন্ধ করুন"
            className="w-10 h-10 rounded-md flex items-center justify-center text-[#4A5875] hover:text-[#111B33] hover:bg-[#EEF2FA] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 sm:p-7">
          {confirmed ? (
            <BookingSlipView
              appointment={confirmed}
              settings={settings}
              onBookAnother={() => {
                setConfirmed(null);
                setPatientName('');
                setPatientAge('');
                setPatientAddress('');
                setPatientPhone('');
                setReferenceBy('');
              }}
              onClose={onClose}
            />
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
              {/* Left: Doctor Detailed Profile */}
              <div className="lg:col-span-6 space-y-5">
                <div className="flex items-start gap-4">
                  <DoctorAvatar
                    nameEn={doctor.name_en}
                    nameBn={doctor.name_bn}
                    photoUrl={doctor.photo_url}
                    doctorId={doctor.id}
                    size="profile"
                  />
                  <div className="min-w-0 space-y-1">
                    <h3 className="text-xl font-bold text-[#111B33] font-display leading-snug">
                      {doctor.name_bn}
                    </h3>
                    <p className="text-xs font-medium text-[#4A5875]">{doctor.name_en}</p>
                    <p className="text-sm font-medium text-[#0B7A41] leading-snug pt-0.5">
                      {doctor.degrees}
                    </p>
                  </div>
                </div>

                {(doctor.designation || doctor.institution) && (
                  <div className="pt-3 border-t border-[#E6ECF5] space-y-0.5 text-sm">
                    {doctor.designation && (
                      <p className="font-semibold text-[#111B33]">{doctor.designation}</p>
                    )}
                    {doctor.institution && (
                      <p className="text-[#4A5875]">{doctor.institution}</p>
                    )}
                  </div>
                )}

                <dl className="divide-y divide-[#E6ECF5] border-y border-[#E6ECF5] text-sm">
                  <div className="py-2.5 flex items-start gap-2.5">
                    <Clock className="w-4 h-4 text-[#0B7A41] shrink-0 mt-0.5" />
                    <div>
                      <dt className="text-xs text-[#4A5875]">চেম্বারের সময়</dt>
                      <dd className="font-semibold text-[#111B33]">{visitingHours}</dd>
                    </div>
                  </div>
                  <div className="py-2.5 flex items-start gap-2.5">
                    <Calendar className="w-4 h-4 text-[#1B3589] shrink-0 mt-0.5" />
                    <div>
                      <dt className="text-xs text-[#4A5875]">সাপ্তাহিক চেম্বারের দিন</dt>
                      <dd className="text-[#111B33]">{chamberDaysText || 'নির্ধারিত নয়'}</dd>
                    </div>
                  </div>
                  <div className="py-2.5 flex items-start gap-2.5">
                    <MapPin className="w-4 h-4 text-[#B88A1E] shrink-0 mt-0.5" />
                    <div>
                      <dt className="text-xs text-[#4A5875]">চেম্বার রুম ও ভিজিট ফি</dt>
                      <dd className="text-[#111B33] tabular-nums space-y-0.5">
                        <p>
                          {doctor.room_no || 'রিসেপশনে যোগাযোগ'}
                          {doctor.experience_years > 0
                            ? ` · অভিজ্ঞতা: ${doctor.experience_years} বছর`
                            : ''}
                        </p>
                        <p className="font-mono text-xs sm:text-[13px] font-semibold text-[#111B33]">
                          নতুন রোগী: ৳{doctor.fee}
                          {hasFollowupFee(doctor.followup_fee) && (
                            <span className="font-normal text-[#4A5875]">
                              {' '}· পুরাতন রোগী: <strong className="font-semibold text-[#111B33]">৳{doctor.followup_fee}</strong>
                            </span>
                          )}
                        </p>
                      </dd>
                    </div>
                  </div>
                  <div className="py-2.5 flex items-start gap-2.5">
                    <Phone className="w-4 h-4 text-[#C81E25] shrink-0 mt-0.5" />
                    <div>
                      <dt className="text-xs text-[#4A5875]">সিরিয়াল হটলাইন</dt>
                      <dd className="font-mono font-semibold tabular-nums text-[#C81E25]">
                        {doctor.phone || settings.serial_phone}
                      </dd>
                    </div>
                  </div>
                </dl>

                {doctor.diseases_treated && (
                  <div className="space-y-1">
                    <p className="text-xs font-semibold text-[#4A5875]">যেসব রোগের চিকিৎসা করেন</p>
                    <p className="text-sm text-[#111B33] leading-relaxed">
                      {doctor.diseases_treated}
                    </p>
                  </div>
                )}

                {doctor.bio && (
                  <div className="space-y-1">
                    <p className="text-xs font-semibold text-[#4A5875]">সংক্ষিপ্ত পরিচিতি</p>
                    <p className="text-sm text-[#4A5875] leading-relaxed">{doctor.bio}</p>
                  </div>
                )}
              </div>

              {/* Right: Serial Booking Form */}
              <div className="lg:col-span-6 bg-[#F5F7FB] border border-[#DCE2EE] rounded-lg p-5">
                <h3 className="text-base font-bold text-[#1B3589] font-display">
                  অনলাইন সিরিয়াল বুকিং
                </h3>
                <p className="text-xs text-[#4A5875] mt-0.5 mb-4">
                  সঠিক তথ্য দিয়ে সাবমিট করুন — সাথে সাথে সিরিয়াল নাম্বার পেয়ে যাবেন।
                </p>

                <form onSubmit={handleSubmit} className="space-y-3.5">
                  <div>
                    <label
                      htmlFor="modal-date"
                      className="block text-xs font-semibold text-[#111B33] mb-1"
                    >
                      Date / তারিখ *
                    </label>
                    <input
                      id="modal-date"
                      type="date"
                      required
                      value={appointmentDate}
                      onChange={(e) => setAppointmentDate(e.target.value)}
                      className="w-full h-10 px-3 rounded-md border border-[#C6CFE0] bg-white text-sm text-[#111B33] font-mono tabular-nums focus:border-[#1B3589]"
                    />
                    {!sitsOnSelectedDay && (
                      <p className="text-xs text-[#8F6B16] bg-[#FDF8E7] border border-[#EAD48C] rounded px-2.5 py-1.5 mt-1.5">
                        সতর্কতা: ডাক্তার সাধারণত {selectedDayMeta.bn} বসেন না। চেম্বারের দিন:{' '}
                        {chamberDaysText}। তবুও অগ্রিম অনুরোধ হিসেবে বুক করতে পারেন।
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="modal-name"
                      className="block text-xs font-semibold text-[#111B33] mb-1"
                    >
                      Name / রোগীর নাম *
                    </label>
                    <input
                      id="modal-name"
                      type="text"
                      required
                      maxLength={120}
                      placeholder="রোগীর পূর্ণ নাম লিখুন"
                      value={patientName}
                      onChange={(e) => setPatientName(e.target.value)}
                      className="w-full h-10 px-3 rounded-md border border-[#C6CFE0] bg-white text-sm text-[#111B33] focus:border-[#1B3589]"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="modal-age"
                        className="block text-xs font-semibold text-[#111B33] mb-1"
                      >
                        Age / বয়স *
                      </label>
                      <input
                        id="modal-age"
                        type="text"
                        required
                        maxLength={20}
                        placeholder="যেমন: ৩৫"
                        value={patientAge}
                        onChange={(e) => setPatientAge(e.target.value)}
                        className="w-full h-10 px-3 rounded-md border border-[#C6CFE0] bg-white text-sm text-[#111B33] tabular-nums focus:border-[#1B3589]"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="modal-phone"
                        className="block text-xs font-semibold text-[#111B33] mb-1"
                      >
                        Phone Number / মোবাইল *
                      </label>
                      <input
                        id="modal-phone"
                        type="tel"
                        required
                        maxLength={30}
                        placeholder="01XXXXXXXXX"
                        value={patientPhone}
                        onChange={(e) => setPatientPhone(e.target.value)}
                        className="w-full h-10 px-3 rounded-md border border-[#C6CFE0] bg-white text-sm text-[#111B33] font-mono tabular-nums focus:border-[#1B3589]"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="modal-address"
                      className="block text-xs font-semibold text-[#111B33] mb-1"
                    >
                      Address / ঠিকানা *
                    </label>
                    <input
                      id="modal-address"
                      type="text"
                      required
                      maxLength={250}
                      placeholder="গ্রাম/মহল্লা, থানা, জেলা"
                      value={patientAddress}
                      onChange={(e) => setPatientAddress(e.target.value)}
                      className="w-full h-10 px-3 rounded-md border border-[#C6CFE0] bg-white text-sm text-[#111B33] focus:border-[#1B3589]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="modal-ref"
                      className="block text-xs font-semibold text-[#111B33] mb-1"
                    >
                      Ref. / রেফারেন্স (ঐচ্ছিক)
                    </label>
                    <input
                      id="modal-ref"
                      type="text"
                      maxLength={120}
                      placeholder="রেফারেন্সকারীর নাম (যদি থাকে)"
                      value={referenceBy}
                      onChange={(e) => setReferenceBy(e.target.value)}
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
                    disabled={submitting}
                    className="w-full h-11 rounded-md bg-[#0B7A41] text-white text-sm font-semibold hover:bg-[#085E32] transition-colors disabled:opacity-60 cursor-pointer"
                  >
                    {submitting ? 'সিরিয়াল বুক হচ্ছে...' : 'সিরিয়াল নিশ্চিত করুন'}
                  </button>
                </form>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
