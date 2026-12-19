import Database from 'better-sqlite3';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

function resolveWritableDbPath(): string {
  const localDir = path.resolve(process.cwd(), 'data');
  const localDb = path.join(localDir, 'school.db');

  try {
    if (!fs.existsSync(localDir)) {
      fs.mkdirSync(localDir, { recursive: true });
    }
    fs.accessSync(localDir, fs.constants.W_OK);
    if (fs.existsSync(localDb)) {
      fs.accessSync(localDb, fs.constants.W_OK);
    }
    const walFile = `${localDb}-wal`;
    const shmFile = `${localDb}-shm`;
    if (fs.existsSync(walFile)) fs.accessSync(walFile, fs.constants.W_OK);
    if (fs.existsSync(shmFile)) fs.accessSync(shmFile, fs.constants.W_OK);
    return localDb;
  } catch {
    const tmpDir = path.join(os.tmpdir(), 'school-management-data');
    if (!fs.existsSync(tmpDir)) {
      fs.mkdirSync(tmpDir, { recursive: true });
    }
    const tmpDb = path.join(tmpDir, 'school.db');
    if (!fs.existsSync(tmpDb) && fs.existsSync(localDb)) {
      try {
        fs.copyFileSync(localDb, tmpDb);
      } catch {
        // Fresh database will be initialized in tmpDir
      }
    }
    return tmpDb;
  }
}

export const DB_PATH = resolveWritableDbPath();
export const db = new Database(DB_PATH);

try {
  db.pragma('journal_mode = WAL');
} catch {
  // Fallback to default journal mode if WAL is unsupported
}
db.pragma('foreign_keys = ON');

export const CLASS_LIST = [
  'Nursery',
  'LKG',
  'UKG',
  'Class 1',
  'Class 2',
  'Class 3',
  'Class 4',
  'Class 5',
  'Class 6',
  'Class 7',
  'Class 8',
] as const;

export const DEFAULT_LOGO_PATH = '/school-logo.png';

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS system_config (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS school_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      school_name TEXT NOT NULL,
      address TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT NOT NULL,
      logo_url TEXT NOT NULL,
      academic_session TEXT NOT NULL,
      principal_name TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS admin_credentials (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      username TEXT NOT NULL,
      email TEXT NOT NULL DEFAULT '',
      display_name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS admin_emails (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT UNIQUE NOT NULL,
      label TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS students (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_code TEXT UNIQUE NOT NULL,
      roll_no TEXT NOT NULL,
      name TEXT NOT NULL,
      dob TEXT NOT NULL,
      class_name TEXT NOT NULL,
      father_name TEXT NOT NULL,
      mother_name TEXT NOT NULL DEFAULT '',
      father_occupation TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL,
      email TEXT NOT NULL DEFAULT '',
      aadhaar_no TEXT NOT NULL DEFAULT '',
      blood_group TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL,
      photo_url TEXT NOT NULL DEFAULT '',
      password_hash TEXT NOT NULL DEFAULT '',
      fee_due REAL NOT NULL DEFAULT 0,
      fee_due_note TEXT NOT NULL DEFAULT '',
      admission_date TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS teachers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      teacher_code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      qualification TEXT NOT NULL,
      studied_subject TEXT NOT NULL,
      highest_education TEXT NOT NULL,
      experience TEXT NOT NULL,
      designation TEXT NOT NULL DEFAULT 'Assistant Teacher',
      joining_date TEXT NOT NULL,
      salary TEXT NOT NULL DEFAULT '',
      photo_url TEXT NOT NULL DEFAULT '',
      password_hash TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS subjects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      name_bn TEXT NOT NULL DEFAULT '',
      class_scope TEXT NOT NULL DEFAULT 'All Classes',
      full_marks_t1 INTEGER NOT NULL DEFAULT 50,
      full_marks_t2 INTEGER NOT NULL DEFAULT 50,
      full_marks_annual INTEGER NOT NULL DEFAULT 100,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS marks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
      exam_term TEXT NOT NULL CHECK(exam_term IN ('first_term', 'second_term', 'annual')),
      marks_obtained REAL NOT NULL,
      max_marks REAL NOT NULL,
      remarks TEXT NOT NULL DEFAULT '',
      updated_by TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL,
      UNIQUE(student_id, subject_id, exam_term)
    );

    CREATE TABLE IF NOT EXISTS fees (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      receipt_no TEXT UNIQUE NOT NULL,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      fee_month TEXT NOT NULL,
      tuition_fee REAL NOT NULL DEFAULT 0,
      admission_fee REAL NOT NULL DEFAULT 0,
      exam_fee REAL NOT NULL DEFAULT 0,
      book_fee REAL NOT NULL DEFAULT 0,
      other_fee REAL NOT NULL DEFAULT 0,
      total_amount REAL NOT NULL,
      payment_mode TEXT NOT NULL DEFAULT 'Cash',
      payment_date TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS routines (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      class_name TEXT NOT NULL,
      day_name TEXT NOT NULL,
      period_no INTEGER NOT NULL,
      time_slot TEXT NOT NULL,
      subject_name TEXT NOT NULL,
      teacher_name TEXT NOT NULL,
      UNIQUE(class_name, day_name, period_no)
    );

    CREATE TABLE IF NOT EXISTS exam_schedules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      class_name TEXT NOT NULL,
      exam_term TEXT NOT NULL CHECK(exam_term IN ('first_term', 'second_term', 'annual')),
      exam_title TEXT NOT NULL,
      section_name TEXT NOT NULL DEFAULT 'A',
      room_no TEXT NOT NULL DEFAULT '01',
      result_date TEXT NOT NULL DEFAULT '',
      exam_center TEXT NOT NULL DEFAULT '',
      reporting_time TEXT NOT NULL DEFAULT '',
      instructions TEXT NOT NULL DEFAULT '',
      rows_json TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(class_name, exam_term)
    );

    CREATE TABLE IF NOT EXISTS attendance (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      class_name TEXT NOT NULL,
      att_date TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('present', 'absent', 'late')),
      note TEXT NOT NULL DEFAULT '',
      marked_by TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL,
      UNIQUE(student_id, att_date)
    );

    CREATE TABLE IF NOT EXISTS notices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'general' CHECK(category IN ('general', 'exam', 'holiday', 'urgent')),
      audience TEXT NOT NULL DEFAULT 'all' CHECK(audience IN ('all', 'teachers', 'students')),
      notice_date TEXT NOT NULL,
      created_by TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payment_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      fee_month TEXT NOT NULL,
      amount REAL NOT NULL,
      upi_id TEXT NOT NULL DEFAULT '',
      transaction_ref TEXT NOT NULL,
      payer_note TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'rejected')),
      receipt_no TEXT NOT NULL DEFAULT '',
      reviewed_by TEXT NOT NULL DEFAULT '',
      reviewed_at TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS online_admissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      application_no TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      dob TEXT NOT NULL,
      class_name TEXT NOT NULL,
      father_name TEXT NOT NULL,
      mother_name TEXT NOT NULL DEFAULT '',
      father_occupation TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL,
      email TEXT NOT NULL DEFAULT '',
      aadhaar_no TEXT NOT NULL DEFAULT '',
      blood_group TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL,
      previous_school TEXT NOT NULL DEFAULT '',
      photo_url TEXT NOT NULL DEFAULT '',
      password_hash TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'rejected')),
      student_code TEXT NOT NULL DEFAULT '',
      admin_note TEXT NOT NULL DEFAULT '',
      reviewed_by TEXT NOT NULL DEFAULT '',
      reviewed_at TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS public_applicants (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT NOT NULL DEFAULT '',
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);

  // Safe schema migrations for existing SQLite databases
  const adminCols = (db.prepare('PRAGMA table_info(admin_credentials)').all() as Array<{ name: string }>).map(
    (c) => c.name
  );
  if (!adminCols.includes('email')) {
    db.exec("ALTER TABLE admin_credentials ADD COLUMN email TEXT NOT NULL DEFAULT ''");
  }

  const examCols = (db.prepare('PRAGMA table_info(exam_schedules)').all() as Array<{ name: string }>).map(
    (c) => c.name
  );
  if (!examCols.includes('exam_center')) {
    db.exec("ALTER TABLE exam_schedules ADD COLUMN exam_center TEXT NOT NULL DEFAULT ''");
  }
  if (!examCols.includes('reporting_time')) {
    db.exec("ALTER TABLE exam_schedules ADD COLUMN reporting_time TEXT NOT NULL DEFAULT ''");
  }
  if (!examCols.includes('instructions')) {
    db.exec("ALTER TABLE exam_schedules ADD COLUMN instructions TEXT NOT NULL DEFAULT ''");
  }

  const studentCols = (db.prepare('PRAGMA table_info(students)').all() as Array<{ name: string }>).map(
    (c) => c.name
  );
  if (!studentCols.includes('email')) {
    db.exec("ALTER TABLE students ADD COLUMN email TEXT NOT NULL DEFAULT ''");
  }
  if (!studentCols.includes('fee_due')) {
    db.exec('ALTER TABLE students ADD COLUMN fee_due REAL NOT NULL DEFAULT 0');
  }
  if (!studentCols.includes('fee_due_note')) {
    db.exec("ALTER TABLE students ADD COLUMN fee_due_note TEXT NOT NULL DEFAULT ''");
  }

  const settingsCols = (db.prepare('PRAGMA table_info(school_settings)').all() as Array<{ name: string }>).map(
    (c) => c.name
  );
  if (!settingsCols.includes('upi_id')) {
    db.exec("ALTER TABLE school_settings ADD COLUMN upi_id TEXT NOT NULL DEFAULT ''");
  }
  if (!settingsCols.includes('upi_payee_name')) {
    db.exec("ALTER TABLE school_settings ADD COLUMN upi_payee_name TEXT NOT NULL DEFAULT ''");
  }
  if (!settingsCols.includes('payment_qr_url')) {
    db.exec("ALTER TABLE school_settings ADD COLUMN payment_qr_url TEXT NOT NULL DEFAULT ''");
  }
  if (!settingsCols.includes('registration_no')) {
    db.exec("ALTER TABLE school_settings ADD COLUMN registration_no TEXT NOT NULL DEFAULT ''");
  }
  if (!settingsCols.includes('headmaster_signature_url')) {
    db.exec("ALTER TABLE school_settings ADD COLUMN headmaster_signature_url TEXT NOT NULL DEFAULT ''");
  }
  if (!settingsCols.includes('admission_fee_amount')) {
    db.exec('ALTER TABLE school_settings ADD COLUMN admission_fee_amount REAL NOT NULL DEFAULT 0');
  }
  if (!settingsCols.includes('admission_fee_note')) {
    db.exec("ALTER TABLE school_settings ADD COLUMN admission_fee_note TEXT NOT NULL DEFAULT ''");
  }

  const onlineAdmCols = (db.prepare('PRAGMA table_info(online_admissions)').all() as Array<{ name: string }>).map(
    (c) => c.name
  );
  if (!onlineAdmCols.includes('applicant_id')) {
    db.exec('ALTER TABLE online_admissions ADD COLUMN applicant_id INTEGER NOT NULL DEFAULT 0');
  }
  if (!onlineAdmCols.includes('admission_serial')) {
    db.exec('ALTER TABLE online_admissions ADD COLUMN admission_serial INTEGER NOT NULL DEFAULT 0');
  }
  if (!onlineAdmCols.includes('assigned_roll_no')) {
    db.exec("ALTER TABLE online_admissions ADD COLUMN assigned_roll_no TEXT NOT NULL DEFAULT ''");
  }
  if (!onlineAdmCols.includes('payment_amount')) {
    db.exec('ALTER TABLE online_admissions ADD COLUMN payment_amount REAL NOT NULL DEFAULT 0');
  }
  if (!onlineAdmCols.includes('payment_mode')) {
    db.exec("ALTER TABLE online_admissions ADD COLUMN payment_mode TEXT NOT NULL DEFAULT ''");
  }
  if (!onlineAdmCols.includes('transaction_ref')) {
    db.exec("ALTER TABLE online_admissions ADD COLUMN transaction_ref TEXT NOT NULL DEFAULT ''");
  }
  if (!onlineAdmCols.includes('payment_status')) {
    db.exec("ALTER TABLE online_admissions ADD COLUMN payment_status TEXT NOT NULL DEFAULT 'free'");
  }
  if (!onlineAdmCols.includes('payer_note')) {
    db.exec("ALTER TABLE online_admissions ADD COLUMN payer_note TEXT NOT NULL DEFAULT ''");
  }
  if (!onlineAdmCols.includes('payment_proof_url')) {
    db.exec("ALTER TABLE online_admissions ADD COLUMN payment_proof_url TEXT NOT NULL DEFAULT ''");
  }

  const feeCols = (db.prepare('PRAGMA table_info(fees)').all() as Array<{ name: string }>).map(
    (c) => c.name
  );
  if (!feeCols.includes('transaction_ref')) {
    db.exec("ALTER TABLE fees ADD COLUMN transaction_ref TEXT NOT NULL DEFAULT ''");
  }

  const now = new Date().toISOString();

  const existingSettings = db.prepare('SELECT id FROM school_settings WHERE id = 1').get();
  if (!existingSettings) {
    db.prepare(`
      INSERT INTO school_settings (
        id, school_name, address, phone, email, logo_url, academic_session, principal_name, updated_at
      ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'বিদ্যাসুন্দর আদর্শ বিদ্যালয় · VidyaNiketan Academy',
      '১২৪, রবীন্দ্র সরণি, কলকাতা - ৭০০০০৬',
      '+91 98300 12345',
      'office@vidyaniketan.edu.in',
      DEFAULT_LOGO_PATH,
      '2026-2027',
      'ড. অরবিন্দ চট্টোপাধ্যায়',
      now
    );
  }

  const subjectCount = (db.prepare('SELECT COUNT(*) as cnt FROM subjects').get() as { cnt: number }).cnt;
  if (subjectCount === 0) {
    const defaultSubjects = [
      { code: 'SUB-01', name: 'Bengali', name_bn: 'বাংলা', sort_order: 1 },
      { code: 'SUB-02', name: 'English', name_bn: 'ইংরেজি', sort_order: 2 },
      { code: 'SUB-03', name: 'Mathematics', name_bn: 'গণিত', sort_order: 3 },
      { code: 'SUB-04', name: 'General Science', name_bn: 'সাধারণ বিজ্ঞান', sort_order: 4 },
      { code: 'SUB-05', name: 'Social Studies', name_bn: 'সমাজ বিজ্ঞান', sort_order: 5 },
      { code: 'SUB-06', name: 'Computer Science', name_bn: 'কম্পিউটার', sort_order: 6 },
      { code: 'SUB-07', name: 'General Knowledge', name_bn: 'সাধারণ জ্ঞান', sort_order: 7 },
      { code: 'SUB-08', name: 'Environmental Studies', name_bn: 'পরিবেশ পরিচিতি', sort_order: 8 },
      { code: 'SUB-09', name: 'Drawing & Craft', name_bn: 'অঙ্কন ও চারুকলা', sort_order: 9 },
      { code: 'SUB-10', name: 'Moral & Physical Ed.', name_bn: 'নৈতিক ও শারীরিক শিক্ষা', sort_order: 10 },
    ];
    const insertSub = db.prepare(`
      INSERT INTO subjects (code, name, name_bn, class_scope, full_marks_t1, full_marks_t2, full_marks_annual, sort_order)
      VALUES (?, ?, ?, 'All Classes', 50, 50, 100, ?)
    `);
    const tx = db.transaction(() => {
      for (const s of defaultSubjects) {
        insertSub.run(s.code, s.name, s.name_bn, s.sort_order);
      }
    });
    tx();
  }

  seedInitialSamplesIfEmpty(now);
}

export function seedInitialSamplesIfEmpty(now: string): void {
  const studentCount = (db.prepare('SELECT COUNT(*) as cnt FROM students').get() as { cnt: number }).cnt;
  const teacherCount = (db.prepare('SELECT COUNT(*) as cnt FROM teachers').get() as { cnt: number }).cnt;
  const routineCount = (db.prepare('SELECT COUNT(*) as cnt FROM routines').get() as { cnt: number }).cnt;

  if (studentCount === 0) {
    const insertStu = db.prepare(`
      INSERT INTO students (
        student_code, roll_no, name, dob, class_name, father_name, mother_name,
        father_occupation, phone, aadhaar_no, blood_group, address, photo_url,
        password_hash, admission_date, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', '', ?, ?)
    `);
    insertStu.run(
      'VN-2026-001',
      '01',
      'আয়ুষ্মান সেন (Ayushman Sen)',
      '2018-04-12',
      'Class 2',
      'সৌম্যজিৎ সেন',
      'সুমনা সেন',
      'স্কুল শিক্ষক',
      '+91 98311 45012',
      '4521 8890 1204',
      'O+',
      '৪২/বি, বিবেকানন্দ রোড, হাওড়া - ৭১১১০১',
      '2026-01-10',
      now
    );
    insertStu.run(
      'VN-2026-002',
      '02',
      'তানিশা মুখার্জী (Tanisha Mukherjee)',
      '2015-09-23',
      'Class 5',
      'অনির্বাণ মুখার্জী',
      'পিয়ালী মুখার্জী',
      'ব্যাংক কর্মকর্তা',
      '+91 98304 77891',
      '6712 3409 8821',
      'B+',
      '১৮, শ্যামবাজার স্ট্রিট, কলকাতা - ৭০০০০৪',
      '2026-01-12',
      now
    );
    insertStu.run(
      'VN-2026-003',
      '01',
      'রৌনক দাস (Rounak Das)',
      '2021-02-18',
      'Nursery',
      'প্রবীর দাস',
      'মৌমিতা দাস',
      'ব্যবসায়ী',
      '+91 97482 11904',
      '3390 1120 5543',
      'A+',
      '৯, বালিগঞ্জ প্লেস, কলকাতা - ৭০০০১৯',
      '2026-01-15',
      now
    );
  }

  if (teacherCount === 0) {
    const insertTeacher = db.prepare(`
      INSERT INTO teachers (
        teacher_code, name, phone, email, address, qualification, studied_subject,
        highest_education, experience, designation, joining_date, salary, photo_url,
        password_hash, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', '', ?)
    `);
    insertTeacher.run(
      'TCH-2026-001',
      'সুস্মিতা ভট্টাচার্য (Susmita Bhattacharya)',
      '+91 98360 22110',
      'susmita.b@vidyaniketan.edu.in',
      '২১, সল্টলেক সেক্টর-২, কলকাতা - ৭০০০৯১',
      'M.A., B.Ed.',
      'Bengali & Literature',
      'Post Graduate (M.A.)',
      '6 Years Teaching Experience',
      'Senior Assistant Teacher',
      '2022-03-01',
      '₹28,500',
      now
    );
    insertTeacher.run(
      'TCH-2026-002',
      'দেবাশীষ চক্রবর্তী (Debashis Chakraborty)',
      '+91 94331 55420',
      'debashis.c@vidyaniketan.edu.in',
      '৮৫, যাদবপুর সেন্ট্রাল রোড, কলকাতা - ৭০০০৩২',
      'M.Sc., B.Ed.',
      'Mathematics & Physics',
      'Post Graduate (M.Sc.)',
      '8 Years Teaching Experience',
      'Mathematics Lead',
      '2020-07-15',
      '₹32,000',
      now
    );
  }

  if (routineCount === 0) {
    const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const slots = [
      { period: 1, time: '10:30 - 11:15', subject: 'Bengali', teacher: 'সুস্মিতা ভট্টাচার্য' },
      { period: 2, time: '11:15 - 12:00', subject: 'English', teacher: 'সুস্মিতা ভট্টাচার্য' },
      { period: 3, time: '12:00 - 12:45', subject: 'Mathematics', teacher: 'দেবাশীষ চক্রবর্তী' },
      { period: 4, time: '01:15 - 02:00', subject: 'General Science', teacher: 'দেবাশীষ চক্রবর্তী' },
    ];
    const insertRoutine = db.prepare(`
      INSERT INTO routines (class_name, day_name, period_no, time_slot, subject_name, teacher_name)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    const tx = db.transaction(() => {
      for (const cls of ['Nursery', 'Class 2', 'Class 5']) {
        for (const day of days) {
          for (const slot of slots) {
            insertRoutine.run(cls, day, slot.period, slot.time, slot.subject, slot.teacher);
          }
        }
      }
    });
    tx();
  }
}

export function getOrCreateSystemSecret(): string {
  db.exec(`
    CREATE TABLE IF NOT EXISTS system_config (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    )
  `);
  const existing = db.prepare("SELECT value FROM system_config WHERE key = 'session_secret'").get() as
    | { value: string }
    | undefined;
  if (existing?.value) {
    return existing.value;
  }
  const secret = crypto.randomBytes(32).toString('hex');
  db.prepare("INSERT OR IGNORE INTO system_config (key, value) VALUES ('session_secret', ?)").run(secret);
  const row = db.prepare("SELECT value FROM system_config WHERE key = 'session_secret'").get() as
    | { value: string }
    | undefined;
  return row?.value || secret;
}
