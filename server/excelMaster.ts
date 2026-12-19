import fs from 'node:fs';
import path from 'node:path';
import * as XLSX from 'xlsx';
import { CLASS_LIST, DB_PATH, db } from './db.ts';

export const MASTER_EXCEL_FILENAME = 'school_admissions_master.xlsx';
const DATA_DIR = path.resolve(path.dirname(DB_PATH));
export const MASTER_EXCEL_PATH = path.resolve(DATA_DIR, MASTER_EXCEL_FILENAME);

if (!MASTER_EXCEL_PATH.startsWith(DATA_DIR + path.sep)) {
  throw new Error('Invalid master Excel path configuration');
}

function sanitizeExcelCell(val: unknown): string | number {
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : 0;
  }
  const str = String(val ?? '').trim();
  if (!str) return '';
  // Allow clean phone numbers such as "+91 98311 45012" without altering them
  if (/^\+[\d\s\-()]+$/.test(str)) {
    return str;
  }
  // Neutralize spreadsheet formula injection characters
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

function autoFitColumns(rows: Record<string, string | number>[], headers: string[]): XLSX.ColInfo[] {
  return headers.map((header) => {
    let maxLen = header.length;
    for (const row of rows) {
      const len = String(row[header] ?? '').length;
      if (len > maxLen) maxLen = len;
    }
    return { wch: Math.min(Math.max(maxLen + 3, 12), 42) };
  });
}

function getClassSortIndex(className: string): number {
  const idx = (CLASS_LIST as readonly string[]).indexOf(className);
  return idx >= 0 ? idx : 999;
}

export interface MasterExcelStats {
  filename: string;
  totalAdmitted: number;
  totalOnlineApplications: number;
  pendingApplications: number;
  approvedApplications: number;
  rejectedApplications: number;
  lastSyncedAt: string;
  fileExists: boolean;
  fileSizeBytes: number;
}

interface StudentRow {
  student_code: string;
  roll_no: string;
  name: string;
  class_name: string;
  dob: string;
  father_name: string;
  mother_name: string;
  father_occupation: string;
  phone: string;
  email: string;
  aadhaar_no: string;
  blood_group: string;
  address: string;
  fee_due: number;
  admission_date: string;
}

interface OnlineAdmRow {
  application_no: string;
  admission_serial: number;
  assigned_roll_no: string;
  status: string;
  name: string;
  class_name: string;
  dob: string;
  father_name: string;
  mother_name: string;
  father_occupation: string;
  phone: string;
  email: string;
  aadhaar_no: string;
  blood_group: string;
  address: string;
  previous_school: string;
  student_code: string;
  payment_amount: number;
  payment_mode: string;
  transaction_ref: string;
  payment_status: string;
  admin_note: string;
  created_at: string;
  reviewed_at: string;
}

interface SchoolMeta {
  school_name: string;
  registration_no: string;
  academic_session: string;
  phone: string;
  email: string;
  address: string;
}

function buildWorkbook(): { workbook: XLSX.WorkBook; stats: Omit<MasterExcelStats, 'fileExists' | 'fileSizeBytes'> } {
  const school = db
    .prepare(
      'SELECT school_name, registration_no, academic_session, phone, email, address FROM school_settings WHERE id = 1'
    )
    .get() as SchoolMeta | undefined;

  const rawStudents = db
    .prepare(
      `SELECT student_code, roll_no, name, class_name, dob, father_name, mother_name,
              father_occupation, phone, email, aadhaar_no, blood_group, address, fee_due, admission_date
       FROM students
       ORDER BY id ASC`
    )
    .all() as StudentRow[];

  const students = [...rawStudents].sort((a, b) => {
    const classDiff = getClassSortIndex(a.class_name) - getClassSortIndex(b.class_name);
    if (classDiff !== 0) return classDiff;
    const rollA = Number(a.roll_no);
    const rollB = Number(b.roll_no);
    if (Number.isFinite(rollA) && Number.isFinite(rollB) && rollA !== rollB) {
      return rollA - rollB;
    }
    return a.roll_no.localeCompare(b.roll_no);
  });

  const onlineApps = db
    .prepare(
      `SELECT application_no, admission_serial, assigned_roll_no, status, name, class_name, dob,
              father_name, mother_name, father_occupation, phone, email, aadhaar_no, blood_group,
              address, previous_school, student_code, payment_amount, payment_mode, transaction_ref,
              payment_status, admin_note, created_at, reviewed_at
       FROM online_admissions
       ORDER BY id DESC`
    )
    .all() as OnlineAdmRow[];

  const nowIso = new Date().toISOString();
  const pendingCount = onlineApps.filter((a) => a.status === 'pending').length;
  const approvedCount = onlineApps.filter((a) => a.status === 'approved').length;
  const rejectedCount = onlineApps.filter((a) => a.status === 'rejected').length;

  // Sheet 1: Admitted Students (ALL students consolidated into one sheet)
  const studentHeaders = [
    'Sl No',
    'Student ID',
    'Roll No',
    'Student Name',
    'Class',
    'Date of Birth',
    'Father Name',
    'Mother Name',
    'Father Occupation',
    'Phone / WhatsApp',
    'Email',
    'Aadhaar No',
    'Blood Group',
    'Address',
    'Fee Due (INR)',
    'Admission Date',
  ];

  const studentSheetRows: Record<string, string | number>[] = students.map((s, idx) => ({
    'Sl No': idx + 1,
    'Student ID': sanitizeExcelCell(s.student_code),
    'Roll No': sanitizeExcelCell(s.roll_no),
    'Student Name': sanitizeExcelCell(s.name),
    Class: sanitizeExcelCell(s.class_name),
    'Date of Birth': sanitizeExcelCell(s.dob),
    'Father Name': sanitizeExcelCell(s.father_name),
    'Mother Name': sanitizeExcelCell(s.mother_name),
    'Father Occupation': sanitizeExcelCell(s.father_occupation),
    'Phone / WhatsApp': sanitizeExcelCell(s.phone),
    Email: sanitizeExcelCell(s.email),
    'Aadhaar No': sanitizeExcelCell(s.aadhaar_no),
    'Blood Group': sanitizeExcelCell(s.blood_group),
    Address: sanitizeExcelCell(s.address),
    'Fee Due (INR)': Number.isFinite(Number(s.fee_due)) ? Number(s.fee_due) : 0,
    'Admission Date': sanitizeExcelCell(s.admission_date),
  }));

  const studentSheet =
    studentSheetRows.length > 0
      ? XLSX.utils.json_to_sheet(studentSheetRows, { header: studentHeaders })
      : XLSX.utils.aoa_to_sheet([studentHeaders]);
  studentSheet['!cols'] = autoFitColumns(studentSheetRows, studentHeaders);
  studentSheet['!autofilter'] = { ref: `A1:P${Math.max(studentSheetRows.length + 1, 1)}` };

  // Sheet 2: Online Applications
  const onlineHeaders = [
    'Sl No',
    'Application No',
    'Admission Serial',
    'Status',
    'Student Name',
    'Applied Class',
    'Auto Roll No',
    'Date of Birth',
    'Father Name',
    'Mother Name',
    'Father Occupation',
    'Phone / WhatsApp',
    'Email',
    'Aadhaar No',
    'Blood Group',
    'Address',
    'Previous School',
    'Admission Fee (INR)',
    'Payment Mode',
    'Transaction Ref / UTR',
    'Payment Status',
    'Assigned Student ID',
    'Submitted At',
    'Reviewed At',
    'Admin Note',
  ];

  const onlineSheetRows: Record<string, string | number>[] = onlineApps.map((a, idx) => ({
    'Sl No': idx + 1,
    'Application No': sanitizeExcelCell(a.application_no),
    'Admission Serial': Number.isFinite(Number(a.admission_serial)) && Number(a.admission_serial) > 0 ? Number(a.admission_serial) : '',
    Status: sanitizeExcelCell(a.status.toUpperCase()),
    'Student Name': sanitizeExcelCell(a.name),
    'Applied Class': sanitizeExcelCell(a.class_name),
    'Auto Roll No': sanitizeExcelCell(a.assigned_roll_no),
    'Date of Birth': sanitizeExcelCell(a.dob),
    'Father Name': sanitizeExcelCell(a.father_name),
    'Mother Name': sanitizeExcelCell(a.mother_name),
    'Father Occupation': sanitizeExcelCell(a.father_occupation),
    'Phone / WhatsApp': sanitizeExcelCell(a.phone),
    Email: sanitizeExcelCell(a.email),
    'Aadhaar No': sanitizeExcelCell(a.aadhaar_no),
    'Blood Group': sanitizeExcelCell(a.blood_group),
    Address: sanitizeExcelCell(a.address),
    'Previous School': sanitizeExcelCell(a.previous_school),
    'Admission Fee (INR)': Number.isFinite(Number(a.payment_amount)) ? Number(a.payment_amount) : 0,
    'Payment Mode': sanitizeExcelCell(a.payment_mode),
    'Transaction Ref / UTR': sanitizeExcelCell(a.transaction_ref),
    'Payment Status': sanitizeExcelCell((a.payment_status || 'free').toUpperCase()),
    'Assigned Student ID': sanitizeExcelCell(a.student_code),
    'Submitted At': sanitizeExcelCell(a.created_at ? a.created_at.slice(0, 19).replace('T', ' ') : ''),
    'Reviewed At': sanitizeExcelCell(a.reviewed_at ? a.reviewed_at.slice(0, 19).replace('T', ' ') : ''),
    'Admin Note': sanitizeExcelCell(a.admin_note),
  }));

  const onlineSheet =
    onlineSheetRows.length > 0
      ? XLSX.utils.json_to_sheet(onlineSheetRows, { header: onlineHeaders })
      : XLSX.utils.aoa_to_sheet([onlineHeaders]);
  onlineSheet['!cols'] = autoFitColumns(onlineSheetRows, onlineHeaders);
  onlineSheet['!autofilter'] = { ref: `A1:Y${Math.max(onlineSheetRows.length + 1, 1)}` };

  // Sheet 3: Summary & Class-wise Counts
  const classCounts = new Map<string, number>();
  for (const s of students) {
    classCounts.set(s.class_name, (classCounts.get(s.class_name) || 0) + 1);
  }
  const summaryRows: Array<Array<string | number>> = [
    ['School Master Admission Register', ''],
    ['School Name', sanitizeExcelCell(school?.school_name || '')],
    ['Registration No', sanitizeExcelCell(school?.registration_no || '')],
    ['Academic Session', sanitizeExcelCell(school?.academic_session || '')],
    ['Phone', sanitizeExcelCell(school?.phone || '')],
    ['Email', sanitizeExcelCell(school?.email || '')],
    ['Address', sanitizeExcelCell(school?.address || '')],
    ['Last Updated (UTC)', nowIso.slice(0, 19).replace('T', ' ')],
    ['', ''],
    ['Overview Metric', 'Count'],
    ['Total Admitted Students', students.length],
    ['Total Online Applications', onlineApps.length],
    ['Pending Online Applications', pendingCount],
    ['Approved Online Applications', approvedCount],
    ['Rejected Online Applications', rejectedCount],
    ['', ''],
    ['Class-wise Admitted Students', 'Students'],
  ];

  for (const cls of CLASS_LIST) {
    summaryRows.push([cls, classCounts.get(cls) || 0]);
  }
  for (const [cls, count] of classCounts.entries()) {
    if (!(CLASS_LIST as readonly string[]).includes(cls)) {
      summaryRows.push([sanitizeExcelCell(cls), count]);
    }
  }

  const summarySheet = XLSX.utils.aoa_to_sheet(summaryRows);
  summarySheet['!cols'] = [{ wch: 32 }, { wch: 46 }];

  const workbook = XLSX.utils.book_new();
  workbook.Props = {
    Title: `${school?.school_name || 'School'} - Master Admission Register`,
    Subject: 'Student Admissions & Online Applications',
    CreatedDate: new Date(),
  };
  XLSX.utils.book_append_sheet(workbook, studentSheet, 'Admitted Students');
  XLSX.utils.book_append_sheet(workbook, onlineSheet, 'Online Applications');
  XLSX.utils.book_append_sheet(workbook, summarySheet, 'Summary');

  return {
    workbook,
    stats: {
      filename: MASTER_EXCEL_FILENAME,
      totalAdmitted: students.length,
      totalOnlineApplications: onlineApps.length,
      pendingApplications: pendingCount,
      approvedApplications: approvedCount,
      rejectedApplications: rejectedCount,
      lastSyncedAt: nowIso,
    },
  };
}

export function syncMasterAdmissionsExcel(): MasterExcelStats {
  const { workbook, stats } = buildWorkbook();
  const buffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
  const tmpPath = path.resolve(DATA_DIR, `.${MASTER_EXCEL_FILENAME}.tmp`);
  if (!tmpPath.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid temporary Excel path');
  }
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(tmpPath, buffer);
  fs.renameSync(tmpPath, MASTER_EXCEL_PATH);
  return {
    ...stats,
    fileExists: true,
    fileSizeBytes: buffer.byteLength,
  };
}

export function getMasterExcelBufferAndSync(): { buffer: Buffer; stats: MasterExcelStats } {
  const stats = syncMasterAdmissionsExcel();
  const buffer = fs.readFileSync(MASTER_EXCEL_PATH);
  return { buffer, stats };
}

export function getMasterExcelStatus(): MasterExcelStats {
  const totalAdmitted = (db.prepare('SELECT COUNT(*) as cnt FROM students').get() as { cnt: number }).cnt;
  const counts = db
    .prepare(
      `SELECT
        COUNT(*) as total,
        SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) as pending,
        SUM(CASE WHEN status = 'approved' THEN 1 ELSE 0 END) as approved,
        SUM(CASE WHEN status = 'rejected' THEN 1 ELSE 0 END) as rejected
       FROM online_admissions`
    )
    .get() as { total: number; pending: number | null; approved: number | null; rejected: number | null };

  let fileExists = false;
  let fileSizeBytes = 0;
  let lastSyncedAt = '';
  try {
    const st = fs.statSync(MASTER_EXCEL_PATH);
    fileExists = st.isFile();
    fileSizeBytes = st.size;
    lastSyncedAt = st.mtime.toISOString();
  } catch {
    fileExists = false;
  }

  return {
    filename: MASTER_EXCEL_FILENAME,
    totalAdmitted,
    totalOnlineApplications: counts.total || 0,
    pendingApplications: counts.pending || 0,
    approvedApplications: counts.approved || 0,
    rejectedApplications: counts.rejected || 0,
    lastSyncedAt,
    fileExists,
    fileSizeBytes,
  };
}
