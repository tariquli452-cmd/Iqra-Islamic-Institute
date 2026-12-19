export type UserRole = 'admin' | 'teacher' | 'student';
export type Language = 'bn' | 'en';

export interface AuthUser {
  role: UserRole;
  id: number;
  code: string;
  name: string;
  class_name?: string;
}

export interface SchoolSettings {
  id?: number;
  school_name: string;
  address: string;
  phone: string;
  email: string;
  logo_url: string;
  academic_session: string;
  principal_name: string;
  registration_no?: string;
  headmaster_signature_url?: string;
  upi_id?: string;
  upi_payee_name?: string;
  payment_qr_url?: string;
  admission_fee_amount?: number;
  admission_fee_note?: string;
  updated_at?: string;
}

export interface Student {
  id: number;
  student_code: string;
  roll_no: string;
  name: string;
  dob: string;
  class_name: string;
  father_name: string;
  mother_name: string;
  father_occupation: string;
  phone: string;
  email?: string;
  aadhaar_no: string;
  blood_group: string;
  address: string;
  photo_url: string;
  fee_due?: number;
  fee_due_note?: string;
  admission_date: string;
  created_at?: string;
  has_password?: number;
}

export interface Teacher {
  id: number;
  teacher_code: string;
  name: string;
  phone: string;
  email: string;
  address: string;
  qualification: string;
  studied_subject: string;
  highest_education: string;
  experience: string;
  designation: string;
  joining_date: string;
  salary: string;
  photo_url: string;
  created_at?: string;
  has_password?: number;
}

export interface Subject {
  id?: number;
  code: string;
  name: string;
  name_bn: string;
  class_scope: string;
  full_marks_t1: number;
  full_marks_t2: number;
  full_marks_annual: number;
  sort_order: number;
}

export type ExamTerm = 'first_term' | 'second_term' | 'annual';

export interface MarkRecord {
  id: number;
  student_id: number;
  subject_id: number;
  exam_term: ExamTerm;
  marks_obtained: number;
  max_marks: number;
  remarks: string;
  updated_by: string;
  updated_at: string;
  subject_code?: string;
  subject_name?: string;
  subject_name_bn?: string;
}

export interface FeeReceipt {
  id: number;
  receipt_no: string;
  student_id: number;
  fee_month: string;
  tuition_fee: number;
  admission_fee: number;
  exam_fee: number;
  book_fee: number;
  other_fee: number;
  total_amount: number;
  payment_mode: string;
  payment_date: string;
  transaction_ref?: string;
  notes: string;
  student_name?: string;
  roll_no?: string;
  class_name?: string;
  student_code?: string;
  father_name?: string;
  phone?: string;
}

export interface PaymentRequest {
  id: number;
  student_id: number;
  fee_month: string;
  amount: number;
  upi_id: string;
  transaction_ref: string;
  payer_note: string;
  status: 'pending' | 'approved' | 'rejected';
  receipt_no: string;
  reviewed_by: string;
  reviewed_at: string;
  created_at: string;
  student_name?: string;
  roll_no?: string;
  class_name?: string;
  student_code?: string;
  fee_due?: number;
}

export interface RoutineItem {
  id?: number;
  class_name: string;
  day_name: string;
  period_no: number;
  time_slot: string;
  subject_name: string;
  teacher_name: string;
}

export interface AdmitScheduleRow {
  date: string;
  day: string;
  time: string;
  subject: string;
}

export interface AdmitSchedule {
  class_name: string;
  exam_term: ExamTerm;
  exam_title: string;
  section_name: string;
  room_no: string;
  result_date: string;
  exam_center?: string;
  reporting_time?: string;
  instructions?: string;
  rows: AdmitScheduleRow[];
}

export interface AdminEmailEntry {
  id: number;
  email: string;
  label: string;
  created_at: string;
}

export interface AdminAccountInfo {
  username: string;
  email: string;
  display_name: string;
  school_email: string;
  usesEnvPasscode: boolean;
  extraEmails: AdminEmailEntry[];
}

export type AttendanceStatus = 'present' | 'absent' | 'late';

export interface AttendanceRecord {
  id?: number;
  student_id: number;
  class_name: string;
  att_date: string;
  status: AttendanceStatus;
  note: string;
  marked_by?: string;
  updated_at?: string;
}

export interface MonthlyAttendanceSummary {
  student_id: number;
  student_code: string;
  roll_no: string;
  name: string;
  class_name: string;
  present_days: number;
  absent_days: number;
  late_days: number;
  total_marked: number;
}

export type NoticeCategory = 'general' | 'exam' | 'holiday' | 'urgent';
export type NoticeAudience = 'all' | 'teachers' | 'students';

export interface SchoolNotice {
  id: number;
  title: string;
  body: string;
  category: NoticeCategory;
  audience: NoticeAudience;
  notice_date: string;
  created_by: string;
  created_at: string;
}

export type NavTab =
  | 'dashboard'
  | 'admission'
  | 'students'
  | 'attendance'
  | 'teachers'
  | 'fees'
  | 'subjects'
  | 'marks'
  | 'marksheet'
  | 'admit'
  | 'qrscanner'
  | 'idcard'
  | 'certificates'
  | 'routine'
  | 'notices'
  | 'settings'
  | 'sheets';

export interface OnlineAdmission {
  id: number;
  application_no: string;
  admission_serial?: number;
  assigned_roll_no?: string;
  name: string;
  dob: string;
  class_name: string;
  father_name: string;
  mother_name: string;
  father_occupation: string;
  phone: string;
  email: string;
  aadhaar_no: string;
  blood_group: string;
  address: string;
  previous_school: string;
  photo_url: string;
  status: 'pending' | 'approved' | 'rejected';
  student_code: string;
  payment_amount?: number;
  payment_mode?: string;
  transaction_ref?: string;
  payment_status?: 'free' | 'submitted' | 'pending_cash' | 'verified' | string;
  payer_note?: string;
  payment_proof_url?: string;
  admin_note: string;
  reviewed_by?: string;
  reviewed_at?: string;
  created_at: string;
  has_password?: number;
}

export interface PublicApplicant {
  id: number;
  name: string;
  phone: string;
  email: string;
}

export interface AdmissionConfig {
  school: SchoolSettings;
  nextAdmissionSerial: number;
  nextStudentCode: string;
  nextRollByClass: Record<string, string>;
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
