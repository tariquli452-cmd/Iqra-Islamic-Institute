import { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { CheckSquare, ClipboardCheck, Lock, Plus, Printer, RefreshCw, Save, Square, Trash2 } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { handleSmartPrint } from '../lib/printPdf';
import { CLASS_LABELS_BN, CLASS_LIST, getSubjectsForClass, t } from '../i18n';
import type {
  AdmitSchedule,
  AdmitScheduleRow,
  ExamTerm,
  Language,
  SchoolSettings,
  Student,
  Subject,
  UserRole,
} from '../types';

interface AdmitCardModuleProps {
  settings: SchoolSettings;
  students: Student[];
  subjects: Subject[];
  role: UserRole;
  lang: Language;
  initialStudentId?: number | null;
}

function getDefaultTitle(term: ExamTerm, session: string): string {
  const year = session.split('-')[0] || String(new Date().getFullYear());
  if (term === 'first_term') return `First Term Exam - ${year}`;
  if (term === 'second_term') return `Second Term Exam - ${year}`;
  return `Annual Exam - ${year}`;
}

function getDayFromDate(dateStr: string): string {
  if (!dateStr) return '';
  const parts = dateStr.split(/[-/]/);
  let d: Date;
  if (parts.length === 3 && parts[0].length === 4) {
    d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  } else if (parts.length === 3 && parts[2].length === 4) {
    d = new Date(Number(parts[2]), Number(parts[1]) - 1, Number(parts[0]));
  } else {
    d = new Date(dateStr);
  }
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { weekday: 'long' });
}

function computeAutoFitLayout(count: number): { cols: number; scale: number } {
  if (count <= 0) return { cols: 2, scale: 1 };
  // Printable area on A4 (210mm x 297mm) with ~10mm margins = 7.48in x 10.9in
  const usableW = 7.45;
  const usableH = 10.85;
  const gap = 0.08;
  let bestCols = 2;
  let bestScale = 0.25;

  for (let cols = 1; cols <= 8; cols += 1) {
    const rows = Math.ceil(count / cols);
    const maxScaleW = (usableW - (cols - 1) * gap) / (cols * 3);
    const maxScaleH = (usableH - (rows - 1) * gap) / (rows * 2);
    const candidate = Math.min(1, maxScaleW, maxScaleH);
    if (candidate > bestScale) {
      bestScale = candidate;
      bestCols = cols;
    }
  }

  return { cols: bestCols, scale: Math.max(0.28, Number(bestScale.toFixed(3))) };
}

function buildStudentQrText(
  student: Student,
  settings: SchoolSettings,
  examTitle: string,
  sectionName: string,
  roomNo: string,
  rows: AdmitScheduleRow[]
): string {
  const subjectText = rows
    .filter((r) => r.subject.trim())
    .map((r) => (r.date ? `${r.subject.trim()} (${r.date})` : r.subject.trim()))
    .join(', ');

  return [
    `EXAM HALL TICKET`,
    `School: ${settings.school_name}`,
    ...(settings.registration_no?.trim() ? [`Reg. No: ${settings.registration_no.trim()}`] : []),
    `Session: ${settings.academic_session}`,
    `Exam: ${examTitle}`,
    `Ticket No: HT-${student.student_code}`,
    `Student ID: ${student.student_code}`,
    `Name: ${student.name}`,
    `Roll No: ${student.roll_no}`,
    `Class: ${student.class_name} (Sec: ${sectionName || 'A'})`,
    `Room No: ${roomNo || '01'}`,
    `Father: ${student.father_name || '-'}`,
    `Mother: ${student.mother_name || '-'}`,
    `DOB: ${student.dob || '-'}`,
    `Phone: ${student.phone || '-'}`,
    `Blood Group: ${student.blood_group || '-'}`,
    `Address: ${student.address || '-'}`,
    `Subjects: ${subjectText || 'All Class Subjects'}`,
  ].join('\n');
}

function HallTicketCard({
  student,
  settings,
  examTitle,
  sectionName,
  roomNo,
  rows,
  qrDataUrl,
  scale = 1,
}: {
  student: Student;
  settings: SchoolSettings;
  examTitle: string;
  sectionName: string;
  roomNo: string;
  rows: AdmitScheduleRow[];
  qrDataUrl?: string;
  scale?: number;
}) {
  const filledSubjects = rows.filter((r) => r.subject.trim());

  return (
    <div
      className="hall-ticket-card shrink-0 overflow-hidden"
      style={{
        width: `${3 * scale}in`,
        height: `${2 * scale}in`,
      }}
    >
      <div
        className="bg-white border-2 border-[#b98349] flex flex-col justify-between overflow-hidden select-none"
        style={{
          width: '3in',
          height: '2in',
          transform: scale !== 1 ? `scale(${scale})` : undefined,
          transformOrigin: 'top left',
        }}
      >
        {/* Top Compact School & Hall Ticket Banner */}
        <div className="bg-[#535C4B] text-white px-2.5 py-1 flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <p className="text-[8.5px] font-bold uppercase tracking-wide truncate leading-tight">
              {settings.school_name}
            </p>
            <p className="text-[7px] text-[#F2EFEB]/85 truncate leading-tight">
              {settings.registration_no?.trim()
                ? `${examTitle} · Reg: ${settings.registration_no.trim()}`
                : examTitle}
            </p>
          </div>
          <span className="shrink-0 bg-[#f1b17b] text-[#1D1D1B] font-mono font-bold text-[7px] uppercase tracking-wider px-1.5 py-0.5">
            HALL TICKET
          </span>
        </div>

        {/* Main Body: Left (Roll, Room, Class, Subjects) + Right (QR Code Only - No Photo) */}
        <div className="flex-1 px-2.5 py-1.5 grid grid-cols-[1fr_auto] gap-2 items-center min-h-0 bg-[#fdfbf7]">
          <div className="flex flex-col justify-between h-full min-w-0">
            {/* Student Identity + Prominent Roll No. & Room No. */}
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-1 border-b border-[#b98349]/30 pb-0.5">
                <span className="text-[9px] font-bold text-slate-950 truncate">
                  {student.name}
                </span>
                <span className="text-[7.5px] font-mono font-semibold text-slate-600 shrink-0">
                  {student.class_name} ({sectionName || 'A'})
                </span>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <div className="border border-slate-800 bg-white px-1.5 py-0.5 flex items-center justify-between">
                  <span className="text-[7px] font-mono uppercase text-slate-500">ROLL</span>
                  <span className="text-[11px] font-mono font-extrabold text-slate-950 tabular-nums leading-none">
                    {student.roll_no}
                  </span>
                </div>
                <div className="border border-slate-800 bg-white px-1.5 py-0.5 flex items-center justify-between">
                  <span className="text-[7px] font-mono uppercase text-slate-500">ROOM</span>
                  <span className="text-[11px] font-mono font-extrabold text-slate-950 tabular-nums leading-none">
                    {roomNo || '01'}
                  </span>
                </div>
              </div>
            </div>

            {/* Subjects Box */}
            <div className="mt-1 flex-1 border border-slate-300 bg-white px-1.5 py-1 overflow-hidden flex flex-col">
              <span className="text-[6.5px] font-mono font-bold uppercase tracking-wider text-[#535C4B] leading-none mb-0.5">
                SUBJECTS ({filledSubjects.length})
              </span>
              <p className="text-[7.5px] text-slate-900 leading-[1.28] line-clamp-4 break-words">
                {filledSubjects.length > 0
                  ? filledSubjects.map((r) => r.subject.trim()).join(' · ')
                  : 'All Subjects'}
              </p>
            </div>
          </div>

          {/* Right QR Code Column (No Photo) */}
          <div className="flex flex-col items-center justify-center shrink-0">
            <div className="w-[1.06in] h-[1.06in] border border-slate-800 bg-white p-0.5 flex items-center justify-center">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`QR ${student.student_code}`}
                  className="w-full h-full object-contain"
                />
              ) : (
                <span className="text-[7px] font-mono text-slate-400">QR...</span>
              )}
            </div>
            <span className="mt-0.5 font-mono text-[6.5px] font-bold text-slate-700 tracking-tight leading-none">
              {student.student_code}
            </span>
          </div>
        </div>

        {/* Bottom Strip */}
        <div className="border-t border-[#b98349]/40 bg-white px-2.5 py-0.5 flex items-center justify-between text-[6.5px] font-mono text-slate-600 shrink-0 min-h-[16px]">
          <span>ID: HT-{student.student_code}</span>
          {settings.headmaster_signature_url ? (
            <div className="flex items-center gap-1 shrink-0">
              <img
                src={settings.headmaster_signature_url}
                alt="Headmaster Sign"
                className="h-3.5 max-w-[54px] object-contain mix-blend-multiply"
              />
              <span className="text-[6px] font-sans font-semibold text-slate-700">HM Sign</span>
            </div>
          ) : (
            <span>SCAN QR FOR FULL DETAILS</span>
          )}
        </div>
      </div>
    </div>
  );
}

export default function AdmitCardModule({
  settings,
  students,
  subjects,
  role,
  lang,
  initialStudentId = null,
}: AdmitCardModuleProps) {
  const sheetContainerRef = useRef<HTMLDivElement>(null);
  const initialStu = students.find((s) => s.id === initialStudentId) || students[0] || null;

  const [selectedClass, setSelectedClass] = useState<string>(initialStu?.class_name || 'ALL');
  const [selectedIds, setSelectedIds] = useState<number[]>(() =>
    initialStu ? [initialStu.id] : students.map((s) => s.id)
  );
  const [copiesPerStudent, setCopiesPerStudent] = useState<number>(1);
  const [layoutMode, setLayoutMode] = useState<'exact_3x2' | 'fit_one_a4'>('exact_3x2');
  const [examTerm, setExamTerm] = useState<ExamTerm>('annual');

  const [examTitle, setExamTitle] = useState(getDefaultTitle('annual', settings.academic_session));
  const [sectionName, setSectionName] = useState('A');
  const [roomNo, setRoomNo] = useState('01');
  const [rows, setRows] = useState<AdmitScheduleRow[]>([]);
  const [qrMap, setQrMap] = useState<Record<number, string>>({});

  const [saving, setSaving] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [feeDueLockMsg, setFeeDueLockMsg] = useState<string | null>(null);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const canEdit = role === 'admin';

  useEffect(() => {
    if (initialStudentId) {
      const target = students.find((s) => s.id === initialStudentId);
      if (target) {
        setSelectedClass(target.class_name);
        setSelectedIds([target.id]);
      }
    }
  }, [initialStudentId, students]);

  const visibleStudents = useMemo(() => {
    if (role === 'student') return students;
    if (selectedClass === 'ALL') return students;
    return students.filter((s) => s.class_name === selectedClass);
  }, [students, selectedClass, role]);

  // Keep selectedIds synced to valid visible students when class changes (auto-select all in class if none remain)
  useEffect(() => {
    if (role === 'student') {
      setSelectedIds(students.map((s) => s.id));
      return;
    }
    setSelectedIds((prev) => {
      const validSet = new Set(visibleStudents.map((s) => s.id));
      const kept = prev.filter((id) => validSet.has(id));
      return kept.length > 0 ? kept : visibleStudents.map((s) => s.id);
    });
  }, [visibleStudents, students, role]);

  const scheduleClassKey = useMemo(() => {
    if (selectedClass !== 'ALL') return selectedClass;
    const firstSelected = students.find((s) => selectedIds.includes(s.id));
    return firstSelected?.class_name || 'Class 2';
  }, [selectedClass, students, selectedIds]);

  const classSubjects = useMemo(() => {
    const filtered = getSubjectsForClass(subjects, scheduleClassKey);
    return filtered.length > 0 ? filtered : subjects;
  }, [subjects, scheduleClassKey]);

  const buildDefaultRows = useMemo(
    () => () => {
      const baseDate = new Date();
      return classSubjects.slice(0, 10).map((sub, i) => {
        const d = new Date(baseDate);
        d.setDate(baseDate.getDate() + i);
        const iso = d.toISOString().slice(0, 10);
        return {
          date: iso,
          day: getDayFromDate(iso),
          time: '07:30 - 10:00 AM',
          subject: lang === 'bn' && sub.name_bn ? `${sub.name} (${sub.name_bn})` : sub.name,
        };
      });
    },
    [classSubjects, lang]
  );

  const selectedStudents = useMemo(() => {
    if (role === 'student') return students;
    const idSet = new Set(selectedIds);
    return visibleStudents.filter((s) => idSet.has(s.id));
  }, [role, students, visibleStudents, selectedIds]);

  const studentSelf = role === 'student' ? students[0] || null : null;
  const hasFeeDueLock =
    role === 'student' && ((studentSelf?.fee_due ?? 0) > 0 || Boolean(feeDueLockMsg));

  // Load saved exam schedule for class + term, or initialize cleanly from subjects
  useEffect(() => {
    let active = true;
    if (role === 'student' && (studentSelf?.fee_due ?? 0) > 0) {
      setFeeDueLockMsg(
        t(
          lang,
          'আপনার বেতন বকেয়া রয়েছে। বকেয়া পরিশোধ না করা পর্যন্ত অ্যাডমিট কার্ড দেখা যাবে না।',
          'Your fee payment is pending. Please clear your due fees to access your Admit Card.'
        )
      );
      return () => {
        active = false;
      };
    }
    setFeeDueLockMsg(null);
    apiFetch<AdmitSchedule | null>(
      `/api/admit-schedule?className=${encodeURIComponent(scheduleClassKey)}&examTerm=${encodeURIComponent(examTerm)}`
    )
      .then((saved) => {
        if (!active) return;
        setFeeDueLockMsg(null);
        if (saved && saved.rows && saved.rows.length > 0) {
          setExamTitle(saved.exam_title);
          setSectionName(saved.section_name || 'A');
          setRoomNo(saved.room_no || '01');
          setRows(saved.rows);
        } else {
          setExamTitle(getDefaultTitle(examTerm, settings.academic_session));
          setSectionName('A');
          setRoomNo('01');
          setRows(buildDefaultRows());
        }
      })
      .catch((err) => {
        if (!active) return;
        if (role === 'student' && err instanceof Error && err.message) {
          setFeeDueLockMsg(err.message);
        }
      });
    return () => {
      active = false;
    };
  }, [scheduleClassKey, examTerm, settings.academic_session, buildDefaultRows, role, studentSelf?.fee_due, lang]);

  // Expand by copiesPerStudent (no upper limit!)
  const ticketItems = useMemo(() => {
    const copies = Math.max(1, Math.floor(copiesPerStudent || 1));
    const list: Array<{ key: string; student: Student }> = [];
    for (let c = 0; c < copies; c += 1) {
      for (const stu of selectedStudents) {
        list.push({ key: `${stu.id}-${c}`, student: stu });
      }
    }
    return list;
  }, [selectedStudents, copiesPerStudent]);

  // Generate scannable QR code containing ALL student & exam details
  useEffect(() => {
    let active = true;
    const generateQRs = async () => {
      const entries: Record<number, string> = {};
      for (const stu of selectedStudents) {
        const payload = buildStudentQrText(stu, settings, examTitle, sectionName, roomNo, rows);
        entries[stu.id] = await QRCode.toDataURL(payload, {
          width: 260,
          margin: 1,
          errorCorrectionLevel: 'M',
          color: { dark: '#0f172a', light: '#ffffff' },
        });
      }
      if (active) setQrMap(entries);
    };
    if (selectedStudents.length > 0) {
      generateQRs().catch(() => {});
    }
    return () => {
      active = false;
    };
  }, [selectedStudents, settings, examTitle, sectionName, roomNo, rows]);

  const pages = useMemo(() => {
    if (ticketItems.length === 0) return [];
    if (layoutMode === 'fit_one_a4') {
      const fit = computeAutoFitLayout(ticketItems.length);
      return [{ items: ticketItems, cols: fit.cols, scale: fit.scale }];
    }
    // Exact 3in x 2in: 2 columns x 5 rows = 10 tickets per A4 page
    const perPage = 10;
    const result: Array<{ items: typeof ticketItems; cols: number; scale: number }> = [];
    for (let i = 0; i < ticketItems.length; i += perPage) {
      result.push({
        items: ticketItems.slice(i, i + perPage),
        cols: 2,
        scale: 1,
      });
    }
    return result;
  }, [ticketItems, layoutMode]);

  const toggleStudentSelection = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleRowChange = (index: number, field: keyof AdmitScheduleRow, value: string) => {
    setRows((prev) =>
      prev.map((r, idx) => {
        if (idx !== index) return r;
        if (field === 'date') {
          const autoDay = getDayFromDate(value);
          return { ...r, date: value, day: autoDay || r.day };
        }
        return { ...r, [field]: value };
      })
    );
  };

  const handleSaveSchedule = async () => {
    setSaving(true);
    setMessage(null);
    try {
      await apiFetch('/api/admit-schedule', {
        method: 'PUT',
        body: JSON.stringify({
          class_name: scheduleClassKey,
          exam_term: examTerm,
          exam_title: examTitle,
          section_name: sectionName,
          room_no: roomNo,
          result_date: '',
          exam_center: settings.school_name,
          reporting_time: '',
          instructions: '',
          rows,
        }),
      });
      setMessage({
        type: 'success',
        text: t(
          lang,
          `${scheduleClassKey} এর হল টিকিট তথ্য সেভ হয়েছে!`,
          `Hall Ticket setup saved for ${scheduleClassKey}!`
        ),
      });
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof Error ? err.message : 'Save failed' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Top Toolbar */}
      <div className="no-print bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 mr-1">
            <ClipboardCheck className="w-5 h-5 text-slate-700" />
            <div>
              <h2 className="text-base font-bold text-slate-950 leading-tight">
                {t(lang, 'এক্সাম হল টিকিট (৩" × ২" QR)', 'Exam Hall Ticket (3" × 2" QR)')}
              </h2>
              <p className="text-[11px] text-slate-500">
                {t(
                  lang,
                  `মোট টিকিট: ${ticketItems.length} টি · ছবি ছাড়া শুধুমাত্র QR, রোল, রুম ও সাবজেক্ট`,
                  `Total Tickets: ${ticketItems.length} · 3in × 2in · QR, Roll, Room & Subjects`
                )}
              </p>
            </div>
          </div>

          {role !== 'student' && (
            <select
              value={selectedClass}
              onChange={(e) => setSelectedClass(e.target.value)}
              className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              <option value="ALL">{t(lang, 'সব ক্লাস (All Classes)', 'All Classes')}</option>
              {CLASS_LIST.map((cls) => (
                <option key={cls} value={cls}>
                  {lang === 'bn' ? CLASS_LABELS_BN[cls] || cls : cls}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setExamTerm('first_term')}
              className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                examTerm === 'first_term' ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-600'
              }`}
            >
              {t(lang, '১ম টার্ম', '1st Term')}
            </button>
            <button
              type="button"
              onClick={() => setExamTerm('second_term')}
              className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                examTerm === 'second_term' ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-600'
              }`}
            >
              {t(lang, '২য় টার্ম', '2nd Term')}
            </button>
            <button
              type="button"
              onClick={() => setExamTerm('annual')}
              className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                examTerm === 'annual' ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-600'
              }`}
            >
              {t(lang, 'অ্যানুয়াল', 'Annual')}
            </button>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setLayoutMode('exact_3x2')}
              className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                layoutMode === 'exact_3x2' ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-600'
              }`}
            >
              {t(lang, 'আসল সাইজ (3"×2")', 'Exact 3"×2"')}
            </button>
            <button
              type="button"
              onClick={() => setLayoutMode('fit_one_a4')}
              className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                layoutMode === 'fit_one_a4' ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-600'
              }`}
            >
              {t(lang, '১টি A4 পেজে সব ফিট', 'Fit All on 1 A4')}
            </button>
          </div>

          <button
            type="button"
            disabled={printing || ticketItems.length === 0 || hasFeeDueLock}
            onClick={async () => {
              setPrinting(true);
              try {
                const mode = await handleSmartPrint(
                  sheetContainerRef.current,
                  `hall_tickets_${selectedClass.replace(/\s+/g, '_')}.pdf`
                );
                if (mode === 'downloaded') {
                  setMessage({
                    type: 'success',
                    text: t(lang, 'হল টিকিট PDF হিসেবে ডাউনলোড হয়েছে।', 'Hall Tickets saved as PDF.'),
                  });
                }
              } finally {
                setPrinting(false);
              }
            }}
            className="px-4 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-50 flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>{printing ? t(lang, 'তৈরি হচ্ছে...', 'Preparing...') : t(lang, 'প্রিন্ট / সেভ A4', 'Print / Save A4')}</span>
          </button>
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

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left Setup & Unlimited Multi-Student Selector */}
        {canEdit && (
          <div className="no-print xl:col-span-4 space-y-4">
            {/* Student Multi-Select & Copies Box */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                <h3 className="text-sm font-bold text-slate-950">
                  {t(lang, 'শিক্ষার্থী নির্বাচন (কোনো লিমিট নেই)', 'Select Students (No Limit)')}
                </h3>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSelectedIds(visibleStudents.slice(0, 1).map((s) => s.id))}
                    className="px-2 py-1 text-[11px] font-medium border border-slate-200 rounded hover:bg-slate-50"
                  >
                    {t(lang, '১টি', '1 Only')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedIds(visibleStudents.map((s) => s.id))}
                    className="px-2 py-1 text-[11px] font-medium border border-slate-200 rounded hover:bg-slate-50"
                  >
                    {t(lang, 'সবগুলো', 'All')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedIds([])}
                    className="px-2 py-1 text-[11px] font-medium border border-slate-200 rounded hover:bg-slate-50"
                  >
                    {t(lang, 'খালি', 'Clear')}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                <label className="text-xs font-medium text-slate-700">
                  {t(lang, 'প্রতি শিক্ষার্থীর কপি সংখ্যা:', 'Copies per student:')}
                </label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={copiesPerStudent}
                  onChange={(e) => setCopiesPerStudent(Math.max(1, Number(e.target.value) || 1))}
                  className="w-20 px-2.5 py-1 text-xs font-mono font-bold border border-slate-300 rounded bg-white text-center"
                />
              </div>

              <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {visibleStudents.map((stu) => {
                  const checked = selectedIds.includes(stu.id);
                  return (
                    <button
                      key={stu.id}
                      type="button"
                      onClick={() => toggleStudentSelection(stu.id)}
                      className={`w-full px-3 py-2 text-left text-xs flex items-center gap-2.5 transition-colors ${
                        checked ? 'bg-slate-100/80 text-slate-950' : 'bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {checked ? (
                        <CheckSquare className="w-4 h-4 text-[#535C4B] shrink-0" />
                      ) : (
                        <Square className="w-4 h-4 text-slate-400 shrink-0" />
                      )}
                      <span className="font-mono font-bold shrink-0">R:{stu.roll_no}</span>
                      <span className="truncate flex-1 font-medium">{stu.name}</span>
                      <span className="text-[10px] font-mono text-slate-500 shrink-0">{stu.class_name}</span>
                    </button>
                  );
                })}
                {visibleStudents.length === 0 && (
                  <p className="p-4 text-center text-xs text-slate-400">
                    {t(lang, 'এই ক্লাসে কোনো শিক্ষার্থী নেই।', 'No students in this class.')}
                  </p>
                )}
              </div>
            </div>

            {/* Hall Ticket Info & Subjects Setup */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3.5">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                <h3 className="text-sm font-bold text-slate-950">
                  {t(lang, 'রুম ও সাবজেক্ট সেটআপ', 'Room & Subjects Setup')}
                </h3>
                <button
                  type="button"
                  onClick={handleSaveSchedule}
                  disabled={saving}
                  className="px-3 py-1.5 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-50 flex items-center gap-1.5"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{saving ? t(lang, 'সেভ হচ্ছে...', 'Saving...') : t(lang, 'সেভ করুন', 'Save')}</span>
                </button>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t(lang, 'পরীক্ষার শিরোনাম', 'Exam Title')}
                </label>
                <input
                  type="text"
                  value={examTitle}
                  onChange={(e) => setExamTitle(e.target.value)}
                  className="w-full px-3 py-1.5 text-sm border border-slate-200 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t(lang, 'সেকশন (Sec)', 'Section')}
                  </label>
                  <input
                    type="text"
                    value={sectionName}
                    onChange={(e) => setSectionName(e.target.value)}
                    className="w-full px-3 py-1.5 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t(lang, 'রুম নাম্বার (Room No.)', 'Room No.')}
                  </label>
                  <input
                    type="text"
                    value={roomNo}
                    onChange={(e) => setRoomNo(e.target.value)}
                    className="w-full px-3 py-1.5 text-sm border border-slate-200 rounded-lg font-mono font-bold"
                  />
                </div>
              </div>

              <div className="space-y-2 pt-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800">
                    {t(lang, 'সাবজেক্ট তালিকা', 'Subjects List')}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setRows(buildDefaultRows())}
                      className="px-2 py-1 text-[11px] font-medium border border-slate-200 rounded hover:bg-slate-50 flex items-center gap-1"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>{t(lang, 'লোড', 'Load')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setRows([...rows, { date: '', day: '', time: '07:30 - 10:00 AM', subject: '' }])
                      }
                      className="px-2 py-1 text-[11px] font-medium border border-slate-200 rounded hover:bg-slate-50 flex items-center gap-1"
                    >
                      <Plus className="w-3 h-3" />
                      <span>{t(lang, 'যোগ', 'Add')}</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5 max-h-[280px] overflow-y-auto pr-1">
                  {rows.map((row, idx) => (
                    <div key={idx} className="grid grid-cols-12 gap-1.5 items-center border border-slate-200 rounded-lg p-1.5 bg-slate-50/50">
                      <input
                        type="text"
                        value={row.subject}
                        onChange={(e) => handleRowChange(idx, 'subject', e.target.value)}
                        placeholder={t(lang, 'বিষয়ের নাম', 'Subject name')}
                        className="col-span-7 px-2 py-1 text-xs border border-slate-200 rounded bg-white"
                      />
                      <input
                        type="date"
                        value={row.date}
                        onChange={(e) => handleRowChange(idx, 'date', e.target.value)}
                        className="col-span-4 px-1.5 py-1 text-[10px] border border-slate-200 rounded bg-white font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => setRows((prev) => prev.filter((_, i) => i !== idx))}
                        className="col-span-1 p-1 text-red-600 hover:bg-red-50 rounded flex justify-center"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Right Live A4 Preview & Print Area */}
        <div className={`${canEdit ? 'xl:col-span-8' : 'xl:col-span-12'} overflow-x-auto`}>
          {hasFeeDueLock ? (
            <div className="bg-red-50 border border-red-200 rounded-xl p-10 text-center space-y-3 max-w-2xl mx-auto">
              <div className="w-12 h-12 rounded-full bg-red-100 text-red-700 flex items-center justify-center mx-auto">
                <Lock className="w-6 h-6" />
              </div>
              <h3 className="text-base font-bold text-red-900">
                {t(lang, 'বেতন বকেয়া থাকার কারণে অ্যাডমিট কার্ড / হল টিকিট বন্ধ রয়েছে', 'Admit Card Locked Due to Pending Fee Due')}
              </h3>
              <p className="text-xs text-red-800 max-w-md mx-auto leading-relaxed">
                {feeDueLockMsg ||
                  t(
                    lang,
                    'আপনার বেতন বকেয়া রয়েছে। বকেয়া পরিশোধ না করা পর্যন্ত অ্যাডমিট কার্ড / হল টিকিট দেখা যাবে না।',
                    'You have pending fee dues. Please clear your fee payment with the school office to view or print your Admit Card.'
                  )}
              </p>
              {(studentSelf?.fee_due ?? 0) > 0 && (
                <div className="inline-block px-4 py-2 bg-white border border-red-200 rounded-lg font-mono text-sm font-bold text-red-800">
                  {t(lang, 'বকেয়া পরিমাণ:', 'Pending Due:')} ₹{(studentSelf?.fee_due || 0).toLocaleString('en-IN')}
                  {studentSelf?.fee_due_note ? ` (${studentSelf.fee_due_note})` : ''}
                </div>
              )}
            </div>
          ) : pages.length > 0 ? (
            <div ref={sheetContainerRef} className="space-y-6">
              {pages.map((page, pageIdx) => (
                <div
                  key={pageIdx}
                  className="a4-sheet border border-amber-200 mx-auto bg-white p-[8mm] print-container"
                >
                  <div
                    className="grid justify-center content-start"
                    style={{
                      gridTemplateColumns: `repeat(${page.cols}, ${3 * page.scale}in)`,
                      gap: `${0.08}in`,
                    }}
                  >
                    {page.items.map((item) => (
                      <HallTicketCard
                        key={item.key}
                        student={item.student}
                        settings={settings}
                        examTitle={examTitle}
                        sectionName={sectionName}
                        roomNo={roomNo}
                        rows={rows}
                        qrDataUrl={qrMap[item.student.id]}
                        scale={page.scale}
                      />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-xs text-slate-500">
              {t(lang, 'হল টিকিট দেখতে অন্তত ১ জন শিক্ষার্থী নির্বাচন করুন।', 'Select at least 1 student to generate Hall Tickets.')}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
