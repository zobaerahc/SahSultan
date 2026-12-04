import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import Database from 'better-sqlite3';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = path.resolve(__dirname, 'data');
const UPLOADS_DIR = path.resolve(DATA_DIR, 'uploads');
const DB_PATH = path.resolve(DATA_DIR, 'clinic.db');
const MAX_IMAGE_BYTES = 102400; // Strict 100 KB cap (100 * 1024)

fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// ============================================================================
// Database Schema
// ============================================================================
db.exec(`
  CREATE TABLE IF NOT EXISTS admin_credentials (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    username TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    salt TEXT NOT NULL,
    is_default INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    admin_id INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS site_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name_bn TEXT NOT NULL,
    name_en TEXT NOT NULL,
    diseases TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    sort_order INTEGER NOT NULL DEFAULT 0,
    deleted_at TEXT DEFAULT NULL
  );

  CREATE TABLE IF NOT EXISTS doctors (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name_bn TEXT NOT NULL,
    name_en TEXT NOT NULL,
    category_id INTEGER NOT NULL,
    degrees TEXT NOT NULL DEFAULT '',
    designation TEXT NOT NULL DEFAULT '',
    institution TEXT NOT NULL DEFAULT '',
    experience_years INTEGER NOT NULL DEFAULT 0,
    chamber_days TEXT NOT NULL DEFAULT '[]',
    visit_start TEXT NOT NULL DEFAULT '16:00',
    visit_end TEXT NOT NULL DEFAULT '20:00',
    visit_time_label TEXT NOT NULL DEFAULT '',
    room_no TEXT NOT NULL DEFAULT '',
    fee INTEGER NOT NULL DEFAULT 500,
    followup_fee INTEGER DEFAULT NULL,
    phone TEXT NOT NULL DEFAULT '',
    diseases_treated TEXT NOT NULL DEFAULT '',
    bio TEXT NOT NULL DEFAULT '',
    photo_url TEXT NOT NULL DEFAULT '',
    is_active INTEGER NOT NULL DEFAULT 1,
    deleted_at TEXT DEFAULT NULL,
    FOREIGN KEY (category_id) REFERENCES categories(id)
  );

  CREATE TABLE IF NOT EXISTS appointments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    serial_no INTEGER NOT NULL,
    doctor_id INTEGER NOT NULL,
    doctor_name_bn TEXT NOT NULL,
    doctor_name_en TEXT NOT NULL,
    doctor_degrees TEXT NOT NULL DEFAULT '',
    category_name_bn TEXT NOT NULL,
    category_name_en TEXT NOT NULL DEFAULT '',
    visit_time TEXT NOT NULL,
    room_no TEXT NOT NULL DEFAULT '',
    appointment_date TEXT NOT NULL,
    patient_name TEXT NOT NULL,
    patient_age TEXT NOT NULL,
    patient_address TEXT NOT NULL,
    patient_phone TEXT NOT NULL,
    reference_by TEXT NOT NULL DEFAULT '',
    disease_selected TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'confirmed',
    created_at TEXT NOT NULL,
    deleted_at TEXT DEFAULT NULL,
    FOREIGN KEY (doctor_id) REFERENCES doctors(id)
  );

  CREATE INDEX IF NOT EXISTS idx_appointments_date ON appointments(appointment_date);
  CREATE INDEX IF NOT EXISTS idx_appointments_doctor ON appointments(doctor_id);
  CREATE INDEX IF NOT EXISTS idx_doctors_category ON doctors(category_id);
`);

// Safe idempotent migration: add optional followup_fee (old patient visit fee)
const doctorColumns = db.prepare('PRAGMA table_info(doctors)').all() as Array<{ name: string }>;
if (!doctorColumns.some((col) => col.name === 'followup_fee')) {
  db.exec('ALTER TABLE doctors ADD COLUMN followup_fee INTEGER DEFAULT NULL;');
  const sampleFollowups: Array<[number, string]> = [
    [400, 'ডা. মোঃ রফিকুল ইসলাম'],
    [400, 'ডা. ফারজানা ইয়াসমিন'],
    [300, 'ডা. মোঃ মাহমুদুল হাসান'],
    [400, 'ডা. এ. কে. এম. সাইফুল্লাহ'],
    [500, 'ডা. মোঃ কামরুজ্জামান'],
  ];
  const backfillStmt = db.prepare(
    'UPDATE doctors SET followup_fee = ? WHERE name_bn = ? AND followup_fee IS NULL'
  );
  for (const [followupFee, nameBn] of sampleFollowups) {
    backfillStmt.run(followupFee, nameBn);
  }
}

// ============================================================================
// Password Hashing Helpers (scrypt + timingSafeEqual)
// ============================================================================
function hashPassword(password: string, salt?: string): { hash: string; salt: string } {
  const actualSalt = salt ?? crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, actualSalt, 64);
  return { hash: derived.toString('hex'), salt: actualSalt };
}

function verifyPassword(password: string, storedHash: string, salt: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(storedHash, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

// ============================================================================
// Default Seed Data (Official Pad Header: Shah Sultan (R.) Hospital)
// ============================================================================
const DEFAULT_SETTINGS: Record<string, string> = {
  site_name_bn: 'শাহ্ সুলতান (রঃ) হসপিটাল এন্ড ডায়াগনস্টিক সেন্টার',
  site_name_en: 'Shah Sultan (R.) Hospital & Diagnostic Center',
  nav_brand: 'শাহ্ সুলতান (রঃ) হসপিটাল',
  reg_codes: 'HSM03019, HSM83026',
  address: 'Hospital Road, Sherpur, Bogura.',
  serial_phone: '01709-068314',
  manager_phone: '01709068315',
  email: 'info@shahsultanhospital.com',
  pad_header_url: '/assets/aistudio/20261204_134245_068a0924.jpg',
  logo_url: '/assets/aistudio/FB_IMG_1796373610394_c4556f7c.jpg',
  hero_notice: 'সকল বিশেষজ্ঞ ডাক্তারের অনলাইন সিরিয়াল ২৪ ঘণ্টা চালু রয়েছে। জরুরি প্রয়োজনে কল করুন: 01709-068314',
  hero_subtitle: 'অভিজ্ঞ ও বিশেষজ্ঞ চিকিৎসকবৃন্দ, আধুনিক ডিজিটাল ডায়াগনস্টিক ল্যাব এবং বিশ্বস্ত রোগী সেবার নির্ভরযোগ্য প্রতিষ্ঠান।',
  opening_hours: 'প্রতিদিন সকাল ৮:০০ টা – রাত ১০:০০ টা (জরুরি বিভাগ ২৪ ঘণ্টা খোলা)',
  about_title: 'আমাদের সম্পর্কে',
  about_body:
    'শাহ্ সুলতান (রঃ) হসপিটাল এন্ড ডায়াগনস্টিক সেন্টার, শেরপুর, বগুড়ার অন্যতম আধুনিক ও নির্ভরযোগ্য বেসরকারি চিকিৎসাকেন্দ্র। সরকারি নিবন্ধিত (Reg. Code: HSM03019, HSM83026) এই প্রতিষ্ঠানে দেশের খ্যাতনামা মেডিকেল কলেজ ও হাসপাতালের অভিজ্ঞ বিশেষজ্ঞ চিকিৎসকবৃন্দ নিয়মিত চেম্বার করেন। স্বল্প খরচে নির্ভুল প্যাথলজি, আল্ট্রাসনোগ্রাম, ইসিজি, ডিজিটাল এক্স-রে ও জরুরি চিকিৎসাসেবা প্রদানই আমাদের প্রধান লক্ষ্য।',
  about_highlights: [
    '২৪ ঘণ্টা জরুরি চিকিৎসা ও অ্যাম্বুলেন্স সহায়তা',
    'অভিজ্ঞ ও স্নাতকোত্তর ডিগ্রিধারী বিশেষজ্ঞ চিকিৎসক প্যানেল',
    'আধুনিক ডিজিটাল ডায়াগনস্টিক, প্যাথলজি, ৪ডি আল্ট্রাসাউন্ড ও ইসিজি',
    'অনলাইন ও ফোনে সহজ সিরিয়াল বুকিং সুবিধা',
  ].join('\n'),
  footer_text: 'মানসম্মত স্বাস্থ্যসেবা ও নির্ভুল রোগ নির্ণয়ে শেরপুর, বগুড়ার মানুষের বিশ্বস্ত সঙ্গী।',
  footer_copyright: '© ২০২৬ শাহ্ সুলতান (রঃ) হসপিটাল এন্ড ডায়াগনস্টিক সেন্টার — সর্বস্বত্ব সংরক্ষিত।',
};

const ALLOWED_SETTING_KEYS = new Set(Object.keys(DEFAULT_SETTINGS));
const VALID_DAYS = new Set(['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri']);
const VALID_STATUSES = new Set(['pending', 'confirmed', 'completed', 'cancelled']);

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getTodayDayKey(): string {
  const jsDay = new Date().getDay();
  const map = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return map[jsDay] ?? 'Sat';
}

function seedIfEmpty(): void {
  const adminRow = db.prepare('SELECT id FROM admin_credentials WHERE id = 1').get();
  if (!adminRow) {
    const initialUser = process.env.ADMIN_USERNAME?.trim() || '1';
    const initialPass = process.env.ADMIN_PASSWORD?.trim() || '1';
    const isDefault = initialUser === '1' && initialPass === '1' ? 1 : 0;
    const { hash, salt } = hashPassword(initialPass);
    db.prepare(
      'INSERT INTO admin_credentials (id, username, password_hash, salt, is_default, updated_at) VALUES (1, ?, ?, ?, ?, ?)'
    ).run(initialUser, hash, salt, isDefault, new Date().toISOString());
  }

  const insertSetting = db.prepare(
    'INSERT OR IGNORE INTO site_settings (key, value) VALUES (?, ?)'
  );
  for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
    insertSetting.run(k, v);
  }
  // Ensure existing databases with empty logo_url receive the official hospital logo
  db.prepare("UPDATE site_settings SET value = ? WHERE key = 'logo_url' AND value = ''").run(
    DEFAULT_SETTINGS.logo_url
  );

  const catCount = (db.prepare('SELECT COUNT(*) as c FROM categories').get() as { c: number }).c;
  if (catCount === 0) {
    const seedCategories = [
      {
        name_bn: 'মেডিসিন ও হৃদরোগ',
        name_en: 'Medicine & Cardiology',
        diseases: 'জ্বর, টাইফয়েড, উচ্চ রক্তচাপ, বুকে ব্যথা, হৃদরোগ, গ্যাস্ট্রিক, শ্বাসকষ্ট, দুর্বলতা',
        description: 'সকল প্রকার সাধারণ ও জটিল মেডিসিন, উচ্চ রক্তচাপ, হৃদরোগ ও বক্ষব্যাধির বিশেষজ্ঞ চিকিৎসা।',
        sort_order: 1,
      },
      {
        name_bn: 'গাইনি ও প্রসূতি',
        name_en: 'Gynecology & Obstetrics',
        diseases: 'গর্ভবতী সেবা, সিজারিয়ান অপারেশন, বন্ধ্যাত্ব, অনিয়মিত মাসিক, স্ত্রীরোগ, জরায়ু টিউমার',
        description: 'মাতৃত্বকালীন চেকআপ, নিরাপদ প্রসব, বন্ধ্যাত্ব ও নারীস্বাস্থ্য বিষয়ক আধুনিক চিকিৎসা।',
        sort_order: 2,
      },
      {
        name_bn: 'শিশু ও নবজাতক রোগ',
        name_en: 'Pediatrics & Neonatology',
        diseases: 'শিশুর জ্বর, নিউমোনিয়া, সর্দি-কাশি, ডায়রিয়া, অপুষ্টি, নবজাতকের জন্ডিস, খিঁচুনি',
        description: 'নবজাতক ও শিশু-কিশোরদের সকল রোগের যত্নশীল চিকিৎসা ও পুষ্টি পরামর্শ।',
        sort_order: 3,
      },
      {
        name_bn: 'অর্থোপেডিকস ও ট্রমা',
        name_en: 'Orthopedics & Trauma',
        diseases: 'হাড় ভাঙা, কোমর ব্যথা, হাঁটু ব্যথা, বাত ব্যথা, মেরুদণ্ড ব্যথা, ঘাড় ব্যথা, দুর্ঘটনা',
        description: 'হাড়, জোড়া, মেরুদণ্ড, বাত ব্যথা ও দুর্ঘটনাজনিত আঘাতের আধুনিক চিকিৎসা ও সার্জারি।',
        sort_order: 4,
      },
      {
        name_bn: 'জেনারেল ও ল্যাপারোস্কপিক সার্জারি',
        name_en: 'General & Laparoscopic Surgery',
        diseases: 'পিত্তথলির পাথর, অ্যাপেন্ডিসাইটিস, হার্নিয়া, পাইলস, ফিস্টুলা, টিউমার, ফোঁড়া',
        description: 'পেট, পিত্তথলি, হার্নিয়া, পাইলস ও আধুনিক ল্যাপারোস্কপিক (পেট না কেটে) অপারেশন।',
        sort_order: 5,
      },
      {
        name_bn: 'নাক, কান ও গলা (ENT)',
        name_en: 'ENT Specialist',
        diseases: 'কান ব্যথা, কানে কম শোনা, টনসিল, সাইনোসাইটিস, নাকের পলিপাস, গলা ব্যথা, মাথা ঘোরা',
        description: 'নাক, কান, গলা ও থাইরয়েডের যাবতীয় রোগের এন্ডোস্কপিক পরীক্ষা ও চিকিৎসা।',
        sort_order: 6,
      },
      {
        name_bn: 'চর্ম, অ্যালার্জি ও যৌন',
        name_en: 'Dermatology & Venereology',
        diseases: 'চুলকানি, দাদ, একজিমা, অ্যালার্জি, ব্রণ, চুল পড়া, শ্বেতী রোগ, যৌন রোগ',
        description: 'ত্বক, নখ, চুল, অ্যালার্জি ও যৌন রোগের আধুনিক ও গোপনীয় চিকিৎসা।',
        sort_order: 7,
      },
      {
        name_bn: 'ডায়াবেটিস ও হরমোন',
        name_en: 'Diabetes & Endocrinology',
        diseases: 'ডায়াবেটিস, থাইরয়েড, হরমোন সমস্যা, স্থূলতা, ওজন বৃদ্ধি, গর্ভকালীন ডায়াবেটিস',
        description: 'ডায়াবেটিস নিয়ন্ত্রণ, থাইরয়েড ও হরমোনজনিত সমস্যার দীর্ঘমেয়াদি বিশেষজ্ঞ সেবা।',
        sort_order: 8,
      },
    ];

    const insertCat = db.prepare(
      'INSERT INTO categories (name_bn, name_en, diseases, description, sort_order) VALUES (?, ?, ?, ?, ?)'
    );
    const catIds: number[] = [];
    for (const c of seedCategories) {
      const info = insertCat.run(c.name_bn, c.name_en, c.diseases, c.description, c.sort_order);
      catIds.push(Number(info.lastInsertRowid));
    }

    const seedDoctors = [
      {
        name_bn: 'ডা. মোঃ রফিকুল ইসলাম',
        name_en: 'Dr. Md. Rafiqul Islam',
        category_id: catIds[0],
        degrees: 'MBBS, BCS (Health), FCPS (Medicine), MD (Cardiology)',
        designation: 'সহযোগী অধ্যাপক ও কনসালটেন্ট (মেডিসিন)',
        institution: 'শহীদ জিয়াউর রহমান মেডিকেল কলেজ হাসপাতাল, বগুড়া',
        experience_years: 14,
        chamber_days: ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
        visit_start: '16:00',
        visit_end: '20:30',
        visit_time_label: 'বিকাল ৪:০০ – রাত ৮:৩০',
        room_no: 'রুম ১০১ (নিচতলা)',
        fee: 600,
        followup_fee: 400 as number | null,
        phone: '01709-068314',
        diseases_treated: 'জ্বর, উচ্চ রক্তচাপ, হৃদরোগ, বুকে ব্যথা, গ্যাস্ট্রিক, শ্বাসকষ্ট, ডায়াবেটিস',
        bio: 'মেডিসিন ও হৃদরোগ চিকিৎসায় ১৪ বছরের অভিজ্ঞতা সম্পন্ন সিনিয়র কনসালটেন্ট। জটিল জ্বর, উচ্চ রক্তচাপ, বক্ষব্যাধি ও হৃদরোগীদের নিয়মিত চিকিৎসা প্রদান করেন।',
      },
      {
        name_bn: 'ডা. ফারজানা ইয়াসমিন',
        name_en: 'Dr. Farzana Yasmin',
        category_id: catIds[1],
        degrees: 'MBBS, FCPS (Gynae & Obs), CMU (Ultrasound)',
        designation: 'কনসালটেন্ট (গাইনি ও প্রসূতি বিদ্যা)',
        institution: 'শহীদ জিয়াউর রহমান মেডিকেল কলেজ হাসপাতাল, বগুড়া',
        experience_years: 11,
        chamber_days: ['Sat', 'Sun', 'Tue', 'Wed', 'Thu', 'Fri'],
        visit_start: '10:00',
        visit_end: '14:00',
        visit_time_label: 'সকাল ১০:০০ – দুপুর ২:০০',
        room_no: 'রুম ১০৩ (নিচতলা)',
        fee: 600,
        followup_fee: 400 as number | null,
        phone: '01709-068314',
        diseases_treated: 'গর্ভবতী সেবা, নরমাল ও সিজারিয়ান ডেলিভারি, বন্ধ্যাত্ব, অনিয়মিত মাসিক, জরায়ু টিউমার',
        bio: 'প্রসূতি, স্ত্রীরোগ ও বন্ধ্যাত্ব বিশেষজ্ঞ ও সার্জন। গর্ভকালীন নিয়মিত চেকআপ এবং নিরাপদ প্রসব সেবায় অভিজ্ঞ।',
      },
      {
        name_bn: 'ডা. মোঃ মাহমুদুল হাসান',
        name_en: 'Dr. Md. Mahmudul Hasan',
        category_id: catIds[2],
        degrees: 'MBBS, DCH, FCPS (Pediatrics)',
        designation: 'জুনিয়র কনসালটেন্ট (শিশু বিভাগ)',
        institution: '২৫০ শয্যা বিশিষ্ট মোহাম্মদ আলী হাসপাতাল, বগুড়া',
        experience_years: 9,
        chamber_days: ['Sat', 'Mon', 'Tue', 'Thu', 'Fri'],
        visit_start: '15:30',
        visit_end: '19:30',
        visit_time_label: 'বিকাল ৩:৩০ – সন্ধ্যা ৭:৩০',
        room_no: 'রুম ১০৫ (নিচতলা)',
        fee: 500,
        followup_fee: 300 as number | null,
        phone: '01709-068314',
        diseases_treated: 'শিশুর জ্বর, নিউমোনিয়া, সর্দি-কাশি, ডায়রিয়া, নবজাতকের জন্ডিস, অপুষ্টি',
        bio: 'নবজাতক ও শিশু রোগ বিশেষজ্ঞ। শিশুদের শ্বাসকষ্ট, নিউমোনিয়া, পুষ্টি ও বিকাশজনিত সমস্যার যত্নশীল চিকিৎসা করেন।',
      },
      {
        name_bn: 'ডা. এ. কে. এম. সাইফুল্লাহ',
        name_en: 'Dr. A. K. M. Saifullah',
        category_id: catIds[3],
        degrees: 'MBBS, BCS (Health), D-Ortho (NITOR)',
        designation: 'কনসালটেন্ট (অর্থোপেডিকস ও ট্রমা সার্জারি)',
        institution: 'শহীদ জিয়াউর রহমান মেডিকেল কলেজ হাসপাতাল, বগুড়া',
        experience_years: 12,
        chamber_days: ['Sun', 'Mon', 'Wed', 'Thu', 'Fri'],
        visit_start: '16:30',
        visit_end: '20:30',
        visit_time_label: 'বিকাল ৪:৩০ – রাত ৮:৩০',
        room_no: 'রুম ২০২ (২য় তলা)',
        fee: 600,
        followup_fee: 400 as number | null,
        phone: '01709-068314',
        diseases_treated: 'হাড় ভাঙা, কোমর ব্যথা, হাঁটু ব্যথা, বাত ব্যথা, মেরুদণ্ড ব্যথা, দুর্ঘটনা',
        bio: 'হাড় ভাঙা, পঙ্গু, বাত-ব্যথা ও মেরুদণ্ড রোগের অভিজ্ঞ সার্জন। আধুনিক প্লাস্টার ও ট্রমা সার্জারিতে দক্ষ।',
      },
      {
        name_bn: 'ডা. মোঃ কামরুজ্জামান',
        name_en: 'Dr. Md. Kamruzzaman',
        category_id: catIds[4],
        degrees: 'MBBS, BCS (Health), FCPS (Surgery), FACS',
        designation: 'সহকারী অধ্যাপক (সার্জারি বিভাগ)',
        institution: 'শহীদ জিয়াউর রহমান মেডিকেল কলেজ হাসপাতাল, বগুড়া',
        experience_years: 13,
        chamber_days: ['Sat', 'Mon', 'Wed', 'Fri'],
        visit_start: '17:00',
        visit_end: '21:00',
        visit_time_label: 'বিকাল ৫:০০ – রাত ৯:০০',
        room_no: 'রুম ২০৪ (২য় তলা)',
        fee: 700,
        followup_fee: 500 as number | null,
        phone: '01709-068314',
        diseases_treated: 'পিত্তথলির পাথর, অ্যাপেন্ডিসাইটিস, হার্নিয়া, পাইলস, ফিস্টুলা, টিউমার',
        bio: 'জেনারেল, কলোরেক্টাল ও ল্যাপারোস্কপিক সার্জারি বিশেষজ্ঞ। পিত্তথলি, হার্নিয়া ও অ্যাপেন্ডিসাইটিসের আধুনিক অপারেশন করে থাকেন।',
      },
      {
        name_bn: 'ডা. নুসরাত জাহান তৃষা',
        name_en: 'Dr. Nusrat Jahan Trisha',
        category_id: catIds[6],
        degrees: 'MBBS, DDV (BSMMU)',
        designation: 'চর্ম, অ্যালার্জি ও যৌন রোগ বিশেষজ্ঞ',
        institution: 'বগুড়া সদর ও শেরপুর কনসালটেশন সেন্টার',
        experience_years: 8,
        chamber_days: ['Sat', 'Sun', 'Tue', 'Thu', 'Fri'],
        visit_start: '11:00',
        visit_end: '15:00',
        visit_time_label: 'সকাল ১১:০০ – দুপুর ৩:০০',
        room_no: 'রুম ২০৬ (২য় তলা)',
        fee: 500,
        followup_fee: null as number | null,
        phone: '01709-068314',
        diseases_treated: 'চুলকানি, দাদ, একজিমা, অ্যালার্জি, ব্রণ, চুল পড়া, শ্বেতী রোগ, যৌন রোগ',
        bio: 'ত্বক, চুল, নখ ও অ্যালার্জিজনিত জটিল সমস্যার আধুনিক ও প্রমাণভিত্তিক চিকিৎসক।',
      },
      {
        name_bn: 'ডা. মোঃ তানভীর আহমেদ',
        name_en: 'Dr. Md. Tanvir Ahmed',
        category_id: catIds[5],
        degrees: 'MBBS, DLO (BSMMU), MS (ENT)',
        designation: 'নাক, কান, গলা ও হেড-নেক সার্জন',
        institution: 'শহীদ জিয়াউর রহমান মেডিকেল কলেজ হাসপাতাল, বগুড়া',
        experience_years: 10,
        chamber_days: ['Sat', 'Sun', 'Mon', 'Wed', 'Thu'],
        visit_start: '16:00',
        visit_end: '19:30',
        visit_time_label: 'বিকাল ৪:০০ – সন্ধ্যা ৭:৩০',
        room_no: 'রুম ২০৮ (২য় তলা)',
        fee: 550,
        followup_fee: null as number | null,
        phone: '01709-068314',
        diseases_treated: 'কান ব্যথা, কানে কম শোনা, টনসিল, সাইনোসাইটিস, নাকের পলিপাস, গলা ব্যথা',
        bio: 'টনসিল, নাকের পলিপাস, সাইনোসাইটিস ও কানের পর্দার অপারেশনে বিশেষ প্রশিক্ষণপ্রাপ্ত।',
      },
      {
        name_bn: 'ডা. মোঃ আশরাফুল আলম',
        name_en: 'Dr. Md. Ashraful Alam',
        category_id: catIds[7],
        degrees: 'MBBS, CCD (BIRDEM), DEM (Endocrinology)',
        designation: 'ডায়াবেটিস, থাইরয়েড ও হরমোন বিশেষজ্ঞ',
        institution: 'বগুড়া ডায়াবেটিক ও জেনারেল হাসপাতাল',
        experience_years: 11,
        chamber_days: ['Sat', 'Sun', 'Tue', 'Wed', 'Fri'],
        visit_start: '09:30',
        visit_end: '13:30',
        visit_time_label: 'সকাল ৯:৩০ – দুপুর ১:৩০',
        room_no: 'রুম ১০২ (নিচতলা)',
        fee: 500,
        followup_fee: null as number | null,
        phone: '01709-068314',
        diseases_treated: 'ডায়াবেটিস, থাইরয়েড, হরমোন সমস্যা, স্থূলতা, গর্ভকালীন ডায়াবেটিস',
        bio: 'বারডেম প্রশিক্ষিত ডায়াবেটিস ও থাইরয়েড বিশেষজ্ঞ। খাদ্যাভ্যাস ও আধুনিক ওষুধের মাধ্যমে দীর্ঘমেয়াদি সুস্থতায় পরামর্শ দেন।',
      },
    ];

    const insertDoc = db.prepare(`
      INSERT INTO doctors (
        name_bn, name_en, category_id, degrees, designation, institution,
        experience_years, chamber_days, visit_start, visit_end, visit_time_label,
        room_no, fee, followup_fee, phone, diseases_treated, bio, photo_url, is_active
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', 1)
    `);
    const docIds: number[] = [];
    for (const d of seedDoctors) {
      const info = insertDoc.run(
        d.name_bn,
        d.name_en,
        d.category_id,
        d.degrees,
        d.designation,
        d.institution,
        d.experience_years,
        JSON.stringify(d.chamber_days),
        d.visit_start,
        d.visit_end,
        d.visit_time_label,
        d.room_no,
        d.fee,
        d.followup_fee,
        d.phone,
        d.diseases_treated,
        d.bio
      );
      docIds.push(Number(info.lastInsertRowid));
    }

    // Seed sample appointments for today so admin reports/print/PDF work immediately
    const today = getTodayIso();
    const nowIso = new Date().toISOString();
    const insertAppt = db.prepare(`
      INSERT INTO appointments (
        serial_no, doctor_id, doctor_name_bn, doctor_name_en, doctor_degrees,
        category_name_bn, category_name_en, visit_time, room_no, appointment_date,
        patient_name, patient_age, patient_address, patient_phone, reference_by,
        disease_selected, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const samples = [
      {
        serial: 1,
        docIdx: 0,
        catIdx: 0,
        name: 'মোঃ আব্দুল করিম',
        age: '52',
        address: 'শেরপুর বাসস্ট্যান্ড, বগুড়া',
        phone: '01712-345678',
        ref: 'হাজী সেলিম',
        disease: 'উচ্চ রক্তচাপ ও বুকে ব্যথা',
        status: 'confirmed',
      },
      {
        serial: 2,
        docIdx: 0,
        catIdx: 0,
        name: 'মোছাঃ রাহেলা বেগম',
        age: '44',
        address: 'ধুনট মোড়, শেরপুর, বগুড়া',
        phone: '01819-223344',
        ref: 'সরাসরি',
        disease: 'জ্বর ও দুর্বলতা',
        status: 'pending',
      },
      {
        serial: 1,
        docIdx: 1,
        catIdx: 1,
        name: 'সুমাইয়া আক্তার',
        age: '26',
        address: 'কলেজ রোড, শেরপুর, বগুড়া',
        phone: '01755-889900',
        ref: 'ডা. রেফার্ড',
        disease: 'গর্ভবতী সেবা',
        status: 'confirmed',
      },
      {
        serial: 1,
        docIdx: 2,
        catIdx: 2,
        name: 'তাওহীদ ইসলাম (শিশু)',
        age: '4',
        address: 'মির্জাপুর, শেরপুর, বগুড়া',
        phone: '01911-667788',
        ref: 'পল্লী চিকিৎসক রফিক',
        disease: 'সর্দি-কাশি ও জ্বর',
        status: 'completed',
      },
      {
        serial: 1,
        docIdx: 3,
        catIdx: 3,
        name: 'মোঃ জহুরুল হক',
        age: '58',
        address: 'চান্দাইকোনা, রায়গঞ্জ, সিরাজগঞ্জ',
        phone: '01721-445566',
        ref: 'ম্যানেজার',
        disease: 'হাঁটু ও কোমর ব্যথা',
        status: 'confirmed',
      },
    ];

    for (const s of samples) {
      const doc = seedDoctors[s.docIdx];
      const cat = seedCategories[s.catIdx];
      insertAppt.run(
        s.serial,
        docIds[s.docIdx],
        doc.name_bn,
        doc.name_en,
        doc.degrees,
        cat.name_bn,
        cat.name_en,
        doc.visit_time_label,
        doc.room_no,
        today,
        s.name,
        s.age,
        s.address,
        s.phone,
        s.ref,
        s.disease,
        s.status,
        nowIso
      );
    }
  }
}

seedIfEmpty();

// ============================================================================
// Helpers
// ============================================================================
function getSettingsMap(): Record<string, string> {
  const rows = db.prepare('SELECT key, value FROM site_settings').all() as Array<{
    key: string;
    value: string;
  }>;
  const map: Record<string, string> = { ...DEFAULT_SETTINGS };
  for (const r of rows) {
    map[r.key] = r.value;
  }
  return map;
}

function hydrateDoctor(row: Record<string, unknown>) {
  let days: string[] = [];
  try {
    const parsed = JSON.parse(String(row.chamber_days || '[]'));
    if (Array.isArray(parsed)) {
      days = parsed.filter((d) => typeof d === 'string' && VALID_DAYS.has(d));
    }
  } catch {
    days = [];
  }
  return {
    ...row,
    followup_fee:
      typeof row.followup_fee === 'number' && Number.isFinite(row.followup_fee) && row.followup_fee > 0
        ? Math.round(row.followup_fee)
        : null,
    chamber_days: days,
    is_active: Boolean(row.is_active),
  };
}

function cleanStr(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function parseOptionalFee(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'string' && val.trim() === '') return null;
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.min(50000, Math.round(n));
}

function isSafeImageUrl(url: string): boolean {
  if (!url) return true;
  if (url.startsWith('/assets/') || url.startsWith('/uploads/')) {
    return !url.includes('..');
  }
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function detectImageType(buf: Buffer): { mime: string; ext: string } | null {
  if (buf.length < 12) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { mime: 'image/jpeg', ext: '.jpg' };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { mime: 'image/png', ext: '.png' };
  }
  // WEBP: RIFF....WEBP
  if (
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return { mime: 'image/webp', ext: '.webp' };
  }
  return null;
}

// Simple per-IP login rate limiter
const loginAttempts = new Map<string, { count: number; resetAt: number }>();
function checkLoginRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || now > entry.resetAt) {
    loginAttempts.set(ip, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (entry.count >= 20) return false;
  entry.count += 1;
  return true;
}

// ============================================================================
// Express App
// ============================================================================
const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '512kb' }));

// Security headers (iframe-compatible)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Safe uploaded media endpoint
app.get('/uploads/:filename', (req: Request, res: Response) => {
  const filename = String(req.params.filename || '');
  if (!/^[a-f0-9-]+\.(jpg|jpeg|png|webp)$/.test(filename)) {
    res.status(400).json({ error: 'Invalid filename' });
    return;
  }
  const resolved = path.resolve(UPLOADS_DIR, filename);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolved)) {
    res.status(404).json({ error: 'File not found' });
    return;
  }
  const ext = path.extname(filename).toLowerCase();
  const contentType =
    ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
  res.setHeader('Content-Type', contentType);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'public, max-age=604800');
  fs.createReadStream(resolved).pipe(res);
});

// Admin auth middleware (Bearer token in memory on client)
function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'অনুগ্রহ করে এডমিন অ্যাকাউন্টে লগইন করুন।' });
    return;
  }
  const token = authHeader.slice(7).trim();
  if (!token || token.length > 128) {
    res.status(401).json({ error: 'অবৈধ সেশন টোকেন।' });
    return;
  }
  const now = Date.now();
  const session = db
    .prepare('SELECT token, admin_id, expires_at FROM sessions WHERE token = ?')
    .get(token) as { token: string; admin_id: number; expires_at: number } | undefined;

  if (!session || session.expires_at < now) {
    if (session) {
      db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    }
    res.status(401).json({ error: 'সেশনের মেয়াদ শেষ হয়েছে। পুনরায় লগইন করুন।' });
    return;
  }
  next();
}

// ============================================================================
// Public API Routes
// ============================================================================
app.get('/api/bootstrap', (_req: Request, res: Response) => {
  const settings = getSettingsMap();
  const categories = db
    .prepare(
      'SELECT * FROM categories WHERE deleted_at IS NULL ORDER BY sort_order ASC, id ASC'
    )
    .all();
  const rawDoctors = db
    .prepare(`
      SELECT d.*, c.name_bn as category_name_bn, c.name_en as category_name_en
      FROM doctors d
      LEFT JOIN categories c ON c.id = d.category_id
      WHERE d.deleted_at IS NULL
      ORDER BY d.id ASC
    `)
    .all() as Array<Record<string, unknown>>;

  res.json({
    settings,
    categories,
    doctors: rawDoctors.map(hydrateDoctor),
    today: getTodayIso(),
    todayDayKey: getTodayDayKey(),
  });
});

app.post('/api/appointments', (req: Request, res: Response) => {
  const body = req.body ?? {};
  const doctorId = Number(body.doctor_id);
  const appointmentDate = cleanStr(body.appointment_date, 20);
  const patientName = cleanStr(body.patient_name, 120);
  const patientAge = cleanStr(String(body.patient_age ?? ''), 20);
  const patientAddress = cleanStr(body.patient_address, 250);
  const patientPhone = cleanStr(body.patient_phone, 30);
  const referenceBy = cleanStr(body.reference_by, 120);
  const diseaseSelected = cleanStr(body.disease_selected, 150);

  if (!Number.isInteger(doctorId) || doctorId <= 0) {
    res.status(400).json({ error: 'সঠিক ডাক্তার নির্বাচন করুন।' });
    return;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(appointmentDate)) {
    res.status(400).json({ error: 'সঠিক তারিখ নির্বাচন করুন (YYYY-MM-DD)।' });
    return;
  }
  if (patientName.length < 2) {
    res.status(400).json({ error: 'রোগীর নাম লিখুন।' });
    return;
  }
  if (!patientAge) {
    res.status(400).json({ error: 'রোগীর বয়স লিখুন।' });
    return;
  }
  if (patientPhone.replace(/[^0-9+]/g, '').length < 6) {
    res.status(400).json({ error: 'সঠিক মোবাইল নাম্বার লিখুন।' });
    return;
  }
  if (patientAddress.length < 2) {
    res.status(400).json({ error: 'রোগীর ঠিকানা লিখুন।' });
    return;
  }

  const doctor = db
    .prepare(`
      SELECT d.*, c.name_bn as category_name_bn, c.name_en as category_name_en
      FROM doctors d
      LEFT JOIN categories c ON c.id = d.category_id
      WHERE d.id = ? AND d.deleted_at IS NULL
    `)
    .get(doctorId) as Record<string, unknown> | undefined;

  if (!doctor) {
    res.status(404).json({ error: 'নির্বাচিত ডাক্তারকে খুঁজে পাওয়া যায়নি।' });
    return;
  }

  const createTx = db.transaction(() => {
    const maxRow = db
      .prepare(
        'SELECT COALESCE(MAX(serial_no), 0) as max_serial FROM appointments WHERE doctor_id = ? AND appointment_date = ? AND deleted_at IS NULL'
      )
      .get(doctorId, appointmentDate) as { max_serial: number };

    const nextSerial = (maxRow?.max_serial ?? 0) + 1;
    const visitTime =
      String(doctor.visit_time_label || '').trim() ||
      `${doctor.visit_start} - ${doctor.visit_end}`;
    const createdAt = new Date().toISOString();

    const info = db
      .prepare(`
        INSERT INTO appointments (
          serial_no, doctor_id, doctor_name_bn, doctor_name_en, doctor_degrees,
          category_name_bn, category_name_en, visit_time, room_no, appointment_date,
          patient_name, patient_age, patient_address, patient_phone, reference_by,
          disease_selected, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'confirmed', ?)
      `)
      .run(
        nextSerial,
        doctorId,
        String(doctor.name_bn),
        String(doctor.name_en),
        String(doctor.degrees || ''),
        String(doctor.category_name_bn || ''),
        String(doctor.category_name_en || ''),
        visitTime,
        String(doctor.room_no || ''),
        appointmentDate,
        patientName,
        patientAge,
        patientAddress,
        patientPhone,
        referenceBy,
        diseaseSelected,
        createdAt
      );

    return db
      .prepare('SELECT * FROM appointments WHERE id = ?')
      .get(info.lastInsertRowid);
  });

  const appointment = createTx();
  res.status(201).json({
    appointment,
    message: 'আপনার সিরিয়াল সফলভাবে বুকিং সম্পন্ন হয়েছে।',
  });
});

// ============================================================================
// Auth Routes
// ============================================================================
app.post('/api/auth/login', (req: Request, res: Response) => {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  if (!checkLoginRateLimit(ip)) {
    res.status(429).json({ error: 'অতিরিক্ত চেষ্টা করা হয়েছে। ১ মিনিট পর আবার চেষ্টা করুন।' });
    return;
  }

  const username = cleanStr(String(req.body?.username ?? ''), 64);
  const password = String(req.body?.password ?? '');
  if (!username || !password) {
    res.status(400).json({ error: 'লগইন আইডি এবং পাসওয়ার্ড দিন।' });
    return;
  }

  const admin = db
    .prepare('SELECT id, username, password_hash, salt, is_default FROM admin_credentials WHERE id = 1')
    .get() as
    | { id: number; username: string; password_hash: string; salt: string; is_default: number }
    | undefined;

  if (!admin || admin.username !== username || !verifyPassword(password, admin.password_hash, admin.salt)) {
    res.status(401).json({ error: 'ভুল লগইন আইডি অথবা পাসওয়ার্ড।' });
    return;
  }

  // Prune expired sessions opportunistically
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now());

  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = Date.now() + 24 * 60 * 60 * 1000;
  db.prepare(
    'INSERT INTO sessions (token, admin_id, expires_at, created_at) VALUES (?, ?, ?, ?)'
  ).run(token, admin.id, expiresAt, new Date().toISOString());

  res.json({
    token,
    username: admin.username,
    isDefaultPassword: Boolean(admin.is_default),
  });
});

app.post('/api/auth/logout', requireAdmin, (req: Request, res: Response) => {
  const token = (req.headers.authorization || '').slice(7).trim();
  db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
  res.json({ ok: true });
});

app.post('/api/auth/change-password', requireAdmin, (req: Request, res: Response) => {
  const currentPassword = String(req.body?.currentPassword ?? '');
  const newPassword = String(req.body?.newPassword ?? '');
  const newUsername = cleanStr(String(req.body?.newUsername ?? ''), 64);

  if (!currentPassword || !newPassword) {
    res.status(400).json({ error: 'বর্তমান পাসওয়ার্ড ও নতুন পাসওয়ার্ড উভয়ই দিতে হবে।' });
    return;
  }
  if (newPassword.length < 4 || newPassword.length > 128) {
    res.status(400).json({ error: 'নতুন পাসওয়ার্ড কমপক্ষে ৪ অক্ষরের হতে হবে।' });
    return;
  }

  const admin = db
    .prepare('SELECT id, username, password_hash, salt FROM admin_credentials WHERE id = 1')
    .get() as { id: number; username: string; password_hash: string; salt: string } | undefined;

  if (!admin || !verifyPassword(currentPassword, admin.password_hash, admin.salt)) {
    res.status(400).json({ error: 'বর্তমান (Current) পাসওয়ার্ড সঠিক নয়।' });
    return;
  }

  const targetUsername = newUsername || admin.username;
  const { hash, salt } = hashPassword(newPassword);
  db.prepare(
    'UPDATE admin_credentials SET username = ?, password_hash = ?, salt = ?, is_default = 0, updated_at = ? WHERE id = 1'
  ).run(targetUsername, hash, salt, new Date().toISOString());

  // Invalidate other sessions except the current one
  const currentToken = (req.headers.authorization || '').slice(7).trim();
  db.prepare('DELETE FROM sessions WHERE token != ?').run(currentToken);

  res.json({
    ok: true,
    username: targetUsername,
    message: 'পাসওয়ার্ড সফলভাবে পরিবর্তন করা হয়েছে।',
  });
});

// ============================================================================
// Admin Image Upload (Strict <= 100KB & Magic-Byte Validation)
// ============================================================================
app.post('/api/upload', requireAdmin, (req: Request, res: Response) => {
  const dataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl : '';
  const match = dataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    res.status(400).json({ error: 'অবৈধ ছবির ফরম্যাট। JPG, PNG অথবা WebP আপলোড করুন।' });
    return;
  }

  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length === 0) {
    res.status(400).json({ error: 'খালি ফাইল আপলোড করা যাবে না।' });
    return;
  }
  if (buffer.length > MAX_IMAGE_BYTES) {
    res.status(413).json({
      error: `ছবির সাইজ 100KB এর বেশি (${Math.round(buffer.length / 1024)}KB)। অনুগ্রহ করে 100KB এর নিচে কম্প্রেস করুন।`,
    });
    return;
  }

  const detected = detectImageType(buffer);
  if (!detected) {
    res.status(400).json({ error: 'ফাইলটি বৈধ ছবি হিসেবে যাচাই করা যায়নি।' });
    return;
  }

  const filename = `${crypto.randomUUID()}${detected.ext}`;
  const dest = path.resolve(UPLOADS_DIR, filename);
  if (!dest.startsWith(UPLOADS_DIR + path.sep)) {
    res.status(400).json({ error: 'Invalid upload destination.' });
    return;
  }

  fs.writeFileSync(dest, buffer);
  res.status(201).json({
    url: `/uploads/${filename}`,
    bytes: buffer.length,
  });
});

// ============================================================================
// Admin Appointments Routes
// ============================================================================
app.get('/api/admin/appointments', requireAdmin, (req: Request, res: Response) => {
  const date = cleanStr(req.query.date, 20);
  const dateFrom = cleanStr(req.query.dateFrom, 20);
  const dateTo = cleanStr(req.query.dateTo, 20);
  const doctorId = cleanStr(req.query.doctorId, 20);
  const status = cleanStr(req.query.status, 20);
  const search = cleanStr(req.query.search, 120);

  const clauses: string[] = ['deleted_at IS NULL'];
  const params: Array<string | number> = [];

  if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
    clauses.push('appointment_date = ?');
    params.push(date);
  } else {
    if (dateFrom && /^\d{4}-\d{2}-\d{2}$/.test(dateFrom)) {
      clauses.push('appointment_date >= ?');
      params.push(dateFrom);
    }
    if (dateTo && /^\d{4}-\d{2}-\d{2}$/.test(dateTo)) {
      clauses.push('appointment_date <= ?');
      params.push(dateTo);
    }
  }

  if (doctorId && /^\d+$/.test(doctorId)) {
    clauses.push('doctor_id = ?');
    params.push(Number(doctorId));
  }

  if (status && VALID_STATUSES.has(status)) {
    clauses.push('status = ?');
    params.push(status);
  }

  if (search) {
    const like = `%${search}%`;
    clauses.push(
      '(patient_name LIKE ? OR patient_phone LIKE ? OR patient_address LIKE ? OR doctor_name_bn LIKE ? OR doctor_name_en LIKE ? OR reference_by LIKE ?)'
    );
    params.push(like, like, like, like, like, like);
  }

  const sql = `
    SELECT * FROM appointments
    WHERE ${clauses.join(' AND ')}
    ORDER BY appointment_date DESC, doctor_id ASC, serial_no ASC
  `;
  const appointments = db.prepare(sql).all(...params);
  res.json({ appointments, total: appointments.length });
});

app.patch('/api/admin/appointments/:id', requireAdmin, (req: Request, res: Response) => {
  const id = Number(req.params.id);
  const status = cleanStr(req.body?.status, 20);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid appointment ID' });
    return;
  }
  if (!VALID_STATUSES.has(status)) {
    res.status(400).json({ error: 'Invalid status' });
    return;
  }
  const info = db
    .prepare('UPDATE appointments SET status = ? WHERE id = ? AND deleted_at IS NULL')
    .run(status, id);
  if (info.changes === 0) {
    res.status(404).json({ error: 'অ্যাপয়েন্টমেন্ট পাওয়া যায়নি।' });
    return;
  }
  const appointment = db.prepare('SELECT * FROM appointments WHERE id = ?').get(id);
  res.json({ appointment });
});

app.delete('/api/admin/appointments/:id', requireAdmin, (req: Request, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid ID' });
    return;
  }
  db.prepare('UPDATE appointments SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL').run(
    new Date().toISOString(),
    id
  );
  res.json({ ok: true });
});

// ============================================================================
// Admin Doctors Routes
// ============================================================================
app.post('/api/admin/doctors', requireAdmin, (req: Request, res: Response) => {
  const b = req.body ?? {};
  const nameBn = cleanStr(b.name_bn, 120);
  const nameEn = cleanStr(b.name_en, 120);
  const categoryId = Number(b.category_id);
  const degrees = cleanStr(b.degrees, 250);
  const designation = cleanStr(b.designation, 200);
  const institution = cleanStr(b.institution, 200);
  const experienceYears = Math.max(0, Math.min(80, Math.round(Number(b.experience_years) || 0)));
  const chamberDays = Array.isArray(b.chamber_days)
    ? b.chamber_days.filter((d: unknown) => typeof d === 'string' && VALID_DAYS.has(d))
    : [];
  const visitStart = cleanStr(b.visit_start, 10) || '16:00';
  const visitEnd = cleanStr(b.visit_end, 10) || '20:00';
  const visitTimeLabel = cleanStr(b.visit_time_label, 120);
  const roomNo = cleanStr(b.room_no, 80);
  const fee = Math.max(
    0,
    Math.min(
      50000,
      Math.round(
        b.fee !== undefined && b.fee !== null && String(b.fee).trim() !== '' && Number.isFinite(Number(b.fee))
          ? Number(b.fee)
          : 500
      )
    )
  );
  const followupFee = parseOptionalFee(b.followup_fee);
  const phone = cleanStr(b.phone, 40);
  const diseasesTreated = cleanStr(b.diseases_treated, 500);
  const bio = cleanStr(b.bio, 1200);
  const photoUrl = cleanStr(b.photo_url, 300);
  const isActive = b.is_active === false ? 0 : 1;

  if (!nameBn && !nameEn) {
    res.status(400).json({ error: 'ডাক্তারের নাম লিখুন।' });
    return;
  }
  if (!Number.isInteger(categoryId) || categoryId <= 0) {
    res.status(400).json({ error: 'বিভাগ (Category) নির্বাচন করুন।' });
    return;
  }
  if (!isSafeImageUrl(photoUrl)) {
    res.status(400).json({ error: 'অবৈধ ছবির লিংক।' });
    return;
  }

  const catExists = db
    .prepare('SELECT id FROM categories WHERE id = ? AND deleted_at IS NULL')
    .get(categoryId);
  if (!catExists) {
    res.status(404).json({ error: 'নির্বাচিত বিভাগ পাওয়া যায়নি।' });
    return;
  }

  const info = db
    .prepare(`
      INSERT INTO doctors (
        name_bn, name_en, category_id, degrees, designation, institution,
        experience_years, chamber_days, visit_start, visit_end, visit_time_label,
        room_no, fee, followup_fee, phone, diseases_treated, bio, photo_url, is_active
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      nameBn || nameEn,
      nameEn || nameBn,
      categoryId,
      degrees,
      designation,
      institution,
      experienceYears,
      JSON.stringify(chamberDays),
      visitStart,
      visitEnd,
      visitTimeLabel,
      roomNo,
      fee,
      followupFee,
      phone,
      diseasesTreated,
      bio,
      photoUrl,
      isActive
    );

  const row = db
    .prepare(`
      SELECT d.*, c.name_bn as category_name_bn, c.name_en as category_name_en
      FROM doctors d LEFT JOIN categories c ON c.id = d.category_id
      WHERE d.id = ?
    `)
    .get(info.lastInsertRowid) as Record<string, unknown>;

  res.status(201).json({ doctor: hydrateDoctor(row) });
});

app.put('/api/admin/doctors/:id', requireAdmin, (req: Request, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid doctor ID' });
    return;
  }

  const existing = db
    .prepare('SELECT * FROM doctors WHERE id = ? AND deleted_at IS NULL')
    .get(id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'ডাক্তার খুঁজে পাওয়া যায়নি।' });
    return;
  }

  const b = req.body ?? {};
  const nameBn = b.name_bn !== undefined ? cleanStr(b.name_bn, 120) : String(existing.name_bn);
  const nameEn = b.name_en !== undefined ? cleanStr(b.name_en, 120) : String(existing.name_en);
  const categoryId = b.category_id !== undefined ? Number(b.category_id) : Number(existing.category_id);
  const degrees = b.degrees !== undefined ? cleanStr(b.degrees, 250) : String(existing.degrees);
  const designation = b.designation !== undefined ? cleanStr(b.designation, 200) : String(existing.designation);
  const institution = b.institution !== undefined ? cleanStr(b.institution, 200) : String(existing.institution);
  const experienceYears =
    b.experience_years !== undefined
      ? Math.max(0, Math.min(80, Math.round(Number(b.experience_years) || 0)))
      : Number(existing.experience_years);
  const chamberDays = Array.isArray(b.chamber_days)
    ? JSON.stringify(b.chamber_days.filter((d: unknown) => typeof d === 'string' && VALID_DAYS.has(d)))
    : String(existing.chamber_days);
  const visitStart = b.visit_start !== undefined ? cleanStr(b.visit_start, 10) : String(existing.visit_start);
  const visitEnd = b.visit_end !== undefined ? cleanStr(b.visit_end, 10) : String(existing.visit_end);
  const visitTimeLabel =
    b.visit_time_label !== undefined ? cleanStr(b.visit_time_label, 120) : String(existing.visit_time_label);
  const roomNo = b.room_no !== undefined ? cleanStr(b.room_no, 80) : String(existing.room_no);
  const fee =
    b.fee !== undefined ? Math.max(0, Math.min(50000, Math.round(Number(b.fee) || 0))) : Number(existing.fee);
  const followupFee =
    b.followup_fee !== undefined ? parseOptionalFee(b.followup_fee) : parseOptionalFee(existing.followup_fee);
  const phone = b.phone !== undefined ? cleanStr(b.phone, 40) : String(existing.phone);
  const diseasesTreated =
    b.diseases_treated !== undefined ? cleanStr(b.diseases_treated, 500) : String(existing.diseases_treated);
  const bio = b.bio !== undefined ? cleanStr(b.bio, 1200) : String(existing.bio);
  const photoUrl = b.photo_url !== undefined ? cleanStr(b.photo_url, 300) : String(existing.photo_url);
  const isActive = b.is_active !== undefined ? (b.is_active ? 1 : 0) : Number(existing.is_active);

  if (!isSafeImageUrl(photoUrl)) {
    res.status(400).json({ error: 'অবৈধ ছবির লিংক।' });
    return;
  }

  db.prepare(`
    UPDATE doctors SET
      name_bn = ?, name_en = ?, category_id = ?, degrees = ?, designation = ?,
      institution = ?, experience_years = ?, chamber_days = ?, visit_start = ?,
      visit_end = ?, visit_time_label = ?, room_no = ?, fee = ?, followup_fee = ?, phone = ?,
      diseases_treated = ?, bio = ?, photo_url = ?, is_active = ?
    WHERE id = ?
  `).run(
    nameBn || nameEn,
    nameEn || nameBn,
    categoryId,
    degrees,
    designation,
    institution,
    experienceYears,
    chamberDays,
    visitStart,
    visitEnd,
    visitTimeLabel,
    roomNo,
    fee,
    followupFee,
    phone,
    diseasesTreated,
    bio,
    photoUrl,
    isActive,
    id
  );

  const row = db
    .prepare(`
      SELECT d.*, c.name_bn as category_name_bn, c.name_en as category_name_en
      FROM doctors d LEFT JOIN categories c ON c.id = d.category_id
      WHERE d.id = ?
    `)
    .get(id) as Record<string, unknown>;

  res.json({ doctor: hydrateDoctor(row) });
});

app.patch('/api/admin/doctors/:id/photo', requireAdmin, (req: Request, res: Response) => {
  const id = Number(req.params.id);
  const photoUrl = cleanStr(req.body?.photo_url, 300);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid doctor ID' });
    return;
  }
  if (!isSafeImageUrl(photoUrl)) {
    res.status(400).json({ error: 'অবৈধ ছবির লিংক।' });
    return;
  }
  const info = db
    .prepare('UPDATE doctors SET photo_url = ? WHERE id = ? AND deleted_at IS NULL')
    .run(photoUrl, id);
  if (info.changes === 0) {
    res.status(404).json({ error: 'ডাক্তার খুঁজে পাওয়া যায়নি।' });
    return;
  }
  const row = db
    .prepare(`
      SELECT d.*, c.name_bn as category_name_bn, c.name_en as category_name_en
      FROM doctors d LEFT JOIN categories c ON c.id = d.category_id
      WHERE d.id = ?
    `)
    .get(id) as Record<string, unknown>;
  res.json({ doctor: hydrateDoctor(row) });
});

app.delete('/api/admin/doctors/:id', requireAdmin, (req: Request, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid ID' });
    return;
  }
  db.prepare('UPDATE doctors SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL').run(
    new Date().toISOString(),
    id
  );
  res.json({ ok: true });
});

// ============================================================================
// Admin Categories Routes
// ============================================================================
app.post('/api/admin/categories', requireAdmin, (req: Request, res: Response) => {
  const b = req.body ?? {};
  const nameBn = cleanStr(b.name_bn, 120);
  const nameEn = cleanStr(b.name_en, 120);
  const diseases = cleanStr(b.diseases, 500);
  const description = cleanStr(b.description, 600);
  const sortOrder = Math.max(0, Math.min(999, Math.round(Number(b.sort_order) || 0)));

  if (!nameBn && !nameEn) {
    res.status(400).json({ error: 'বিভাগের নাম লিখুন।' });
    return;
  }

  const info = db
    .prepare(
      'INSERT INTO categories (name_bn, name_en, diseases, description, sort_order) VALUES (?, ?, ?, ?, ?)'
    )
    .run(nameBn || nameEn, nameEn || nameBn, diseases, description, sortOrder);

  const category = db.prepare('SELECT * FROM categories WHERE id = ?').get(info.lastInsertRowid);
  res.status(201).json({ category });
});

app.put('/api/admin/categories/:id', requireAdmin, (req: Request, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid category ID' });
    return;
  }
  const existing = db
    .prepare('SELECT * FROM categories WHERE id = ? AND deleted_at IS NULL')
    .get(id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'বিভাগ খুঁজে পাওয়া যায়নি।' });
    return;
  }

  const b = req.body ?? {};
  const nameBn = b.name_bn !== undefined ? cleanStr(b.name_bn, 120) : String(existing.name_bn);
  const nameEn = b.name_en !== undefined ? cleanStr(b.name_en, 120) : String(existing.name_en);
  const diseases = b.diseases !== undefined ? cleanStr(b.diseases, 500) : String(existing.diseases);
  const description = b.description !== undefined ? cleanStr(b.description, 600) : String(existing.description);
  const sortOrder =
    b.sort_order !== undefined
      ? Math.max(0, Math.min(999, Math.round(Number(b.sort_order) || 0)))
      : Number(existing.sort_order);

  db.prepare(
    'UPDATE categories SET name_bn = ?, name_en = ?, diseases = ?, description = ?, sort_order = ? WHERE id = ?'
  ).run(nameBn || nameEn, nameEn || nameBn, diseases, description, sortOrder, id);

  const category = db.prepare('SELECT * FROM categories WHERE id = ?').get(id);
  res.json({ category });
});

app.delete('/api/admin/categories/:id', requireAdmin, (req: Request, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid ID' });
    return;
  }
  db.prepare('UPDATE categories SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL').run(
    new Date().toISOString(),
    id
  );
  res.json({ ok: true });
});

// ============================================================================
// Admin Site Settings Route
// ============================================================================
app.put('/api/admin/settings', requireAdmin, (req: Request, res: Response) => {
  const b = req.body ?? {};
  const upsert = db.prepare(
    'INSERT INTO site_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  );

  for (const [key, rawVal] of Object.entries(b)) {
    if (!ALLOWED_SETTING_KEYS.has(key)) continue;
    const val = cleanStr(String(rawVal ?? ''), key === 'about_body' || key === 'about_highlights' ? 4000 : 400);
    if ((key === 'pad_header_url' || key === 'logo_url') && !isSafeImageUrl(val)) {
      res.status(400).json({ error: 'অবৈধ ছবির URL।' });
      return;
    }
    upsert.run(key, val);
  }

  res.json({ settings: getSettingsMap() });
});

// ============================================================================
// Recycle Bin Routes
// ============================================================================
app.get('/api/admin/recycle-bin', requireAdmin, (_req: Request, res: Response) => {
  const appointments = db
    .prepare('SELECT * FROM appointments WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC')
    .all();
  const rawDoctors = db
    .prepare(`
      SELECT d.*, c.name_bn as category_name_bn, c.name_en as category_name_en
      FROM doctors d LEFT JOIN categories c ON c.id = d.category_id
      WHERE d.deleted_at IS NOT NULL ORDER BY d.deleted_at DESC
    `)
    .all() as Array<Record<string, unknown>>;
  const categories = db
    .prepare('SELECT * FROM categories WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC')
    .all();

  res.json({
    appointments,
    doctors: rawDoctors.map(hydrateDoctor),
    categories,
  });
});

app.post('/api/admin/recycle-bin/restore', requireAdmin, (req: Request, res: Response) => {
  const type = cleanStr(req.body?.type, 20);
  const id = Number(req.body?.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid ID' });
    return;
  }

  if (type === 'appointment') {
    db.prepare('UPDATE appointments SET deleted_at = NULL WHERE id = ?').run(id);
  } else if (type === 'doctor') {
    db.prepare('UPDATE doctors SET deleted_at = NULL WHERE id = ?').run(id);
  } else if (type === 'category') {
    db.prepare('UPDATE categories SET deleted_at = NULL WHERE id = ?').run(id);
  } else {
    res.status(400).json({ error: 'Invalid item type' });
    return;
  }

  res.json({ ok: true });
});

app.delete('/api/admin/recycle-bin/permanent', requireAdmin, (req: Request, res: Response) => {
  const type = cleanStr(req.body?.type, 20);
  const id = Number(req.body?.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid ID' });
    return;
  }

  try {
    if (type === 'appointment') {
      db.prepare('DELETE FROM appointments WHERE id = ? AND deleted_at IS NOT NULL').run(id);
    } else if (type === 'doctor') {
      const refCount = (
        db.prepare('SELECT COUNT(*) as c FROM appointments WHERE doctor_id = ?').get(id) as {
          c: number;
        }
      ).c;
      if (refCount > 0) {
        db.prepare('DELETE FROM appointments WHERE doctor_id = ?').run(id);
      }
      db.prepare('DELETE FROM doctors WHERE id = ? AND deleted_at IS NOT NULL').run(id);
    } else if (type === 'category') {
      const docCount = (
        db.prepare('SELECT COUNT(*) as c FROM doctors WHERE category_id = ?').get(id) as {
          c: number;
        }
      ).c;
      if (docCount > 0) {
        res.status(409).json({
          error: 'এই বিভাগে ডাক্তার যুক্ত আছেন। প্রথমে ডাক্তারদের অন্য বিভাগে স্থানান্তর বা স্থায়ীভাবে মুছুন।',
        });
        return;
      }
      db.prepare('DELETE FROM categories WHERE id = ? AND deleted_at IS NOT NULL').run(id);
    } else {
      res.status(400).json({ error: 'Invalid item type' });
      return;
    }
    res.json({ ok: true });
  } catch {
    res.status(409).json({ error: 'সম্পর্কিত ডেটা থাকায় স্থায়ীভাবে মুছা যায়নি।' });
  }
});

app.delete('/api/admin/recycle-bin/empty', requireAdmin, (_req: Request, res: Response) => {
  db.transaction(() => {
    db.prepare('DELETE FROM appointments WHERE deleted_at IS NOT NULL').run();
    const trashedDoctors = db
      .prepare('SELECT id FROM doctors WHERE deleted_at IS NOT NULL')
      .all() as Array<{ id: number }>;
    for (const d of trashedDoctors) {
      const activeAppts = (
        db
          .prepare('SELECT COUNT(*) as c FROM appointments WHERE doctor_id = ? AND deleted_at IS NULL')
          .get(d.id) as { c: number }
      ).c;
      if (activeAppts === 0) {
        db.prepare('DELETE FROM doctors WHERE id = ?').run(d.id);
      }
    }
    const trashedCats = db
      .prepare('SELECT id FROM categories WHERE deleted_at IS NOT NULL')
      .all() as Array<{ id: number }>;
    for (const c of trashedCats) {
      const linkedDocs = (
        db.prepare('SELECT COUNT(*) as c FROM doctors WHERE category_id = ?').get(c.id) as {
          c: number;
        }
      ).c;
      if (linkedDocs === 0) {
        db.prepare('DELETE FROM categories WHERE id = ?').run(c.id);
      }
    }
  })();

  res.json({ ok: true });
});

// ============================================================================
// Admin Source Code Export (Clean GitHub-Ready ZIP, pure Node + zlib)
// ============================================================================
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC32_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function toDosDateTime(date: Date): { time: number; dosDate: number } {
  const year = Math.max(1980, date.getFullYear());
  const time =
    ((date.getHours() & 0x1f) << 11) |
    ((date.getMinutes() & 0x3f) << 5) |
    ((Math.floor(date.getSeconds() / 2)) & 0x1f);
  const dosDate =
    (((year - 1980) & 0x7f) << 9) |
    (((date.getMonth() + 1) & 0x0f) << 5) |
    (date.getDate() & 0x1f);
  return { time, dosDate };
}

function buildZipBuffer(entries: Array<{ name: string; data: Buffer; mtime: Date }>): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name.replace(/\\/g, '/'), 'utf8');
    const ext = path.extname(entry.name).toLowerCase();
    const alreadyCompressed = ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.woff2', '.pdf', '.zip'].includes(ext);
    const shouldDeflate = !alreadyCompressed && entry.data.length > 64;
    const compressed = shouldDeflate ? zlib.deflateRawSync(entry.data, { level: 6 }) : entry.data;
    const useDeflate = shouldDeflate && compressed.length < entry.data.length;
    const payload = useDeflate ? compressed : entry.data;
    const method = useDeflate ? 8 : 0;
    const checksum = crc32(entry.data);
    const { time, dosDate } = toDosDateTime(entry.mtime);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4); // version needed 2.0
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(time, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(checksum, 14);
    localHeader.writeUInt32LE(payload.length, 18);
    localHeader.writeUInt32LE(entry.data.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, payload);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(0x0314, 4); // Unix + 2.0
    centralHeader.writeUInt16LE(20, 6); // version needed
    centralHeader.writeUInt16LE(0x0800, 8); // UTF-8 flag
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(time, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(checksum, 16);
    centralHeader.writeUInt32LE(payload.length, 20);
    centralHeader.writeUInt32LE(entry.data.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30); // extra len
    centralHeader.writeUInt16LE(0, 32); // comment len
    centralHeader.writeUInt16LE(0, 34); // disk start
    centralHeader.writeUInt16LE(0, 36); // internal attrs
    centralHeader.writeUInt32LE((0o100644 << 16) >>> 0, 38); // regular file -rw-r--r--
    centralHeader.writeUInt32LE(offset >>> 0, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + payload.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset >>> 0, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDir, eocd]);
}

const EXPORT_ROOT_FILES = [
  '.env.example',
  '.gitignore',
  'README.md',
  'index.html',
  'metadata.json',
  'package.json',
  'tsconfig.json',
  'vite.config.ts',
  'server.ts',
];

const EXPORT_ROOT_DIRS = ['src', 'public'];

function collectGithubExportEntries(): Array<{ name: string; data: Buffer; mtime: Date }> {
  const rootDir = path.resolve(__dirname);
  const entries: Array<{ name: string; data: Buffer; mtime: Date }> = [];

  const pushFile = (absPath: string, relName: string) => {
    const resolved = path.resolve(absPath);
    if (!resolved.startsWith(rootDir + path.sep)) return;
    if (!fs.existsSync(resolved)) return;
    const stat = fs.lstatSync(resolved);
    if (!stat.isFile() || stat.isSymbolicLink()) return;
    const base = path.basename(resolved);
    if (
      base === '.DS_Store' ||
      base.endsWith('.zip') ||
      base.endsWith('.db') ||
      base.endsWith('.db-shm') ||
      base.endsWith('.db-wal') ||
      (base.startsWith('.env') && base !== '.env.example')
    ) {
      return;
    }
    entries.push({
      name: relName.replace(/\\/g, '/'),
      data: fs.readFileSync(resolved),
      mtime: stat.mtime,
    });
  };

  for (const file of EXPORT_ROOT_FILES) {
    pushFile(path.join(rootDir, file), file);
  }

  const walkDir = (absDir: string, relDir: string) => {
    const resolvedDir = path.resolve(absDir);
    if (!resolvedDir.startsWith(rootDir + path.sep)) return;
    if (!fs.existsSync(resolvedDir)) return;
    const dirStat = fs.lstatSync(resolvedDir);
    if (!dirStat.isDirectory() || dirStat.isSymbolicLink()) return;

    const items = fs.readdirSync(resolvedDir).sort();
    for (const item of items) {
      if (item === 'node_modules' || item === 'dist' || item === '.git' || item === '.aistudio') {
        continue;
      }
      const childAbs = path.join(resolvedDir, item);
      const childRel = `${relDir}/${item}`;
      const stat = fs.lstatSync(childAbs);
      if (stat.isSymbolicLink()) continue;
      if (stat.isDirectory()) {
        walkDir(childAbs, childRel);
      } else if (stat.isFile()) {
        pushFile(childAbs, childRel);
      }
    }
  };

  for (const dir of EXPORT_ROOT_DIRS) {
    walkDir(path.join(rootDir, dir), dir);
  }

  return entries;
}

app.get('/api/admin/export-source', requireAdmin, (_req: Request, res: Response) => {
  try {
    const entries = collectGithubExportEntries();
    const zipBuffer = buildZipBuffer(entries);
    const filename = 'shah-sultan-hospital-github.zip';
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Length', String(zipBuffer.length));
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Export-File-Count', String(entries.length));
    res.send(zipBuffer);
  } catch (err) {
    console.error('ZIP export failed:', err);
    res.status(500).json({ error: 'ZIP ফাইল তৈরি করা যায়নি।' });
  }
});

// ============================================================================
// Vite Dev Middleware / Production Static Hosting
// ============================================================================
async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Clinic server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
