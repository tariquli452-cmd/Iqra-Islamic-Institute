import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import QRCode from 'qrcode';
import {
  CheckCircle2,
  Copy,
  Download,
  FileSpreadsheet,
  MessageCircle,
  Printer,
  RefreshCw,
  Save,
  Trash2,
  Upload,
  User,
  XCircle,
} from 'lucide-react';
import { apiFetch, compressImageFile, downloadAuthenticatedFile } from '../lib/api';
import { readRowsFromExcel } from '../lib/excel';
import { handleSmartPrint } from '../lib/printPdf';
import { buildWhatsAppUrl } from '../lib/whatsapp';
import { BLOOD_GROUPS, CLASS_LABELS_BN, CLASS_LIST, t } from '../i18n';
import type {
  Language,
  MasterExcelStats,
  OnlineAdmission,
  SchoolSettings,
  Student,
  UserRole,
} from '../types';
import SchoolHeaderBlock from './SchoolHeaderBlock';

interface AdmissionModuleProps {
  settings: SchoolSettings;
  students: Student[];
  role?: UserRole;
  lang: Language;
  initialPreviewStudent?: Student | null;
  onRefreshStudents: () => Promise<void>;
}

export default function AdmissionModule({
  settings,
  students,
  role = 'admin',
  lang,
  initialPreviewStudent = null,
  onRefreshStudents,
}: AdmissionModuleProps) {
  const excelInputRef = useRef<HTMLInputElement>(null);
  const a4SheetRef = useRef<HTMLDivElement>(null);
  const [printing, setPrinting] = useState(false);
  const [rollNo, setRollNo] = useState(initialPreviewStudent?.roll_no || '');
  const [name, setName] = useState(initialPreviewStudent?.name || '');
  const [dob, setDob] = useState(initialPreviewStudent?.dob || '');
  const [className, setClassName] = useState(initialPreviewStudent?.class_name || 'Nursery');
  const [fatherName, setFatherName] = useState(initialPreviewStudent?.father_name || '');
  const [motherName, setMotherName] = useState(initialPreviewStudent?.mother_name || '');
  const [fatherOccupation, setFatherOccupation] = useState(initialPreviewStudent?.father_occupation || '');
  const [phone, setPhone] = useState(initialPreviewStudent?.phone || '');
  const [email, setEmail] = useState(initialPreviewStudent?.email || '');
  const [aadhaarNo, setAadhaarNo] = useState(initialPreviewStudent?.aadhaar_no || '');
  const [bloodGroup, setBloodGroup] = useState(initialPreviewStudent?.blood_group || 'O+');
  const [address, setAddress] = useState(initialPreviewStudent?.address || '');
  const [photoUrl, setPhotoUrl] = useState(initialPreviewStudent?.photo_url || '');
  const [admissionDate, setAdmissionDate] = useState(
    initialPreviewStudent?.admission_date || new Date().toISOString().slice(0, 10)
  );
  const [password, setPassword] = useState('');
  const [feeDue, setFeeDue] = useState(String(initialPreviewStudent?.fee_due ?? 0));
  const [savedStudentCode, setSavedStudentCode] = useState(initialPreviewStudent?.student_code || '');
  const [qrDataUrl, setQrDataUrl] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [downloadingExcel, setDownloadingExcel] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [activeView, setActiveView] = useState<'form' | 'online'>('form');
  const [onlineApps, setOnlineApps] = useState<OnlineAdmission[]>([]);
  const [onlineFilter, setOnlineFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('pending');
  const [loadingOnline, setLoadingOnline] = useState(false);
  const [rollInputs, setRollInputs] = useState<Record<number, string>>({});
  const [actionBusyId, setActionBusyId] = useState<number | null>(null);
  const [excelStats, setExcelStats] = useState<MasterExcelStats | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [proofPreviewUrl, setProofPreviewUrl] = useState<string | null>(null);

  const onlineAdmissionUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/?admission=online` : '/?admission=online';

  const loadOnlineData = async () => {
    setLoadingOnline(true);
    try {
      const [apps, stats] = await Promise.all([
        apiFetch<OnlineAdmission[]>('/api/admissions/online'),
        apiFetch<MasterExcelStats>('/api/admissions/master-excel/status'),
      ]);
      setOnlineApps(apps);
      setExcelStats(stats);
    } catch {
      // Keep UI responsive on transient load errors
    } finally {
      setLoadingOnline(false);
    }
  };

  useEffect(() => {
    loadOnlineData();
  }, [students.length]);

  useEffect(() => {
    let active = true;
    const payload = [
      'STUDENT ADMISSION FORM',
      `School: ${settings.school_name}`,
      ...(settings.registration_no?.trim() ? [`Reg. No: ${settings.registration_no.trim()}`] : []),
      `Session: ${settings.academic_session}`,
      `Student ID: ${savedStudentCode || 'PENDING'}`,
      `Admission Date: ${admissionDate || '-'}`,
      `Name: ${name || '-'}`,
      `Roll No: ${rollNo || '-'}`,
      `Class: ${className}`,
      `DOB: ${dob || '-'}`,
      `Father: ${fatherName || '-'}`,
      `Mother: ${motherName || '-'}`,
      `Occupation: ${fatherOccupation || '-'}`,
      `Phone: ${phone || '-'}`,
      `Email: ${email || '-'}`,
      `Aadhaar: ${aadhaarNo || '-'}`,
      `Blood Group: ${bloodGroup || '-'}`,
      `Address: ${address || '-'}`,
    ].join('\n');

    QRCode.toDataURL(payload, {
      width: 220,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [
    settings.school_name,
    settings.registration_no,
    settings.academic_session,
    savedStudentCode,
    admissionDate,
    name,
    rollNo,
    className,
    dob,
    fatherName,
    motherName,
    fatherOccupation,
    phone,
    email,
    aadhaarNo,
    bloodGroup,
    address,
  ]);

  const handlePhotoChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file, 360);
      setPhotoUrl(dataUrl);
    } catch {
      setMessage({ type: 'error', text: t(lang, 'ছবি আপলোড ব্যর্থ হয়েছে।', 'Failed to load photo.') });
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setMessage(null);
    setSubmitting(true);
    try {
      const created = await apiFetch<Student>('/api/students', {
        method: 'POST',
        body: JSON.stringify({
          roll_no: rollNo,
          name,
          dob,
          class_name: className,
          father_name: fatherName,
          mother_name: motherName,
          father_occupation: fatherOccupation,
          phone,
          email,
          aadhaar_no: aadhaarNo,
          blood_group: bloodGroup,
          address,
          photo_url: photoUrl,
          admission_date: admissionDate,
          password,
          ...(role === 'admin' ? { fee_due: Math.max(0, Number(feeDue) || 0) } : {}),
        }),
      });
      setSavedStudentCode(created.student_code);
      setMessage({
        type: 'success',
        text: t(
          lang,
          `ছাত্র ভর্তি সম্পন্ন হয়েছে! স্টুডেন্ট আইডি: ${created.student_code}`,
          `Student admitted successfully! Student ID: ${created.student_code}`
        ),
      });
      await onRefreshStudents();
    } catch (err) {
      setMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to submit admission',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = () => {
    setRollNo('');
    setName('');
    setDob('');
    setClassName('Nursery');
    setFatherName('');
    setMotherName('');
    setFatherOccupation('');
    setPhone('');
    setEmail('');
    setAadhaarNo('');
    setBloodGroup('O+');
    setAddress('');
    setPhotoUrl('');
    setPassword('');
    setFeeDue('0');
    setSavedStudentCode('');
    setMessage(null);
  };

  const handleExportExcel = async () => {
    setDownloadingExcel(true);
    setMessage(null);
    try {
      const filename = await downloadAuthenticatedFile(
        '/api/admissions/master-excel',
        'school_admissions_master.xlsx'
      );
      setMessage({
        type: 'success',
        text: t(
          lang,
          `সব শিক্ষার্থীর ভর্তি তথ্য ও অনলাইন আবেদন একটিই এক্সেল ফাইলে (${filename}) ডাউনলোড হয়েছে।`,
          `All admitted students and online applications downloaded in one master Excel file (${filename}).`
        ),
      });
      await loadOnlineData();
    } catch (err) {
      setMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to download master Excel file.',
      });
    } finally {
      setDownloadingExcel(false);
    }
  };

  const handleCopyOnlineLink = async () => {
    try {
      await navigator.clipboard.writeText(onlineAdmissionUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      setMessage({
        type: 'success',
        text: `${t(lang, 'অনলাইন ভর্তি লিংক:', 'Online Admission Link:')} ${onlineAdmissionUrl}`,
      });
    }
  };

  const handleApproveOnline = async (app: OnlineAdmission) => {
    setActionBusyId(app.id);
    setMessage(null);
    try {
      const res = await apiFetch<{ student: Student; application: OnlineAdmission }>(
        `/api/admissions/online/${app.id}/approve`,
        {
          method: 'POST',
          body: JSON.stringify({
            roll_no: (rollInputs[app.id] || app.assigned_roll_no || '').trim(),
          }),
        }
      );
      setMessage({
        type: 'success',
        text: t(
          lang,
          `${res.student.name} সফলভাবে ভর্তি হয়েছে! স্টুডেন্ট আইডি: ${res.student.student_code}, রোল: ${res.student.roll_no} (এক্সেল ফাইলে আপডেট হয়েছে)`,
          `${res.student.name} admitted! ID: ${res.student.student_code}, Roll: ${res.student.roll_no} (Master Excel updated)`
        ),
      });
      await onRefreshStudents();
      await loadOnlineData();
    } catch (err) {
      setMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Approval failed',
      });
    } finally {
      setActionBusyId(null);
    }
  };

  const handleRejectOnline = async (app: OnlineAdmission) => {
    setActionBusyId(app.id);
    setMessage(null);
    try {
      await apiFetch(`/api/admissions/online/${app.id}/reject`, {
        method: 'POST',
        body: JSON.stringify({ admin_note: 'Rejected during verification' }),
      });
      setMessage({
        type: 'success',
        text: t(lang, `আবেদন (${app.application_no}) বাতিল করা হয়েছে।`, `Application (${app.application_no}) rejected.`),
      });
      await loadOnlineData();
    } catch (err) {
      setMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Reject failed',
      });
    } finally {
      setActionBusyId(null);
    }
  };

  const handleDeleteOnline = async (app: OnlineAdmission) => {
    setActionBusyId(app.id);
    setMessage(null);
    try {
      await apiFetch(`/api/admissions/online/${app.id}`, { method: 'DELETE' });
      await loadOnlineData();
    } catch (err) {
      setMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Delete failed',
      });
    } finally {
      setActionBusyId(null);
    }
  };

  const pendingOnlineCount = onlineApps.filter((a) => a.status === 'pending').length;
  const filteredOnlineApps =
    onlineFilter === 'all' ? onlineApps : onlineApps.filter((a) => a.status === onlineFilter);

  const handleImportExcel = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const rows = await readRowsFromExcel(file);
      if (rows.length === 0) {
        setMessage({ type: 'error', text: t(lang, 'এক্সেল ফাইলে কোনো তথ্য নেই।', 'No rows found in Excel file.') });
        return;
      }
      const res = await apiFetch<{ imported: number }>('/api/students/import', {
        method: 'POST',
        body: JSON.stringify({ rows }),
      });
      setMessage({
        type: 'success',
        text: t(lang, `${res.imported} জন শিক্ষার্থীর তথ্য ইমপোর্ট হয়েছে।`, `Imported ${res.imported} student records.`),
      });
      await onRefreshStudents();
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof Error ? err.message : 'Excel import failed' });
    } finally {
      if (excelInputRef.current) excelInputRef.current.value = '';
    }
  };

  const watermarkLines = Array.from({ length: 14 }, (_, i) => i);

  return (
    <div className="space-y-6">
      {/* Top Toolbar */}
      <div className="no-print bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-950">
            {t(lang, 'এডমিশন ফর্ম ও প্রিন্ট প্রিভিউ (A4)', 'Student Admission Form & A4 Print')}
          </h2>
          <p className="text-xs text-slate-500">
            {t(
              lang,
              'তথ্য পূরণ করে সেভ করুন অথবা এ৪ পেজে জলছাপসহ প্রিন্ট / ডেস্কটপে সেভ করুন।',
              'Fill student details to save or print watermarked A4 admission form to PDF.'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {role === 'admin' && (
            <div className="relative inline-flex">
              <button
                type="button"
                className="px-3.5 py-2 text-xs font-medium border border-slate-200 bg-white text-slate-700 rounded-lg hover:bg-slate-50 flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{t(lang, 'ইমপোর্ট এক্সেল', 'Import Excel')}</span>
              </button>
              <input
                ref={excelInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleImportExcel}
                title={t(lang, 'এক্সেল ফাইল বেছে নিন', 'Choose Excel file')}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
              />
            </div>
          )}
          <button
            type="button"
            disabled={downloadingExcel}
            onClick={handleExportExcel}
            className="px-3.5 py-2 text-xs font-semibold border border-emerald-300 bg-emerald-50 text-emerald-900 rounded-lg hover:bg-emerald-100 disabled:opacity-50 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>
              {downloadingExcel
                ? t(lang, 'ডাউনলোড হচ্ছে...', 'Downloading...')
                : t(lang, 'মাস্টার এক্সেল ডাউনলোড', 'Download Master Excel')}
            </span>
          </button>
          {activeView === 'form' && (
            <button
              type="button"
              disabled={printing}
              onClick={async () => {
                setPrinting(true);
                try {
                  const mode = await handleSmartPrint(
                    a4SheetRef.current,
                    `admission_form_${savedStudentCode || rollNo || 'student'}.pdf`
                  );
                  if (mode === 'downloaded') {
                    setMessage({
                      type: 'success',
                      text: t(lang, 'এ৪ ফর্ম PDF হিসেবে ডাউনলোড হয়েছে।', 'A4 Admission Form saved as PDF.'),
                    });
                  }
                } finally {
                  setPrinting(false);
                }
              }}
              className="px-4 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-50 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{printing ? t(lang, 'তৈরি হচ্ছে...', 'Preparing...') : t(lang, 'প্রিন্ট / সেভ A4', 'Print / Save A4')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Single Master Excel Status & Shareable Online Admission Bar */}
      <div className="no-print bg-white border border-slate-200 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setActiveView('form')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                activeView === 'form' ? 'bg-[#0D3440] text-white shadow-sm' : 'text-slate-600 hover:text-slate-950'
              }`}
            >
              {t(lang, 'ভর্তি ফর্ম (A4)', 'Admission Form (A4)')}
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveView('online');
                loadOnlineData();
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
                activeView === 'online' ? 'bg-[#0D3440] text-white shadow-sm' : 'text-slate-600 hover:text-slate-950'
              }`}
            >
              <span>{t(lang, 'অনলাইন আবেদনসমূহ', 'Online Applications')}</span>
              {pendingOnlineCount > 0 && (
                <span className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-amber-400 text-slate-950 leading-none">
                  {pendingOnlineCount}
                </span>
              )}
            </button>
          </div>

          <div className="flex items-center gap-1.5 text-[11px] text-slate-600 bg-emerald-50/70 border border-emerald-200 rounded-lg px-2.5 py-1.5">
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
            <span className="font-mono font-semibold text-emerald-900">
              {excelStats?.filename || 'school_admissions_master.xlsx'}
            </span>
            <span className="text-emerald-800">
              · {excelStats?.totalAdmitted ?? students.length} {t(lang, 'ভর্তি', 'Admitted')}
              {excelStats ? `, ${excelStats.totalOnlineApplications} ${t(lang, 'অনলাইন', 'Online')}` : ''}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopyOnlineLink}
            className="px-3 py-1.5 text-xs font-semibold border border-slate-300 bg-white text-slate-800 rounded-lg hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>
              {copiedLink
                ? t(lang, 'লিংক কপি হয়েছে!', 'Link Copied!')
                : t(lang, 'অনলাইন ভর্তি লিংক কপি', 'Copy Online Admission Link')}
            </span>
          </button>
          <a
            href={`https://wa.me/?text=${encodeURIComponent(
              `${settings.school_name} - Online Admission Form: ${onlineAdmissionUrl}`
            )}`}
            target="_blank"
            rel="noopener noreferrer"
            className="px-3 py-1.5 text-xs font-semibold bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 flex items-center gap-1.5 whitespace-nowrap"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            <span>{t(lang, 'WhatsApp-এ লিংক পাঠান', 'Share on WhatsApp')}</span>
          </a>
        </div>
      </div>

      {message && (
        <div
          className={`no-print px-4 py-3 rounded-lg border text-xs font-medium ${
            message.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {message.text}
        </div>
      )}

      {activeView === 'online' ? (
        <div className="no-print bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-950">
                {t(lang, 'অনলাইন ভর্তির আবেদন তালিকা', 'Online Admission Applications')}
              </h3>
              <p className="text-[11px] text-slate-500">
                {t(
                  lang,
                  'যেকোনো আবেদন অনুমোদন (Approve) করলেই স্টুডেন্ট তালিকায় যুক্ত হবে এবং একটিই মাস্টার এক্সেল ফাইল (school_admissions_master.xlsx) অটো আপডেট হয়ে যাবে।',
                  'Approving an application automatically admits the student and updates the single master Excel file (school_admissions_master.xlsx).'
                )}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {(['pending', 'approved', 'rejected', 'all'] as const).map((statusKey) => (
                <button
                  key={statusKey}
                  type="button"
                  onClick={() => setOnlineFilter(statusKey)}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-lg border cursor-pointer capitalize ${
                    onlineFilter === statusKey
                      ? 'bg-[#0D3440] text-white border-[#0D3440]'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {statusKey === 'pending'
                    ? t(lang, `অপেক্ষমান (${pendingOnlineCount})`, `Pending (${pendingOnlineCount})`)
                    : statusKey === 'approved'
                    ? t(lang, 'অনুমোদিত', 'Approved')
                    : statusKey === 'rejected'
                    ? t(lang, 'বাতিল', 'Rejected')
                    : t(lang, 'সবগুলো', 'All')}
                </button>
              ))}
              <button
                type="button"
                onClick={loadOnlineData}
                disabled={loadingOnline}
                className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer"
                aria-label="Refresh applications"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-slate-600 ${loadingOnline ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {filteredOnlineApps.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500">
              {t(
                lang,
                'এই বিভাগে এখনো কোনো অনলাইন ভর্তির আবেদন নেই। উপরের লিংকটি অভিভাবকদের সাথে শেয়ার করুন।',
                'No online admission applications in this tab yet. Share the Online Admission link above with parents/students.'
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {filteredOnlineApps.map((app) => {
                const waUrl = buildWhatsAppUrl(
                  app.phone,
                  app.status === 'approved'
                    ? `${settings.school_name}: আপনার সন্তান ${app.name}-এর ভর্তি অনুমোদিত হয়েছে! Student ID: ${app.student_code}, Class: ${app.class_name}।`
                    : `${settings.school_name}: আপনার অনলাইন ভর্তি আবেদন (${app.application_no}) গৃহীত হয়েছে। শীঘ্রই অফিস থেকে যোগাযোগ করা হবে।`
                );

                return (
                  <div
                    key={app.id}
                    className="border border-slate-200 rounded-xl p-4 bg-slate-50/40 flex flex-col lg:flex-row gap-4 justify-between"
                  >
                    <div className="flex items-start gap-3.5 min-w-0 flex-1">
                      <div className="w-14 h-16 rounded-lg border border-slate-200 bg-white overflow-hidden shrink-0 flex items-center justify-center">
                        {app.photo_url ? (
                          <img src={app.photo_url} alt={app.name} className="w-full h-full object-cover" />
                        ) : (
                          <User className="w-6 h-6 text-slate-300" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1 space-y-1 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-bold text-[#0D3440]">
                            {app.application_no}
                            {app.admission_serial ? ` · #${app.admission_serial}` : ''}
                          </span>
                          <span className="font-bold text-slate-950 text-sm">{app.name}</span>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                              app.status === 'approved'
                                ? 'bg-emerald-100 text-emerald-800'
                                : app.status === 'rejected'
                                ? 'bg-red-100 text-red-700'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {app.status}
                          </span>
                          {app.student_code && (
                            <span className="font-mono text-[11px] font-semibold text-emerald-700">
                              ID: {app.student_code}
                            </span>
                          )}
                          {app.assigned_roll_no && (
                            <span className="font-mono text-[11px] font-semibold text-slate-600">
                              Roll: {app.assigned_roll_no}
                            </span>
                          )}
                        </div>
                        <p className="text-slate-700">
                          <strong>{t(lang, 'শ্রেণি:', 'Class:')}</strong> {app.class_name} ·{' '}
                          <strong>{t(lang, 'জন্মতারিখ:', 'DOB:')}</strong> {app.dob} ·{' '}
                          <strong>{t(lang, 'ব্লাড গ্রুপ:', 'Blood:')}</strong> {app.blood_group || '—'}
                        </p>
                        <p className="text-slate-700">
                          <strong>{t(lang, 'পিতা:', 'Father:')}</strong> {app.father_name}
                          {app.mother_name ? ` · ${t(lang, 'মাতা:', 'Mother:')} ${app.mother_name}` : ''} ·{' '}
                          <strong>{t(lang, 'ফোন:', 'Phone:')}</strong>{' '}
                          <span className="font-mono">{app.phone}</span>
                        </p>
                        <p className="text-slate-600 truncate">
                          <strong>{t(lang, 'ঠিকানা:', 'Address:')}</strong> {app.address}
                          {app.previous_school ? ` · ${t(lang, 'পূর্ববর্তী স্কুল:', 'Prev School:')} ${app.previous_school}` : ''}
                        </p>
                        {(Number(app.payment_amount) > 0 || app.transaction_ref) && (
                          <div className="mt-1 inline-flex flex-wrap items-center gap-2 px-2.5 py-1 rounded-md border border-emerald-200 bg-emerald-50 text-[11px] text-emerald-950">
                            <span className="font-bold">
                              {t(lang, 'এডমিশন ফি:', 'Admission Fee:')} ₹{Number(app.payment_amount || 0).toLocaleString('en-IN')}
                            </span>
                            <span>· {app.payment_mode || 'UPI / QR'}</span>
                            {app.transaction_ref && (
                              <span className="font-mono font-semibold">UTR: {app.transaction_ref}</span>
                            )}
                            <span className="uppercase font-bold text-[10px] px-1.5 py-0.5 rounded bg-white border border-emerald-300 text-emerald-800">
                              {app.payment_status || 'submitted'}
                            </span>
                            {app.payment_proof_url && (
                              <button
                                type="button"
                                onClick={() => setProofPreviewUrl(app.payment_proof_url || null)}
                                className="px-2 py-0.5 rounded bg-emerald-700 text-white text-[10px] font-semibold hover:bg-emerald-800 cursor-pointer"
                              >
                                {t(lang, 'রসিদ দেখুন', 'View Proof')}
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {app.status === 'pending' && (
                        <>
                          <input
                            type="text"
                            value={rollInputs[app.id] || ''}
                            onChange={(e) =>
                              setRollInputs((prev) => ({ ...prev, [app.id]: e.target.value }))
                            }
                            placeholder={t(lang, 'রোল (অটো)', 'Roll (Auto)')}
                            className="w-24 px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                          />
                          <button
                            type="button"
                            disabled={actionBusyId === app.id}
                            onClick={() => handleApproveOnline(app)}
                            className="px-3 py-1.5 text-xs font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 disabled:opacity-50 flex items-center gap-1 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>{t(lang, 'ভর্তি অনুমোদন', 'Approve & Admit')}</span>
                          </button>
                          {role === 'admin' && (
                            <button
                              type="button"
                              disabled={actionBusyId === app.id}
                              onClick={() => handleRejectOnline(app)}
                              className="px-3 py-1.5 text-xs font-semibold border border-red-200 bg-white text-red-700 rounded-lg hover:bg-red-50 disabled:opacity-50 flex items-center gap-1 cursor-pointer"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              <span>{t(lang, 'বাতিল', 'Reject')}</span>
                            </button>
                          )}
                        </>
                      )}

                      {waUrl && (
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-2.5 py-1.5 text-xs font-semibold border border-emerald-200 bg-emerald-50 text-emerald-800 rounded-lg hover:bg-emerald-100 flex items-center gap-1"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>WhatsApp</span>
                        </a>
                      )}

                      {role === 'admin' && (
                        <button
                          type="button"
                          disabled={actionBusyId === app.id}
                          onClick={() => handleDeleteOnline(app)}
                          aria-label="Delete application"
                          className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Admission Input Form */}
        <form
          onSubmit={handleSubmit}
          className="no-print xl:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-sm font-semibold text-slate-900">
              {t(lang, 'ভর্তি তথ্য ফর্ম', 'Admission Details')}
            </h3>
            <button
              type="button"
              onClick={handleReset}
              className="text-xs text-slate-500 hover:text-slate-900"
            >
              {t(lang, 'নতুন ফর্ম', 'Reset Form')}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t(lang, 'রোল নাম্বার *', 'Roll Number *')}
              </label>
              <input
                type="text"
                value={rollNo}
                onChange={(e) => setRollNo(e.target.value)}
                required
                placeholder="01"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-slate-900"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t(lang, 'কোন ক্লাসে ভর্তি হবে *', 'Class *')}
              </label>
              <select
                value={className}
                onChange={(e) => setClassName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-slate-900"
              >
                {CLASS_LIST.map((cls) => (
                  <option key={cls} value={cls}>
                    {lang === 'bn' ? CLASS_LABELS_BN[cls] || cls : cls}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {t(lang, 'স্টুডেন্টের নাম *', 'Student Full Name *')}
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              placeholder={t(lang, 'যেমন: আরিয়ান সেন', 'e.g. Aryan Sen')}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-slate-900"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t(lang, 'জন্মতারিখ *', 'Date of Birth *')}
              </label>
              <input
                type="date"
                value={dob}
                onChange={(e) => setDob(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t(lang, 'ব্লাড গ্রুপ', 'Blood Group')}
              </label>
              <select
                value={bloodGroup}
                onChange={(e) => setBloodGroup(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-slate-900"
              >
                {BLOOD_GROUPS.map((bg) => (
                  <option key={bg} value={bg}>
                    {bg}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t(lang, 'বাবার নাম *', "Father's Name *")}
              </label>
              <input
                type="text"
                value={fatherName}
                onChange={(e) => setFatherName(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t(lang, 'মায়ের নাম', "Mother's Name")}
              </label>
              <input
                type="text"
                value={motherName}
                onChange={(e) => setMotherName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-slate-900"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t(lang, 'বাবা কি করেন (পেশা)', "Father's Occupation")}
              </label>
              <input
                type="text"
                value={fatherOccupation}
                onChange={(e) => setFatherOccupation(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t(lang, 'ফোন নাম্বার *', 'Phone Number *')}
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                required
                placeholder="+91 98300 00000"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-slate-900"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t(lang, 'আধার নাম্বার', 'Aadhaar Number')}
              </label>
              <input
                type="text"
                value={aadhaarNo}
                onChange={(e) => setAadhaarNo(e.target.value)}
                placeholder="XXXX XXXX XXXX"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-slate-900 font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t(lang, 'ভর্তির তারিখ', 'Admission Date')}
              </label>
              <input
                type="date"
                value={admissionDate}
                onChange={(e) => setAdmissionDate(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-slate-900"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {t(lang, 'ঠিকানা (অ্যাড্রেস) *', 'Full Address *')}
            </label>
            <textarea
              rows={2}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              required
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-slate-900"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t(lang, 'লগইন ইমেইল আইডি', 'Student Login Email ID')}
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="student@school.com"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t(lang, 'স্টুডেন্ট পোর্টাল পাসওয়ার্ড', 'Student Portal Password')}
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={t(lang, 'লগইনের জন্য পাসওয়ার্ড দিন', 'Set password for student login')}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-slate-900"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t(lang, 'ছাত্রের ছবি আপলোড', 'Upload Student Photo')}
              </label>
              <input
                type="file"
                accept="image/*"
                onChange={handlePhotoChange}
                className="w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border file:border-slate-200 file:text-xs file:font-medium file:bg-slate-50 file:text-slate-700 hover:file:bg-slate-100"
              />
            </div>
            {role === 'admin' && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t(lang, 'প্রাথমিক বকেয়া বেতন (₹)', 'Initial Fee Due (₹)')}
                </label>
                <input
                  type="number"
                  min={0}
                  value={feeDue}
                  onChange={(e) => setFeeDue(e.target.value)}
                  placeholder="0"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-slate-900 font-mono"
                />
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 px-4 bg-slate-900 text-white text-sm font-semibold rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors flex items-center justify-center gap-2"
          >
            <Save className="w-4 h-4" />
            <span>
              {submitting
                ? t(lang, 'সংরক্ষণ হচ্ছে...', 'Saving Admission...')
                : t(lang, 'ভর্তি ফর্ম সেভ করুন', 'Save Admission Record')}
            </span>
          </button>
        </form>

        {/* Live A4 Printable Admission Form Preview */}
        <div className="xl:col-span-7 overflow-x-auto">
          <div ref={a4SheetRef} className="a4-sheet border border-slate-200 mx-auto p-8 sm:p-10 relative">
            {/* Line-by-line School Name Watermark Layer */}
            <div
              aria-hidden="true"
              className="pointer-events-none select-none absolute inset-0 overflow-hidden flex flex-col justify-between py-6 opacity-[0.045]"
            >
              {watermarkLines.map((lineIdx) => (
                <div
                  key={lineIdx}
                  className="whitespace-nowrap text-[13px] font-bold tracking-widest uppercase text-slate-900 -rotate-12"
                >
                  {`${settings.school_name}   •   `.repeat(4)}
                </div>
              ))}
            </div>

            {/* Centered School Logo Watermark */}
            {settings.logo_url && (
              <div
                aria-hidden="true"
                className="pointer-events-none select-none absolute inset-0 flex items-center justify-center"
              >
                <img
                  src={settings.logo_url}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="w-72 h-72 object-contain opacity-[0.09]"
                />
              </div>
            )}

            {/* Foreground Admission Form Content */}
            <div className="relative z-10">
              <SchoolHeaderBlock
                settings={settings}
                documentTitle={t(lang, 'ছাত্র-ছাত্রী ভর্তি ফর্ম (STUDENT ADMISSION FORM)', 'STUDENT ADMISSION FORM')}
              />

              <div className="flex items-start justify-between gap-6 mb-6">
                <div className="space-y-1.5 text-xs text-slate-700">
                  <p>
                    <span className="font-semibold text-slate-900">Admission ID:</span>{' '}
                    <span className="font-mono tabular-nums">{savedStudentCode || 'AUTO-GENERATED'}</span>
                  </p>
                  <p>
                    <span className="font-semibold text-slate-900">Admission Date:</span>{' '}
                    <span className="font-mono tabular-nums">{admissionDate || '—'}</span>
                  </p>
                  <p>
                    <span className="font-semibold text-slate-900">Applying Class:</span>{' '}
                    <span className="font-semibold text-slate-950">{className}</span>
                  </p>
                  <p>
                    <span className="font-semibold text-slate-900">Roll Number:</span>{' '}
                    <span className="font-mono tabular-nums">{rollNo || '—'}</span>
                  </p>
                </div>

                {/* Admission QR Code & Passport Photo Frame */}
                <div className="flex items-start gap-3 shrink-0">
                  <div className="w-28 h-32 border border-slate-300 rounded bg-white p-1.5 flex flex-col items-center justify-between shrink-0">
                    <div className="w-24 h-24 flex items-center justify-center overflow-hidden">
                      {qrDataUrl ? (
                        <img
                          src={qrDataUrl}
                          alt={`Admission QR ${savedStudentCode || rollNo || 'Student'}`}
                          className="w-full h-full object-contain"
                        />
                      ) : (
                        <span className="text-[9px] font-mono text-slate-400">QR...</span>
                      )}
                    </div>
                    <span className="text-[8px] font-mono font-bold uppercase tracking-wider text-slate-600 leading-none">
                      {savedStudentCode || 'ADMISSION QR'}
                    </span>
                  </div>

                  <div className="w-28 h-32 border-2 border-slate-400 rounded bg-white/90 flex flex-col items-center justify-center overflow-hidden shrink-0">
                    {photoUrl ? (
                      <img
                        src={photoUrl}
                        alt={name || 'Student'}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="text-center p-2 text-slate-400">
                        <User className="w-8 h-8 mx-auto mb-1" />
                        <span className="text-[10px] block leading-tight">Passport Photo</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <table className="w-full border-collapse border border-slate-300 text-xs bg-white/75">
                <tbody>
                  <tr>
                    <td className="border border-slate-300 px-3 py-2.5 font-semibold text-slate-700 w-1/3 bg-slate-50/80">
                      Student Full Name / শিক্ষার্থীর নাম
                    </td>
                    <td className="border border-slate-300 px-3 py-2.5 font-semibold text-slate-950">
                      {name || '......................................................'}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-slate-300 px-3 py-2.5 font-semibold text-slate-700 bg-slate-50/80">
                      Class & Roll No / শ্রেণি ও রোল
                    </td>
                    <td className="border border-slate-300 px-3 py-2.5 tabular-nums">
                      {className} · Roll: {rollNo || '—'}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-slate-300 px-3 py-2.5 font-semibold text-slate-700 bg-slate-50/80">
                      Date of Birth / জন্মতারিখ
                    </td>
                    <td className="border border-slate-300 px-3 py-2.5 font-mono tabular-nums">
                      {dob || '____ / ____ / ________'}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-slate-300 px-3 py-2.5 font-semibold text-slate-700 bg-slate-50/80">
                      Father&apos;s Name / পিতার নাম
                    </td>
                    <td className="border border-slate-300 px-3 py-2.5">
                      {fatherName || '......................................................'}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-slate-300 px-3 py-2.5 font-semibold text-slate-700 bg-slate-50/80">
                      Mother&apos;s Name / মাতার নাম
                    </td>
                    <td className="border border-slate-300 px-3 py-2.5">
                      {motherName || '......................................................'}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-slate-300 px-3 py-2.5 font-semibold text-slate-700 bg-slate-50/80">
                      Father&apos;s Occupation / পিতার পেশা
                    </td>
                    <td className="border border-slate-300 px-3 py-2.5">
                      {fatherOccupation || '......................................................'}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-slate-300 px-3 py-2.5 font-semibold text-slate-700 bg-slate-50/80">
                      Contact Phone / ফোন নাম্বার
                    </td>
                    <td className="border border-slate-300 px-3 py-2.5 font-mono tabular-nums">
                      {phone || '......................................................'}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-slate-300 px-3 py-2.5 font-semibold text-slate-700 bg-slate-50/80">
                      Aadhaar Number / আধার নাম্বার
                    </td>
                    <td className="border border-slate-300 px-3 py-2.5 font-mono tabular-nums">
                      {aadhaarNo || '......................................................'}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-slate-300 px-3 py-2.5 font-semibold text-slate-700 bg-slate-50/80">
                      Blood Group / ব্লাড গ্রুপ
                    </td>
                    <td className="border border-slate-300 px-3 py-2.5 font-semibold">
                      {bloodGroup || '—'}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-slate-300 px-3 py-2.5 font-semibold text-slate-700 bg-slate-50/80">
                      Residential Address / ঠিকানা
                    </td>
                    <td className="border border-slate-300 px-3 py-2.5 min-h-[48px]">
                      {address || '................................................................................'}
                    </td>
                  </tr>
                </tbody>
              </table>

              <div className="mt-6 p-3.5 border border-slate-300 rounded bg-white/80 text-[11px] text-slate-700 leading-relaxed">
                <p className="font-semibold text-slate-900 mb-1">Declaration / অঙ্গীকারনামা:</p>
                <p>
                  I hereby declare that the particulars furnished above are true and correct to the best of my
                  knowledge. I agree to abide by all rules, discipline, and academic policies of {settings.school_name}.
                </p>
              </div>

              <div className="mt-8 pt-2 grid grid-cols-3 gap-6 text-center text-xs text-slate-700">
                <div>
                  <div className="h-12 flex items-end justify-center pb-1" />
                  <div className="border-t border-slate-400 pt-1.5 font-medium">
                    Guardian Signature
                  </div>
                </div>
                <div>
                  <div className="h-12 flex items-end justify-center pb-1" />
                  <div className="border-t border-slate-400 pt-1.5 font-medium">
                    Admission Officer
                  </div>
                </div>
                <div>
                  <div className="h-12 flex items-end justify-center pb-1">
                    {settings.headmaster_signature_url && (
                      <img
                        src={settings.headmaster_signature_url}
                        alt="Headmaster Signature"
                        className="max-h-11 max-w-[150px] object-contain mix-blend-multiply"
                      />
                    )}
                  </div>
                  <div className="border-t border-slate-400 pt-1.5 font-medium">
                    Headmaster ({settings.principal_name})
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
      )}

      {proofPreviewUrl && (
        <div
          className="no-print fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4"
          onClick={() => setProofPreviewUrl(null)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 max-w-lg w-full p-4 space-y-3 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-950">
                {t(lang, 'এডমিশন ফি পেমেন্ট স্ক্রিনশট', 'Admission Fee Payment Proof')}
              </h3>
              <button
                type="button"
                onClick={() => setProofPreviewUrl(null)}
                className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 cursor-pointer"
              >
                {t(lang, 'বন্ধ করুন', 'Close')}
              </button>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-2 flex items-center justify-center max-h-[70vh] overflow-auto">
              <img
                src={proofPreviewUrl}
                alt="Payment Proof"
                className="max-w-full max-h-[64vh] object-contain rounded-lg"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
