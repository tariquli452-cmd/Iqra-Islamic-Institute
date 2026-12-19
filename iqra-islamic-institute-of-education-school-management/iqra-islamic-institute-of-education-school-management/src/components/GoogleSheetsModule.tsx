import { useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FolderOpen,
  LogOut,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { t } from '../i18n';
import {
  clearGoogleAccessToken,
  getCurrentGoogleUser,
  getGoogleAccessToken,
  googleSignIn,
  googleSignOut,
  initGoogleAuth,
} from '../lib/googleAuth';
import {
  createSpreadsheet,
  ensureSheetTab,
  extractSpreadsheetId,
  getSpreadsheetMetadata,
  listSpreadsheets,
  overwriteSheetTabValues,
  readSheetValues,
  trashDriveSpreadsheet,
  WorkspaceAuthError,
  type DriveSpreadsheetFile,
  type SpreadsheetMetadata,
} from '../lib/googleSheets';
import type {
  FeeReceipt,
  Language,
  SchoolSettings,
  Student,
  Subject,
  Teacher,
  UserRole,
} from '../types';

interface GoogleSheetsModuleProps {
  settings: SchoolSettings;
  students: Student[];
  teachers: Teacher[];
  subjects: Subject[];
  role: UserRole;
  lang: Language;
  onRefreshStudents: () => Promise<void>;
}

type SyncDataset = 'students' | 'teachers' | 'subjects' | 'fees';

interface PendingConfirmation {
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: () => Promise<void>;
}

function GoogleSignInButton({
  onClick,
  disabled,
  label,
}: {
  onClick: () => void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="gsi-material-button"
    >
      <div className="gsi-material-button-state" />
      <div className="gsi-material-button-content-wrapper">
        <div className="gsi-material-button-icon">
          <svg
            version="1.1"
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 48 48"
            style={{ display: 'block' }}
          >
            <path
              fill="#EA4335"
              d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
            />
            <path
              fill="#4285F4"
              d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
            />
            <path
              fill="#FBBC05"
              d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
            />
            <path
              fill="#34A853"
              d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
            />
            <path fill="none" d="M0 0h48v48H0z" />
          </svg>
        </div>
        <span className="gsi-material-button-contents">{label}</span>
        <span style={{ display: 'none' }}>{label}</span>
      </div>
    </button>
  );
}

export default function GoogleSheetsModule({
  settings,
  students,
  teachers,
  subjects,
  role,
  lang,
  onRefreshStudents,
}: GoogleSheetsModuleProps) {
  const [needsAuth, setNeedsAuth] = useState<boolean>(() => !getGoogleAccessToken());
  const [googleUser, setGoogleUser] = useState<User | null>(() => getCurrentGoogleUser());
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  const [files, setFiles] = useState<DriveSpreadsheetFile[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [fileSearch, setFileSearch] = useState('');
  const [manualIdInput, setManualIdInput] = useState('');
  const [newSheetTitle, setNewSheetTitle] = useState(
    `${settings.school_name.split('·')[0].trim()} - ${settings.academic_session}`
  );

  const [selectedMeta, setSelectedMeta] = useState<SpreadsheetMetadata | null>(null);
  const [selectedTab, setSelectedTab] = useState<string>('');
  const [sheetRows, setSheetRows] = useState<string[][]>([]);
  const [loadingSheet, setLoadingSheet] = useState(false);
  const [busyAction, setBusyAction] = useState(false);

  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirmation | null>(null);

  const handleWorkspaceError = useCallback((err: unknown, fallback: string) => {
    if (err instanceof WorkspaceAuthError) {
      clearGoogleAccessToken();
      setNeedsAuth(true);
    }
    setMessage({
      type: 'error',
      text: err instanceof Error ? err.message : fallback,
    });
  }, []);

  const loadDriveSpreadsheets = useCallback(async () => {
    const token = getGoogleAccessToken();
    if (!token) {
      setNeedsAuth(true);
      return;
    }
    setLoadingFiles(true);
    try {
      const list = await listSpreadsheets(token);
      setFiles(list);
    } catch (err) {
      handleWorkspaceError(err, 'Failed to load Google Sheets from Drive.');
    } finally {
      setLoadingFiles(false);
    }
  }, [handleWorkspaceError]);

  useEffect(() => {
    const unsub = initGoogleAuth(
      (usr) => {
        setGoogleUser(usr);
        setNeedsAuth(false);
      },
      () => {
        setGoogleUser(null);
        setNeedsAuth(true);
      }
    );
    if (getGoogleAccessToken()) {
      loadDriveSpreadsheets();
    }
    return () => unsub();
  }, [loadDriveSpreadsheets]);

  const handleGoogleLogin = async () => {
    setIsLoggingIn(true);
    setMessage(null);
    try {
      const result = await googleSignIn();
      setGoogleUser(result.user);
      setNeedsAuth(false);
      await loadDriveSpreadsheets();
    } catch (err) {
      setMessage({
        type: 'error',
        text: err instanceof Error ? err.message : t(lang, 'Google লগইন ব্যর্থ হয়েছে।', 'Google sign-in failed.'),
      });
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleGoogleLogout = async () => {
    await googleSignOut();
    setGoogleUser(null);
    setNeedsAuth(true);
    setFiles([]);
    setSelectedMeta(null);
    setSelectedTab('');
    setSheetRows([]);
  };

  const openSpreadsheet = useCallback(
    async (spreadsheetId: string, preferredTab?: string) => {
      const token = getGoogleAccessToken();
      if (!token) {
        setNeedsAuth(true);
        return;
      }
      setLoadingSheet(true);
      setMessage(null);
      try {
        const meta = await getSpreadsheetMetadata(token, spreadsheetId);
        setSelectedMeta(meta);
        const targetTab =
          (preferredTab && meta.sheets.some((s) => s.title === preferredTab) ? preferredTab : null) ||
          meta.sheets[0]?.title ||
          '';
        setSelectedTab(targetTab);
        if (targetTab) {
          const values = await readSheetValues(token, meta.spreadsheetId, targetTab);
          setSheetRows(values);
        } else {
          setSheetRows([]);
        }
      } catch (err) {
        handleWorkspaceError(err, 'Unable to open Google Spreadsheet.');
      } finally {
        setLoadingSheet(false);
      }
    },
    [handleWorkspaceError]
  );

  const handleSelectTab = async (tabTitle: string) => {
    if (!selectedMeta) return;
    const token = getGoogleAccessToken();
    if (!token) {
      setNeedsAuth(true);
      return;
    }
    setSelectedTab(tabTitle);
    setLoadingSheet(true);
    try {
      const values = await readSheetValues(token, selectedMeta.spreadsheetId, tabTitle);
      setSheetRows(values);
    } catch (err) {
      handleWorkspaceError(err, 'Failed to read tab values.');
    } finally {
      setLoadingSheet(false);
    }
  };

  const buildDatasetPayload = async (
    dataset: SyncDataset
  ): Promise<{ tabTitle: string; rows: Array<Array<string | number>>; count: number }> => {
    if (dataset === 'students') {
      const header = [
        'Student ID',
        'Roll No',
        'Name',
        'Class',
        'DOB',
        "Father's Name",
        "Mother's Name",
        "Father's Occupation",
        'Phone',
        'Aadhaar No',
        'Blood Group',
        'Address',
        'Admission Date',
      ];
      const body = students.map((s) => [
        s.student_code,
        s.roll_no,
        s.name,
        s.class_name,
        s.dob,
        s.father_name,
        s.mother_name || '',
        s.father_occupation || '',
        s.phone,
        s.aadhaar_no || '',
        s.blood_group || '',
        s.address,
        s.admission_date,
      ]);
      return { tabTitle: 'Students', rows: [header, ...body], count: students.length };
    }

    if (dataset === 'teachers') {
      const header = [
        'Teacher ID',
        'Name',
        'Designation',
        'Phone',
        'Email',
        'Qualification',
        'Studied Subject',
        'Highest Education',
        'Experience',
        'Joining Date',
        'Salary',
        'Address',
      ];
      const body = teachers.map((tc) => [
        tc.teacher_code,
        tc.name,
        tc.designation,
        tc.phone,
        tc.email || '',
        tc.qualification,
        tc.studied_subject,
        tc.highest_education,
        tc.experience,
        tc.joining_date,
        tc.salary || '',
        tc.address || '',
      ]);
      return { tabTitle: 'Teachers', rows: [header, ...body], count: teachers.length };
    }

    if (dataset === 'subjects') {
      const header = ['Code', 'Subject Name', 'Bengali Name', 'Class Scope', '1st Term Max', '2nd Term Max', 'Annual Max'];
      const body = subjects.map((sub) => [
        sub.code,
        sub.name,
        sub.name_bn || '',
        sub.class_scope,
        sub.full_marks_t1,
        sub.full_marks_t2,
        sub.full_marks_annual,
      ]);
      return { tabTitle: 'Subjects', rows: [header, ...body], count: subjects.length };
    }

    const receipts = await apiFetch<FeeReceipt[]>('/api/fees');
    const header = [
      'Receipt No',
      'Student ID',
      'Student Name',
      'Class',
      'Roll No',
      'Fee Month',
      'Tuition Fee',
      'Admission Fee',
      'Exam Fee',
      'Book Fee',
      'Other Fee',
      'Total Amount',
      'Payment Mode',
      'Payment Date',
    ];
    const body = receipts.map((r) => [
      r.receipt_no,
      r.student_code || '',
      r.student_name || '',
      r.class_name || '',
      r.roll_no || '',
      r.fee_month,
      r.tuition_fee,
      r.admission_fee,
      r.exam_fee,
      r.book_fee,
      r.other_fee,
      r.total_amount,
      r.payment_mode,
      r.payment_date,
    ]);
    return { tabTitle: 'Fees', rows: [header, ...body], count: receipts.length };
  };

  const requestCreateSpreadsheet = () => {
    const title = newSheetTitle.trim();
    if (!title) return;

    setPendingConfirm({
      title: t(lang, 'নতুন Google Sheet তৈরি নিশ্চিত করুন', 'Confirm Creating New Google Sheet'),
      description: t(
        lang,
        `আপনার Google Drive-এ "${title}" নামে একটি নতুন স্প্রেডশিট তৈরি করা হবে (Students, Teachers, Fees, Subjects ট্যাবসহ)। আপনি কি চালিয়ে যেতে চান?`,
        `A new Google Spreadsheet named "${title}" with tabs (Students, Teachers, Fees, Subjects) will be created in your Google Drive. Proceed?`
      ),
      confirmLabel: t(lang, 'তৈরি করুন', 'Create Spreadsheet'),
      onConfirm: async () => {
        const token = getGoogleAccessToken();
        if (!token) {
          setNeedsAuth(true);
          return;
        }
        const meta = await createSpreadsheet(token, title, ['Students', 'Teachers', 'Fees', 'Subjects']);
        await loadDriveSpreadsheets();
        setSelectedMeta(meta);
        setSelectedTab(meta.sheets[0]?.title || 'Students');
        setSheetRows([]);
        setMessage({
          type: 'success',
          text: t(lang, `"${meta.title}" তৈরি হয়েছে।`, `Created Google Spreadsheet "${meta.title}".`),
        });
      },
    });
  };

  const requestSyncToSheet = async (dataset: SyncDataset, useCurrentTab = false) => {
    if (!selectedMeta) return;
    setMessage(null);
    try {
      const payload = await buildDatasetPayload(dataset);
      const targetTab = useCurrentTab && selectedTab ? selectedTab : payload.tabTitle;

      setPendingConfirm({
        title: t(lang, 'Google Sheet আপডেট নিশ্চিত করুন', 'Confirm Updating Google Sheet'),
        description: t(
          lang,
          `"${selectedMeta.title}" ফাইলের "${targetTab}" ট্যাবের বর্তমান ডেটা মুছে নতুন ${payload.count}টি রেকর্ড (${payload.rows.length} সারি) লেখা হবে। আপনি কি নিশ্চিত?`,
          `This will overwrite existing content in tab "${targetTab}" of "${selectedMeta.title}" with ${payload.count} record(s) (${payload.rows.length} rows including header). Continue?`
        ),
        confirmLabel: t(lang, 'সিঙ্ক / আপডেট করুন', 'Confirm & Sync'),
        onConfirm: async () => {
          const token = getGoogleAccessToken();
          if (!token) {
            setNeedsAuth(true);
            return;
          }
          const updatedMeta = await ensureSheetTab(token, selectedMeta, targetTab);
          setSelectedMeta(updatedMeta);
          const result = await overwriteSheetTabValues(
            token,
            updatedMeta.spreadsheetId,
            targetTab,
            payload.rows
          );
          setSelectedTab(targetTab);
          const freshRows = await readSheetValues(token, updatedMeta.spreadsheetId, targetTab);
          setSheetRows(freshRows);
          setMessage({
            type: 'success',
            text: t(
              lang,
              `"${targetTab}" ট্যাবে ${result.updatedRows}টি সারি সফলভাবে সিঙ্ক হয়েছে!`,
              `Synced ${result.updatedRows} row(s) to tab "${targetTab}".`
            ),
          });
        },
      });
    } catch (err) {
      handleWorkspaceError(err, 'Failed to prepare sync payload.');
    }
  };

  const requestTrashSpreadsheet = (file: DriveSpreadsheetFile) => {
    setPendingConfirm({
      title: t(lang, 'স্প্রেডশিট ট্র্যাশে পাঠান', 'Move Spreadsheet to Trash?'),
      description: t(
        lang,
        `আপনি কি "${file.name}" ফাইলটি আপনার Google Drive-এর ট্র্যাশে পাঠাতে চান?`,
        `Are you sure you want to move "${file.name}" to your Google Drive trash?`
      ),
      confirmLabel: t(lang, 'ট্র্যাশে পাঠান', 'Move to Trash'),
      destructive: true,
      onConfirm: async () => {
        const token = getGoogleAccessToken();
        if (!token) {
          setNeedsAuth(true);
          return;
        }
        await trashDriveSpreadsheet(token, file.id);
        if (selectedMeta?.spreadsheetId === file.id) {
          setSelectedMeta(null);
          setSelectedTab('');
          setSheetRows([]);
        }
        await loadDriveSpreadsheets();
        setMessage({
          type: 'success',
          text: t(lang, `"${file.name}" ট্র্যাশে পাঠানো হয়েছে।`, `Moved "${file.name}" to trash.`),
        });
      },
    });
  };

  const requestImportStudentsFromSheet = () => {
    if (!selectedMeta || !selectedTab || sheetRows.length < 2) return;
    const headers = sheetRows[0].map((h) => String(h || '').trim());
    const dataRows = sheetRows.slice(1).filter((r) => r.some((cell) => String(cell || '').trim() !== ''));
    if (dataRows.length === 0) return;

    const mappedRows = dataRows.map((row) => {
      const obj: Record<string, string> = {};
      headers.forEach((header, idx) => {
        if (header) obj[header] = String(row[idx] ?? '').trim();
      });
      return obj;
    });

    setPendingConfirm({
      title: t(lang, 'Google Sheet থেকে শিক্ষার্থী ইমপোর্ট', 'Import Students from Google Sheet'),
      description: t(
        lang,
        `"${selectedMeta.title}" → "${selectedTab}" থেকে ${mappedRows.length}টি সারি স্কুলের শিক্ষার্থী ডাটাবেজে ইমপোর্ট/আপডেট করা হবে। এগিয়ে যাবেন?`,
        `Import or update ${mappedRows.length} student row(s) from "${selectedMeta.title}" (${selectedTab}) into the school database?`
      ),
      confirmLabel: t(lang, 'ইমপোর্ট করুন', 'Import Students'),
      onConfirm: async () => {
        const res = await apiFetch<{ imported: number }>('/api/students/import', {
          method: 'POST',
          body: JSON.stringify({ rows: mappedRows }),
        });
        await onRefreshStudents();
        setMessage({
          type: 'success',
          text: t(
            lang,
            `Google Sheet থেকে ${res.imported} জন শিক্ষার্থী ইমপোর্ট হয়েছে!`,
            `Imported ${res.imported} student(s) from Google Sheets.`
          ),
        });
      },
    });
  };

  const filteredFiles = useMemo(() => {
    const q = fileSearch.trim().toLowerCase();
    if (!q) return files;
    return files.filter((f) => f.name.toLowerCase().includes(q));
  }, [files, fileSearch]);

  const executeConfirmedAction = async () => {
    if (!pendingConfirm) return;
    setBusyAction(true);
    setMessage(null);
    try {
      await pendingConfirm.onConfirm();
      setPendingConfirm(null);
    } catch (err) {
      setPendingConfirm(null);
      handleWorkspaceError(err, 'Operation failed.');
    } finally {
      setBusyAction(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Card */}
      <div className="bg-white border border-[#1D1D1B]/12 p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#535C4B]">
            Google Workspace // Drive & Sheets Sync
          </p>
          <h2 className="font-['Cormorant_Garamond',Hind_Siliguri,Georgia,serif] text-2xl sm:text-3xl font-semibold text-[#1D1D1B] mt-1">
            {t(lang, 'গুগল শিটস ইন্টিগ্রেশন ও ডাটা সিঙ্ক', 'Google Sheets Integration & Sync')}
          </h2>
          <p className="text-xs text-[#1D1D1B]/60 mt-1">
            {t(
              lang,
              'সরাসরি Google Drive থেকে স্প্রেডশিট দেখুন, নতুন শিট তৈরি করুন এবং স্টুডেন্ট, টিচার, ফি ও সাবজেক্ট ডেটা সিঙ্ক করুন।',
              'Browse spreadsheets in Google Drive, create new sheets, sync school records, and import student rosters directly.'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {needsAuth ? (
            <GoogleSignInButton
              onClick={handleGoogleLogin}
              disabled={isLoggingIn}
              label={
                isLoggingIn
                  ? t(lang, 'সংযুক্ত হচ্ছে...', 'Connecting...')
                  : t(lang, 'Sign in with Google', 'Sign in with Google')
              }
            />
          ) : (
            <div className="flex items-center gap-3 bg-[#F2EFEB] border border-[#1D1D1B]/12 px-4 py-2.5">
              {googleUser?.photoURL && (
                <img
                  src={googleUser.photoURL}
                  alt={googleUser.displayName || 'Google Account'}
                  referrerPolicy="no-referrer"
                  className="w-7 h-7 rounded-full object-cover border border-[#1D1D1B]/15"
                />
              )}
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#1D1D1B] truncate">
                  {googleUser?.displayName || 'Google Connected'}
                </p>
                <p className="font-mono text-[10px] text-[#535C4B] truncate">
                  {googleUser?.email || 'Authorized Session'}
                </p>
              </div>
              <button
                type="button"
                onClick={handleGoogleLogin}
                disabled={isLoggingIn}
                className="ml-2 px-2.5 py-1.5 border border-[#535C4B]/30 bg-[#535C4B] text-[10px] font-mono uppercase tracking-wider text-white hover:bg-[#3f4638] flex items-center gap-1 disabled:opacity-50"
              >
                <RefreshCw className="w-3 h-3" />
                <span>{t(lang, 'মেল পরিবর্তন', 'Switch Mail')}</span>
              </button>
              <button
                type="button"
                onClick={handleGoogleLogout}
                className="px-2.5 py-1.5 border border-[#1D1D1B]/15 bg-white text-[10px] font-mono uppercase tracking-wider text-[#1D1D1B]/80 hover:border-[#1D1D1B] flex items-center gap-1"
              >
                <LogOut className="w-3 h-3" />
                <span>{t(lang, 'বিচ্ছিন্ন', 'Disconnect')}</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {message && (
        <div
          className={`px-4 py-3 border text-xs font-medium flex items-center gap-2 ${
            message.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          {message.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          )}
          <span>{message.text}</span>
        </div>
      )}

      {needsAuth ? (
        <div className="bg-white border border-[#1D1D1B]/12 p-10 text-center space-y-4">
          <div className="w-12 h-12 mx-auto bg-[#F2EFEB] border border-[#1D1D1B]/12 flex items-center justify-center text-[#535C4B]">
            <FileSpreadsheet className="w-6 h-6" />
          </div>
          <h3 className="font-['Cormorant_Garamond',Hind_Siliguri,Georgia,serif] text-2xl font-semibold text-[#1D1D1B]">
            {t(lang, 'Google অ্যাকাউন্ট সংযুক্ত করুন', 'Connect Your Google Account')}
          </h3>
          <p className="text-xs text-[#1D1D1B]/65 max-w-md mx-auto leading-relaxed">
            {t(
              lang,
              'আপনার Google Drive-এর স্প্রেডশিট পড়তে ও আপডেট করতে উপরের অথবা নিচের "Sign in with Google" বাটনে ক্লিক করে অনুমতি দিন।',
              'Click "Sign in with Google" to browse your Drive spreadsheets, create school sheets, and sync data securely.'
            )}
          </p>
          <div className="pt-2">
            <GoogleSignInButton
              onClick={handleGoogleLogin}
              disabled={isLoggingIn}
              label={
                isLoggingIn
                  ? t(lang, 'সংযুক্ত হচ্ছে...', 'Connecting...')
                  : 'Sign in with Google'
              }
            />
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Left Panel: Drive Spreadsheets & Create New */}
          <div className="xl:col-span-4 space-y-4">
            {/* Create New Spreadsheet */}
            <div className="bg-white border border-[#1D1D1B]/12 p-5 space-y-3">
              <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#535C4B]">
                {t(lang, 'নতুন গুগল শিট তৈরি', 'Create New Spreadsheet')}
              </p>
              <input
                type="text"
                value={newSheetTitle}
                onChange={(e) => setNewSheetTitle(e.target.value)}
                placeholder={t(lang, 'শিটের নাম লিখুন', 'Spreadsheet title')}
                className="w-full px-3 py-2 text-xs border border-[#1D1D1B]/15 bg-[#F2EFEB]/40 focus:outline-none focus:border-[#535C4B]"
              />
              <button
                type="button"
                onClick={requestCreateSpreadsheet}
                disabled={busyAction || !newSheetTitle.trim()}
                className="w-full py-2.5 px-4 bg-[#535C4B] hover:bg-[#434B3C] text-white font-mono text-[11px] uppercase tracking-[0.12em] disabled:opacity-50 flex items-center justify-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t(lang, 'নতুন Google Sheet তৈরি করুন', 'Create School Spreadsheet')}</span>
              </button>
            </div>

            {/* Open by URL / ID */}
            <div className="bg-white border border-[#1D1D1B]/12 p-5 space-y-2.5">
              <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#535C4B]">
                {t(lang, 'URL বা ID দিয়ে খুলুন', 'Open by Sheet URL or ID')}
              </p>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={manualIdInput}
                  onChange={(e) => setManualIdInput(e.target.value)}
                  placeholder="https://docs.google.com/spreadsheets/d/..."
                  className="flex-1 min-w-0 px-3 py-2 text-xs border border-[#1D1D1B]/15 font-mono focus:outline-none focus:border-[#535C4B]"
                />
                <button
                  type="button"
                  onClick={() => {
                    const id = extractSpreadsheetId(manualIdInput);
                    if (id) openSpreadsheet(id);
                  }}
                  disabled={!manualIdInput.trim() || loadingSheet}
                  className="px-3 py-2 bg-[#1D1D1B] text-white font-mono text-[10px] uppercase tracking-wider disabled:opacity-50 shrink-0"
                >
                  {t(lang, 'খুলুন', 'Open')}
                </button>
              </div>
            </div>

            {/* Drive File List */}
            <div className="bg-white border border-[#1D1D1B]/12 overflow-hidden">
              <div className="px-4 py-3 border-b border-[#1D1D1B]/10 flex items-center justify-between bg-[#F2EFEB]/50">
                <div className="flex items-center gap-2">
                  <FolderOpen className="w-4 h-4 text-[#535C4B]" />
                  <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#1D1D1B] font-semibold">
                    {t(lang, 'আপনার Drive শিটস', 'Your Drive Spreadsheets')}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={loadDriveSpreadsheets}
                  disabled={loadingFiles}
                  className="p-1.5 border border-[#1D1D1B]/15 bg-white text-[#1D1D1B]/70 hover:text-[#1D1D1B]"
                  title={t(lang, 'রিফ্রেশ করুন', 'Refresh')}
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingFiles ? 'animate-spin' : ''}`} />
                </button>
              </div>

              <div className="p-3 border-b border-[#1D1D1B]/10">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#1D1D1B]/40 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={fileSearch}
                    onChange={(e) => setFileSearch(e.target.value)}
                    placeholder={t(lang, 'শিট খুঁজুন...', 'Search sheets...')}
                    className="w-full pl-8 pr-3 py-1.5 text-xs border border-[#1D1D1B]/12 focus:outline-none focus:border-[#535C4B]"
                  />
                </div>
              </div>

              <div className="max-h-[380px] overflow-y-auto divide-y divide-[#1D1D1B]/8">
                {loadingFiles ? (
                  <div className="p-6 text-center text-xs text-[#1D1D1B]/50">
                    {t(lang, 'লোড হচ্ছে...', 'Loading spreadsheets...')}
                  </div>
                ) : filteredFiles.length > 0 ? (
                  filteredFiles.map((file) => {
                    const isSelected = selectedMeta?.spreadsheetId === file.id;
                    return (
                      <div
                        key={file.id}
                        className={`px-4 py-3 flex items-center justify-between gap-2 transition-colors ${
                          isSelected ? 'bg-[#535C4B]/10' : 'hover:bg-[#F2EFEB]/50'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => openSpreadsheet(file.id)}
                          className="min-w-0 flex-1 text-left"
                        >
                          <p className="text-xs font-semibold text-[#1D1D1B] truncate">
                            {file.name}
                          </p>
                          <p className="font-mono text-[10px] text-[#1D1D1B]/50 mt-0.5">
                            {file.modifiedTime
                              ? new Date(file.modifiedTime).toLocaleDateString()
                              : file.id.slice(0, 14)}
                          </p>
                        </button>
                        <button
                          type="button"
                          onClick={() => requestTrashSpreadsheet(file)}
                          title={t(lang, 'ট্র্যাশে পাঠান', 'Move to trash')}
                          className="p-1.5 text-red-700/70 hover:text-red-800 hover:bg-red-50 shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })
                ) : (
                  <div className="p-6 text-center text-xs text-[#1D1D1B]/50">
                    {t(lang, 'কোনো স্প্রেডশিট পাওয়া যায়নি।', 'No spreadsheets found in Drive.')}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Right Panel: Selected Spreadsheet & Sync Actions */}
          <div className="xl:col-span-8 space-y-5">
            {selectedMeta ? (
              <>
                <div className="bg-white border border-[#1D1D1B]/12 p-5 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#1D1D1B]/10 pb-4">
                    <div>
                      <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#535C4B]">
                        {t(lang, 'নির্বাচিত স্প্রেডশিট', 'Active Spreadsheet')}
                      </p>
                      <h3 className="font-['Cormorant_Garamond',Hind_Siliguri,Georgia,serif] text-2xl font-semibold text-[#1D1D1B]">
                        {selectedMeta.title}
                      </h3>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openSpreadsheet(selectedMeta.spreadsheetId, selectedTab)}
                        disabled={loadingSheet}
                        className="px-3 py-1.5 border border-[#1D1D1B]/15 text-[11px] font-mono uppercase tracking-wider text-[#1D1D1B] hover:border-[#1D1D1B] flex items-center gap-1.5"
                      >
                        <RefreshCw className={`w-3 h-3 ${loadingSheet ? 'animate-spin' : ''}`} />
                        <span>{t(lang, 'রিফ্রেশ', 'Reload')}</span>
                      </button>
                      <a
                        href={selectedMeta.spreadsheetUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3 py-1.5 bg-[#1D1D1B] text-white text-[11px] font-mono uppercase tracking-wider flex items-center gap-1.5"
                      >
                        <ExternalLink className="w-3 h-3" />
                        <span>{t(lang, 'Google Sheets-এ খুলুন', 'Open Sheet')}</span>
                      </a>
                    </div>
                  </div>

                  {/* Dynamic Sheet Tabs */}
                  <div className="space-y-2">
                    <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#1D1D1B]/55">
                      {t(lang, 'শিট ট্যাব নির্বাচন করুন', 'Select Sheet Tab')}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {selectedMeta.sheets.map((tab) => (
                        <button
                          key={tab.sheetId}
                          type="button"
                          onClick={() => handleSelectTab(tab.title)}
                          className={`px-3 py-1.5 text-xs font-mono border transition-colors ${
                            selectedTab === tab.title
                              ? 'bg-[#535C4B] border-[#535C4B] text-white'
                              : 'bg-[#F2EFEB]/60 border-[#1D1D1B]/15 text-[#1D1D1B] hover:border-[#1D1D1B]'
                          }`}
                        >
                          {tab.title}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Export / Sync School Data TO Google Sheets */}
                  <div className="pt-2 border-t border-[#1D1D1B]/10 space-y-2.5">
                    <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#535C4B]">
                      {t(lang, 'স্কুলের ডেটা Google Sheet-এ পাঠান (Sync to Sheet)', 'Push School Data to Spreadsheet Tabs')}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => requestSyncToSheet('students')}
                        disabled={busyAction}
                        className="px-3.5 py-2 bg-[#535C4B] hover:bg-[#434B3C] text-white text-xs font-medium flex items-center gap-1.5 disabled:opacity-50"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>
                          {t(lang, `শিক্ষার্থী সিঙ্ক (${students.length})`, `Sync Students (${students.length})`)}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => requestSyncToSheet('teachers')}
                        disabled={busyAction}
                        className="px-3.5 py-2 border border-[#1D1D1B]/20 bg-[#F2EFEB] hover:bg-[#E7E3DC] text-[#1D1D1B] text-xs font-medium flex items-center gap-1.5 disabled:opacity-50"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>
                          {t(lang, `শিক্ষক সিঙ্ক (${teachers.length})`, `Sync Teachers (${teachers.length})`)}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => requestSyncToSheet('subjects')}
                        disabled={busyAction}
                        className="px-3.5 py-2 border border-[#1D1D1B]/20 bg-[#F2EFEB] hover:bg-[#E7E3DC] text-[#1D1D1B] text-xs font-medium flex items-center gap-1.5 disabled:opacity-50"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>
                          {t(lang, `সাবজেক্ট সিঙ্ক (${subjects.length})`, `Sync Subjects (${subjects.length})`)}
                        </span>
                      </button>

                      {role === 'admin' && (
                        <button
                          type="button"
                          onClick={() => requestSyncToSheet('fees')}
                          disabled={busyAction}
                          className="px-3.5 py-2 border border-[#1D1D1B]/20 bg-[#F2EFEB] hover:bg-[#E7E3DC] text-[#1D1D1B] text-xs font-medium flex items-center gap-1.5 disabled:opacity-50"
                        >
                          <Upload className="w-3.5 h-3.5" />
                          <span>{t(lang, 'ফি রিসিপ্ট সিঙ্ক', 'Sync Fee Receipts')}</span>
                        </button>
                      )}

                      {role === 'admin' && selectedTab && sheetRows.length >= 2 && (
                        <button
                          type="button"
                          onClick={requestImportStudentsFromSheet}
                          disabled={busyAction}
                          className="px-3.5 py-2 bg-[#1D1D1B] hover:bg-[#33332F] text-white text-xs font-medium flex items-center gap-1.5 disabled:opacity-50 ml-auto"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>
                            {t(
                              lang,
                              `"${selectedTab}" থেকে স্টুডেন্ট ইমপোর্ট`,
                              `Import Students from "${selectedTab}"`
                            )}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Live Sheet Data Preview Table */}
                <div className="bg-white border border-[#1D1D1B]/12 overflow-hidden">
                  <div className="px-5 py-3 border-b border-[#1D1D1B]/10 flex items-center justify-between bg-[#F2EFEB]/50">
                    <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#535C4B]">
                      {t(lang, `ট্যাব প্রিভিউ: ${selectedTab}`, `Tab Preview: ${selectedTab}`)}
                    </span>
                    <span className="font-mono text-[10px] text-[#1D1D1B]/60 tabular-nums">
                      {sheetRows.length} {t(lang, 'সারি', 'rows')}
                    </span>
                  </div>
                  <div className="overflow-x-auto max-h-[460px]">
                    {loadingSheet ? (
                      <div className="p-8 text-center text-xs text-[#1D1D1B]/50">
                        {t(lang, 'শিটের ডেটা লোড হচ্ছে...', 'Reading sheet rows...')}
                      </div>
                    ) : sheetRows.length > 0 ? (
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-[#1D1D1B]/10 bg-[#F2EFEB]/70 text-[#535C4B] font-mono text-[10px] uppercase">
                            <th className="py-2.5 px-3 border-r border-[#1D1D1B]/10">#</th>
                            {sheetRows[0].map((header, idx) => (
                              <th key={idx} className="py-2.5 px-3 whitespace-nowrap font-semibold">
                                {header || `Col ${idx + 1}`}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#1D1D1B]/8">
                          {sheetRows.slice(1).map((row, rIdx) => (
                            <tr key={rIdx} className="hover:bg-[#F2EFEB]/40">
                              <td className="py-2 px-3 font-mono text-[10px] text-[#1D1D1B]/45 border-r border-[#1D1D1B]/8 tabular-nums">
                                {rIdx + 1}
                              </td>
                              {sheetRows[0].map((_, cIdx) => (
                                <td key={cIdx} className="py-2 px-3 whitespace-nowrap text-[#1D1D1B]/85">
                                  {row[cIdx] ?? ''}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    ) : (
                      <div className="p-10 text-center text-xs text-[#1D1D1B]/50">
                        {t(
                          lang,
                          'এই ট্যাবে এখনো কোনো ডেটা নেই। উপরের সিঙ্ক বাটন ব্যবহার করে ডেটা পাঠান।',
                          'This tab is currently empty. Use the sync buttons above to populate it.'
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </>
            ) : (
              <div className="bg-white border border-[#1D1D1B]/12 p-12 text-center space-y-2">
                <FileSpreadsheet className="w-8 h-8 text-[#535C4B] mx-auto" />
                <h3 className="font-['Cormorant_Garamond',Hind_Siliguri,Georgia,serif] text-2xl font-semibold text-[#1D1D1B]">
                  {t(lang, 'বাম পাশ থেকে একটি Google Sheet বেছে নিন', 'Select a Google Spreadsheet')}
                </h3>
                <p className="text-xs text-[#1D1D1B]/60 max-w-md mx-auto">
                  {t(
                    lang,
                    'আপনার ড্রাইভের যেকোনো স্প্রেডশিটে ক্লিক করুন অথবা একটি নতুন স্কুল স্প্রেডশিট তৈরি করুন।',
                    'Choose an existing spreadsheet from your Drive list on the left, paste a Sheet URL, or create a new spreadsheet.'
                  )}
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Explicit User Confirmation Modal for Destructive / Mutating Workspace Operations */}
      {pendingConfirm && (
        <div className="fixed inset-0 z-50 bg-[#1D1D1B]/50 flex items-center justify-center p-4">
          <div className="bg-white border border-[#1D1D1B]/20 max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-start gap-3">
              <div
                className={`w-9 h-9 shrink-0 flex items-center justify-center ${
                  pendingConfirm.destructive
                    ? 'bg-red-50 text-red-700 border border-red-200'
                    : 'bg-[#F2EFEB] text-[#535C4B] border border-[#1D1D1B]/15'
                }`}
              >
                <AlertTriangle className="w-4 h-4" />
              </div>
              <div>
                <h4 className="font-['Cormorant_Garamond',Hind_Siliguri,Georgia,serif] text-xl font-semibold text-[#1D1D1B]">
                  {pendingConfirm.title}
                </h4>
                <p className="text-xs text-[#1D1D1B]/75 mt-1.5 leading-relaxed">
                  {pendingConfirm.description}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#1D1D1B]/10">
              <button
                type="button"
                onClick={() => setPendingConfirm(null)}
                disabled={busyAction}
                className="px-4 py-2 border border-[#1D1D1B]/15 text-xs font-mono uppercase tracking-wider text-[#1D1D1B] hover:bg-[#F2EFEB]"
              >
                {t(lang, 'বাতিল', 'Cancel')}
              </button>
              <button
                type="button"
                onClick={executeConfirmedAction}
                disabled={busyAction}
                className={`px-4 py-2 text-xs font-mono uppercase tracking-wider text-white disabled:opacity-50 ${
                  pendingConfirm.destructive
                    ? 'bg-red-700 hover:bg-red-800'
                    : 'bg-[#535C4B] hover:bg-[#434B3C]'
                }`}
              >
                {busyAction ? t(lang, 'চলছে...', 'Processing...') : pendingConfirm.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
