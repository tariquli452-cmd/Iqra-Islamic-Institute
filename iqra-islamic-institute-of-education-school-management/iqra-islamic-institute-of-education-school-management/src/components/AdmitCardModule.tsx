import { useEffect, useId, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { CheckSquare, ChevronDown, ChevronUp, ClipboardCheck, Lock, Pencil, Plus, Printer, RefreshCw, Save, Scissors, Square, Trash2, User } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { handleSmartPrint } from '../lib/printPdf';
import { CLASS_LABELS_BN, CLASS_LIST, getSubjectsForClass, t } from '../i18n';
import SchoolHeaderBlock from './SchoolHeaderBlock';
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

const DEFAULT_INSTRUCTIONS =
  '1. Bring this Admit Card to the examination hall daily.\n2. Reach the exam room at least 15 minutes before the scheduled time.\n3. Electronic gadgets and unfair means are strictly prohibited.';

function AdmitCardSheet({
  student,
  settings,
  examTitle,
  sectionName,
  roomNo,
  resultDate,
  examCenter,
  reportingTime,
  instructions,
  rows,
  qrDataUrl,
  onEditSubjectRow,
}: {
  student: Student;
  settings: SchoolSettings;
  examTitle: string;
  sectionName: string;
  roomNo: string;
  resultDate: string;
  examCenter: string;
  reportingTime: string;
  instructions: string;
  rows: AdmitScheduleRow[];
  qrDataUrl?: string;
  onEditSubjectRow?: (index: number) => void;
}) {
  const filledRows = rows
    .map((row, originalIndex) => ({ row, originalIndex }))
    .filter(({ row }) => row.subject.trim());
  const instructionLines = (instructions || DEFAULT_INSTRUCTIONS)
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  return (
    <div className="a4-sheet border border-slate-300 mx-auto bg-white p-[10mm] print-container flex flex-col">
      <div className="border-2 border-[#0D3440] p-1 flex-1 flex flex-col">
        <div className="border border-[#b98349] p-5 flex-1 flex flex-col justify-between gap-4">
          <div className="space-y-4">
            <SchoolHeaderBlock
              settings={settings}
              documentTitle={`ADMIT CARD · ${examTitle.toUpperCase()}`}
              compact
            />

            {/* Student Details & Photo */}
            <div className="grid grid-cols-[1fr_112px] gap-4 items-start">
              <table className="w-full text-xs border-collapse border border-slate-300">
                <tbody>
                  <tr>
                    <td className="border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-semibold text-slate-700 w-32">
                      Student Name
                    </td>
                    <td className="border border-slate-300 px-2.5 py-1.5 font-bold text-slate-950" colSpan={3}>
                      {student.name}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-semibold text-slate-700">
                      Student ID
                    </td>
                    <td className="border border-slate-300 px-2.5 py-1.5 font-mono font-bold text-slate-900">
                      {student.student_code}
                    </td>
                    <td className="border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-semibold text-slate-700 w-24">
                      Roll No.
                    </td>
                    <td className="border border-slate-300 px-2.5 py-1.5 font-mono font-extrabold text-slate-950 text-sm">
                      {student.roll_no}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-semibold text-slate-700">
                      Class / Section
                    </td>
                    <td className="border border-slate-300 px-2.5 py-1.5 font-semibold text-slate-900">
                      {student.class_name} ({sectionName || 'A'})
                    </td>
                    <td className="border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-semibold text-slate-700">
                      Room No.
                    </td>
                    <td className="border border-slate-300 px-2.5 py-1.5 font-mono font-bold text-slate-950">
                      {roomNo || '01'}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-semibold text-slate-700">
                      Father&apos;s Name
                    </td>
                    <td className="border border-slate-300 px-2.5 py-1.5 text-slate-900">
                      {student.father_name || '—'}
                    </td>
                    <td className="border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-semibold text-slate-700">
                      Mother&apos;s Name
                    </td>
                    <td className="border border-slate-300 px-2.5 py-1.5 text-slate-900">
                      {student.mother_name || '—'}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-semibold text-slate-700">
                      Date of Birth
                    </td>
                    <td className="border border-slate-300 px-2.5 py-1.5 font-mono text-slate-900">
                      {student.dob || '—'}
                    </td>
                    <td className="border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-semibold text-slate-700">
                      Contact No.
                    </td>
                    <td className="border border-slate-300 px-2.5 py-1.5 font-mono text-slate-900">
                      {student.phone || '—'}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-semibold text-slate-700">
                      Exam Centre
                    </td>
                    <td className="border border-slate-300 px-2.5 py-1.5 text-slate-900" colSpan={3}>
                      {examCenter || settings.school_name}
                      {reportingTime ? ` · Reporting: ${reportingTime}` : ''}
                    </td>
                  </tr>
                </tbody>
              </table>

              <div className="flex flex-col items-center gap-2">
                <div className="w-[104px] h-[126px] border-2 border-slate-400 bg-slate-50 flex items-center justify-center overflow-hidden">
                  {student.photo_url ? (
                    <img
                      src={student.photo_url}
                      alt={student.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="text-center text-slate-400 px-2">
                      <User className="w-8 h-8 mx-auto mb-1" />
                      <span className="text-[9px] font-semibold uppercase tracking-wide block">
                        Photo
                      </span>
                    </div>
                  )}
                </div>
                <span className="text-[9px] font-mono text-slate-600 font-semibold">
                  ADMIT: HT-{student.student_code}
                </span>
              </div>
            </div>

            {/* Examination Schedule Table */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#0D3440]">
                  Examination Programme / Timetable
                </h4>
                <span className="text-[10px] font-mono text-slate-500">
                  Academic Session: {settings.academic_session}
                </span>
              </div>
              <table className="w-full text-xs border-collapse border border-slate-300">
                <thead>
                  <tr className="bg-[#0D3440] text-white text-left">
                    <th className="border border-slate-400 px-2.5 py-1.5 w-10 text-center">#</th>
                    <th className="border border-slate-400 px-2.5 py-1.5 w-28">Date</th>
                    <th className="border border-slate-400 px-2.5 py-1.5 w-28">Day</th>
                    <th className="border border-slate-400 px-2.5 py-1.5 w-36">Time</th>
                    <th className="border border-slate-400 px-2.5 py-1.5">Subject</th>
                  </tr>
                </thead>
                <tbody>
                  {filledRows.length > 0 ? (
                    filledRows.map(({ row, originalIndex }, idx) => (
                      <tr key={originalIndex} className={idx % 2 === 1 ? 'bg-slate-50/70' : 'bg-white'}>
                        <td className="border border-slate-300 px-2.5 py-1.5 text-center font-mono text-slate-600">
                          {idx + 1}
                        </td>
                        <td className="border border-slate-300 px-2.5 py-1.5 font-mono font-semibold text-slate-900">
                          {row.date || '—'}
                        </td>
                        <td className="border border-slate-300 px-2.5 py-1.5 text-slate-700">
                          {row.day || getDayFromDate(row.date) || '—'}
                        </td>
                        <td className="border border-slate-300 px-2.5 py-1.5 font-mono text-slate-800">
                          {row.time || '—'}
                        </td>
                        <td
                          onClick={onEditSubjectRow ? () => onEditSubjectRow(originalIndex) : undefined}
                          title={onEditSubjectRow ? 'Click to edit subject name' : undefined}
                          className={`border border-slate-300 px-2.5 py-1.5 font-semibold text-slate-950 ${
                            onEditSubjectRow ? 'cursor-pointer hover:bg-amber-50/70 transition-colors' : ''
                          }`}
                        >
                          {row.subject}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={5} className="border border-slate-300 px-3 py-4 text-center text-slate-500">
                        As per class examination schedule.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Result Date & Instructions & QR Verification */}
            {resultDate?.trim() && (
              <div className="border border-slate-300 bg-[#dce6ee]/60 rounded-lg px-3 py-1.5 flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-800">
                  পরীক্ষার ফলাফল Date / Result Date:
                </span>
                <span className="font-mono font-bold text-slate-950">
                  {formatDisplayDate(resultDate)}
                </span>
              </div>
            )}

            <div className="grid grid-cols-[1fr_auto] gap-4 items-center border border-slate-200 bg-slate-50/70 rounded-lg p-3">
              <div className="space-y-1">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-800">
                  Instructions for Candidates
                </p>
                <div className="text-[11px] text-slate-700 leading-relaxed space-y-0.5">
                  {instructionLines.map((line, i) => (
                    <p key={i}>{line}</p>
                  ))}
                </div>
              </div>
              <div className="flex flex-col items-center shrink-0">
                <div className="w-20 h-20 border border-slate-400 bg-white p-1 flex items-center justify-center">
                  {qrDataUrl ? (
                    <img
                      src={qrDataUrl}
                      alt={`QR ${student.student_code}`}
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <span className="text-[8px] font-mono text-slate-400">QR...</span>
                  )}
                </div>
                <span className="text-[8px] font-mono font-bold text-slate-600 mt-1">
                  SCAN TO VERIFY
                </span>
              </div>
            </div>
          </div>

          {/* Signature Row */}
          <div className="pt-4 grid grid-cols-3 gap-6 text-center text-xs text-slate-700 items-end">
            <div>
              <div className="h-12 flex items-end justify-center pb-1" />
              <div className="border-t border-slate-500 pt-1.5 font-semibold">
                Student Signature
              </div>
            </div>
            <div>
              <div className="h-12 flex items-end justify-center pb-1" />
              <div className="border-t border-slate-500 pt-1.5 font-semibold">
                Class Teacher
              </div>
            </div>
            <div>
              <div className="h-12 flex items-end justify-center pb-1">
                {settings.headmaster_signature_url && (
                  <img
                    src={settings.headmaster_signature_url}
                    alt="Headmaster Signature"
                    className="max-h-11 max-w-[140px] object-contain mix-blend-multiply"
                  />
                )}
              </div>
              <div className="border-t border-slate-500 pt-1.5 font-semibold">
                Headmaster ({settings.principal_name || 'Head'})
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function formatDisplayDate(dateStr: string): string {
  if (!dateStr) return '';
  const m = dateStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  return dateStr;
}

function AdmitCardTwoUpItem({
  student,
  settings,
  examTitle,
  sectionName,
  roomNo,
  resultDate,
  rows,
  qrDataUrl,
  onEditSubjectRow,
}: {
  student: Student;
  settings: SchoolSettings;
  examTitle: string;
  sectionName: string;
  roomNo: string;
  resultDate: string;
  rows: AdmitScheduleRow[];
  qrDataUrl?: string;
  onEditSubjectRow?: (index: number) => void;
}) {
  const uid = useId().replace(/:/g, '');
  const arcId = `admit-arc-${uid}`;
  const patH = `admit-wave-h-${uid}`;
  const patV = `admit-wave-v-${uid}`;

  const schoolUpper = (settings.school_name || 'SCHOOL NAME').toUpperCase();
  const arcFontSize =
    schoolUpper.length > 44
      ? 15.5
      : schoolUpper.length > 38
      ? 17.5
      : schoolUpper.length > 31
      ? 20
      : schoolUpper.length > 24
      ? 22
      : 24;

  const minRows = 11;
  const displayRows: AdmitScheduleRow[] =
    rows.length >= minRows
      ? rows
      : [
          ...rows,
          ...Array.from({ length: minRows - rows.length }, () => ({
            date: '',
            day: '',
            time: '',
            subject: '',
          })),
        ];

  const rowPadClass = displayRows.length > 12 ? 'py-[2.5px] text-[9.5px]' : 'py-[4.5px] text-[10.5px]';

  return (
    <div className="admit-two-up-card relative w-full h-full bg-[#e9c896] p-[7px] box-border select-none">
      {/* Braided Warm Gold Ribbon Border (matching reference Admit Card photo) */}
      <svg className="pointer-events-none absolute top-0 left-0 right-0 w-full h-[7px]" aria-hidden="true">
        <defs>
          <pattern id={patH} width="26" height="7" patternUnits="userSpaceOnUse">
            <rect width="26" height="7" fill="#e9c896" />
            <path d="M0 7 C6.5 0, 19.5 0, 26 7" fill="none" stroke="#c87e34" strokeWidth="1.6" opacity="0.85" />
            <path d="M0 0 C6.5 7, 19.5 7, 26 0" fill="none" stroke="#f8e8cc" strokeWidth="1.2" opacity="0.9" />
          </pattern>
        </defs>
        <rect width="100%" height="7" fill={`url(#${patH})`} />
      </svg>
      <svg className="pointer-events-none absolute bottom-0 left-0 right-0 w-full h-[7px]" aria-hidden="true">
        <rect width="100%" height="7" fill={`url(#${patH})`} />
      </svg>
      <svg className="pointer-events-none absolute top-0 bottom-0 left-0 w-[7px] h-full" aria-hidden="true">
        <defs>
          <pattern id={patV} width="7" height="26" patternUnits="userSpaceOnUse">
            <rect width="7" height="26" fill="#e9c896" />
            <path d="M7 0 C0 6.5, 0 19.5, 7 26" fill="none" stroke="#c87e34" strokeWidth="1.6" opacity="0.85" />
            <path d="M0 0 C7 6.5, 7 19.5, 0 26" fill="none" stroke="#f8e8cc" strokeWidth="1.2" opacity="0.9" />
          </pattern>
        </defs>
        <rect width="7" height="100%" fill={`url(#${patV})`} />
      </svg>
      <svg className="pointer-events-none absolute top-0 bottom-0 right-0 w-[7px] h-full" aria-hidden="true">
        <rect width="7" height="100%" fill={`url(#${patV})`} />
      </svg>

      {/* Inner Parchment Content Area */}
      <div className="relative z-10 w-full h-full bg-[#fbfaf6] border border-[#c98842] px-4 pt-1 pb-2.5 flex flex-col justify-between overflow-hidden">
        <div>
          {/* Arched School Name + Centered Crest Logo */}
          <div className="relative flex flex-col items-center">
            <svg
              viewBox="0 0 480 84"
              className="-mx-3.5 w-[calc(100%+28px)] h-auto overflow-visible block"
              aria-label={settings.school_name}
            >
              <defs>
                <path id={arcId} d="M 8 78 Q 240 -14 472 78" fill="none" />
              </defs>
              <text
                fill="#1e293b"
                fontSize={arcFontSize}
                fontWeight="700"
                letterSpacing="0.6"
                className="font-sans"
              >
                <textPath href={`#${arcId}`} startOffset="50%" textAnchor="middle">
                  {schoolUpper}
                </textPath>
              </text>
            </svg>

            <div className="-mt-[46px] relative z-10 w-[52px] h-[52px] rounded-full bg-white border border-slate-300 shadow-xs overflow-hidden flex items-center justify-center p-0.5">
              {settings.logo_url ? (
                <img
                  src={settings.logo_url}
                  alt={settings.school_name}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain"
                />
              ) : (
                <span className="text-[8px] font-bold text-slate-500">LOGO</span>
              )}
            </div>

            {settings.registration_no?.trim() && (
              <p className="mt-0.5 text-[8.5px] font-mono font-semibold text-slate-600 leading-none">
                Reg. No.: {settings.registration_no.trim()}
              </p>
            )}
          </div>

          {/* Boxed Exam Title & Admit Card Pill */}
          <div className="mt-2 flex flex-col items-center gap-1.5">
            <div className="bg-[#dce6ee] border border-slate-600 rounded-[4px] px-4 py-1 text-center text-[13px] font-medium text-slate-900 leading-tight max-w-full">
              {examTitle}
            </div>
            <div className="bg-[#dce6ee] border border-slate-600 rounded-[4px] px-4 py-0.5 text-center text-[11.5px] font-semibold text-slate-900 leading-tight">
              Admit Card
            </div>
          </div>

          {/* Student Dotted Info Lines */}
          <div className="mt-3 space-y-1.5 text-[11px] text-slate-900">
            <div className="flex items-end gap-1.5">
              <span className="shrink-0 font-medium">Name</span>
              <span className="flex-1 border-b border-dotted border-slate-700 px-1.5 font-bold text-slate-950 truncate leading-tight">
                {student.name}
              </span>
              <span className="shrink-0 font-medium ml-1">Roll no.</span>
              <span className="w-16 border-b border-dotted border-slate-700 px-1 font-mono font-extrabold text-center text-slate-950 leading-tight">
                {student.roll_no}
              </span>
            </div>

            <div className="flex items-end gap-1.5">
              <span className="shrink-0 font-medium">Class</span>
              <span className="flex-1 border-b border-dotted border-slate-700 px-1.5 font-semibold text-center text-slate-950 truncate leading-tight">
                {student.class_name}
              </span>
              <span className="shrink-0 font-medium">Sec</span>
              <span className="w-12 border-b border-dotted border-slate-700 px-1 font-semibold text-center text-slate-950 leading-tight">
                {sectionName || 'A'}
              </span>
              <span className="shrink-0 font-medium">Room No.</span>
              <span className="w-14 border-b border-dotted border-slate-700 px-1 font-mono font-bold text-center text-slate-950 leading-tight">
                {roomNo || '01'}
              </span>
            </div>
          </div>
        </div>

        {/* Timetable Area with Centered Faded Watermark Logo */}
        <div className="relative flex-1 flex flex-col justify-start mt-2.5">
          {settings.logo_url && (
            <img
              src={settings.logo_url}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              className="pointer-events-none select-none absolute left-1/2 top-[52%] -translate-x-1/2 -translate-y-1/2 w-[185px] h-[185px] object-contain opacity-[0.14] grayscale"
            />
          )}

          <p className="relative z-10 text-center text-[13px] font-semibold text-[#b85634] mb-1 tracking-wide">
            পরীক্ষার সময়সূচী
          </p>

          <table className="relative z-10 w-full border-collapse border border-slate-700 text-slate-900">
            <thead>
              <tr className="text-[10.5px] font-semibold bg-white/40">
                <th className="border border-slate-700 px-1.5 py-[4px] w-[22%] text-center">Date</th>
                <th className="border border-slate-700 px-1.5 py-[4px] w-[21%] text-center">Day</th>
                <th className="border border-slate-700 px-1.5 py-[4px] w-[27%] text-center">Time</th>
                <th className="border border-slate-700 px-1.5 py-[4px] w-[30%] text-center">Subject</th>
              </tr>
            </thead>
            <tbody>
              {displayRows.map((row, idx) => (
                <tr key={idx} className="bg-transparent">
                  <td className={`border border-slate-700 px-1.5 ${rowPadClass} font-mono text-center whitespace-nowrap`}>
                    {formatDisplayDate(row.date)}
                  </td>
                  <td className={`border border-slate-700 px-1.5 ${rowPadClass} text-center whitespace-nowrap`}>
                    {row.day || (row.date ? getDayFromDate(row.date) : '')}
                  </td>
                  <td className={`border border-slate-700 px-1.5 ${rowPadClass} font-mono text-center whitespace-nowrap`}>
                    {row.date || row.subject ? row.time : ''}
                  </td>
                  <td
                    onClick={onEditSubjectRow ? () => onEditSubjectRow(idx) : undefined}
                    title={onEditSubjectRow ? 'Click to edit or add subject' : undefined}
                    className={`border border-slate-700 px-1.5 ${rowPadClass} font-medium truncate max-w-[120px] ${
                      onEditSubjectRow ? 'cursor-pointer hover:bg-amber-100/60 transition-colors' : ''
                    }`}
                  >
                    {row.subject}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Bottom Result Date + Headmaster Signature + Mini QR Row */}
          <div className="relative z-10 border-x border-b border-slate-700 px-2 py-1.5 flex items-end justify-between gap-2 bg-white/35">
            <div className="flex items-end gap-1.5 text-[11px] font-medium text-slate-900 min-w-0 flex-1 pb-0.5">
              <span className="shrink-0">পরীক্ষার ফলাফল Date</span>
              <span className="flex-1 border-b border-dotted border-slate-700 px-1 font-mono font-semibold text-slate-950 text-[10.5px] truncate">
                {resultDate ? formatDisplayDate(resultDate) : ''}
              </span>
            </div>

            <div className="flex items-end gap-2 shrink-0">
              <div className="flex flex-col items-center w-[88px]">
                <div className="h-[24px] flex items-end justify-center pb-0.5">
                  {settings.headmaster_signature_url && (
                    <img
                      src={settings.headmaster_signature_url}
                      alt="Headmaster Sign"
                      className="max-h-[22px] max-w-[82px] object-contain mix-blend-multiply"
                    />
                  )}
                </div>
                <span className="w-full border-t border-slate-600 text-center text-[8px] font-semibold text-slate-700 leading-tight pt-0.5">
                  Headmaster
                </span>
              </div>

              {qrDataUrl && (
                <div className="w-[34px] h-[34px] border border-slate-500 bg-white p-[1px] shrink-0">
                  <img
                    src={qrDataUrl}
                    alt={`QR ${student.student_code}`}
                    className="w-full h-full object-contain"
                  />
                </div>
              )}
            </div>
          </div>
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
  const [cardType, setCardType] = useState<'admit_two_up' | 'admit_card' | 'hall_ticket'>('admit_two_up');
  const [copiesPerStudent, setCopiesPerStudent] = useState<number>(1);
  const [layoutMode, setLayoutMode] = useState<'exact_3x2' | 'fit_one_a4'>('exact_3x2');
  const [examTerm, setExamTerm] = useState<ExamTerm>('annual');

  const [examTitle, setExamTitle] = useState(getDefaultTitle('annual', settings.academic_session));
  const [sectionName, setSectionName] = useState('A');
  const [roomNo, setRoomNo] = useState('01');
  const [resultDate, setResultDate] = useState('');
  const [examCenter, setExamCenter] = useState(settings.school_name);
  const [reportingTime, setReportingTime] = useState('07:15 AM');
  const [instructions, setInstructions] = useState(DEFAULT_INSTRUCTIONS);
  const [rows, setRows] = useState<AdmitScheduleRow[]>([]);
  const [qrMap, setQrMap] = useState<Record<number, string>>({});

  const [saving, setSaving] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [feeDueLockMsg, setFeeDueLockMsg] = useState<string | null>(null);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [subjectEditorOpen, setSubjectEditorOpen] = useState(false);
  const [newSubjectName, setNewSubjectName] = useState('');
  const [newSubjectDate, setNewSubjectDate] = useState('');
  const [newSubjectTime, setNewSubjectTime] = useState('07:30 - 10:00 AM');
  const [pendingFocusRow, setPendingFocusRow] = useState<number | null>(null);
  const subjectInputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const subjectEditorRef = useRef<HTMLDivElement>(null);
  const subjectDatalistId = `admit-subject-suggestions-${useId().replace(/:/g, '')}`;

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
      return classSubjects.slice(0, 20).map((sub, i) => {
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

  const subjectSuggestions = useMemo(() => {
    const names = new Set<string>();
    for (const sub of classSubjects) {
      if (sub.name?.trim()) names.add(sub.name.trim());
      if (sub.name_bn?.trim()) names.add(`${sub.name} (${sub.name_bn})`);
    }
    return Array.from(names);
  }, [classSubjects]);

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
          setResultDate(saved.result_date || '');
          setExamCenter(saved.exam_center || settings.school_name);
          setReportingTime(saved.reporting_time || '07:15 AM');
          setInstructions(saved.instructions || DEFAULT_INSTRUCTIONS);
          setRows(saved.rows);
        } else {
          setExamTitle(getDefaultTitle(examTerm, settings.academic_session));
          setSectionName('A');
          setRoomNo('01');
          setResultDate('');
          setExamCenter(settings.school_name);
          setReportingTime('07:15 AM');
          setInstructions(DEFAULT_INSTRUCTIONS);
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

  const twoUpPages = useMemo(() => {
    const result: Array<typeof ticketItems> = [];
    for (let i = 0; i < ticketItems.length; i += 2) {
      result.push(ticketItems.slice(i, i + 2));
    }
    return result;
  }, [ticketItems]);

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

  const handleQuickAddSubject = () => {
    const trimmed = newSubjectName.trim();
    if (!trimmed || rows.length >= 20) return;
    const isoDate = newSubjectDate.trim();
    setRows((prev) => [
      ...prev,
      {
        date: isoDate,
        day: isoDate ? getDayFromDate(isoDate) : '',
        time: newSubjectTime.trim() || '07:30 - 10:00 AM',
        subject: trimmed,
      },
    ]);
    setNewSubjectName('');
    setNewSubjectDate('');
  };

  const handleAddBlankSubjectRow = () => {
    if (rows.length >= 20) return;
    const nextIdx = rows.length;
    setRows((prev) => [
      ...prev,
      { date: '', day: '', time: newSubjectTime.trim() || '07:30 - 10:00 AM', subject: '' },
    ]);
    setSubjectEditorOpen(true);
    setPendingFocusRow(nextIdx);
  };

  const handleEditSubjectFromCard = (index: number) => {
    if (!canEdit) return;
    if (index >= rows.length && rows.length < 20) {
      const targetIndex = Math.min(index, 19);
      setRows((prev) => {
        const next = [...prev];
        while (next.length <= targetIndex && next.length < 20) {
          next.push({ date: '', day: '', time: newSubjectTime.trim() || '07:30 - 10:00 AM', subject: '' });
        }
        return next;
      });
      setSubjectEditorOpen(true);
      setPendingFocusRow(targetIndex);
      return;
    }
    setSubjectEditorOpen(true);
    setPendingFocusRow(index);
  };

  useEffect(() => {
    if (subjectEditorOpen && pendingFocusRow !== null) {
      const timer = window.setTimeout(() => {
        subjectEditorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        const inputEl = subjectInputRefs.current[pendingFocusRow];
        if (inputEl) {
          inputEl.focus();
          inputEl.select();
        }
        setPendingFocusRow(null);
      }, 60);
      return () => window.clearTimeout(timer);
    }
  }, [subjectEditorOpen, pendingFocusRow, rows.length]);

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
          result_date: resultDate,
          exam_center: examCenter || settings.school_name,
          reporting_time: reportingTime,
          instructions,
          rows,
        }),
      });
      setMessage({
        type: 'success',
        text: t(
          lang,
          `${scheduleClassKey} এর অ্যাডমিট কার্ড ও হল টিকিট তথ্য সেভ হয়েছে!`,
          `Admit Card & Hall Ticket setup saved for ${scheduleClassKey}!`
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
                {cardType === 'admit_two_up'
                  ? t(lang, 'অ্যাডমিট কার্ড (১টি A4 পেজে ২ জন)', 'Admit Card (2 per A4 Page)')
                  : cardType === 'admit_card'
                  ? t(lang, 'অ্যাডমিট কার্ড (A4 সিঙ্গেল)', 'Admit Card (Single A4)')
                  : t(lang, 'এক্সাম হল টিকিট (৩" × ২" QR)', 'Exam Hall Ticket (3" × 2" QR)')}
              </h2>
              <p className="text-[11px] text-slate-500">
                {cardType === 'admit_two_up'
                  ? t(
                      lang,
                      `মোট অ্যাডমিট কার্ড: ${ticketItems.length} টি (${twoUpPages.length} টি A4 ল্যান্ডস্কেপ পেজ) · প্রতি পেজে ২ জন স্টুডেন্ট`,
                      `Total Admit Cards: ${ticketItems.length} (${twoUpPages.length} A4 Landscape pages) · 2 Students per Page`
                    )
                  : cardType === 'admit_card'
                  ? t(
                      lang,
                      `মোট অ্যাডমিট কার্ড: ${ticketItems.length} টি · ছবি, পরীক্ষার সূচি, QR ও হেডমাস্টার সিগনেচারসহ`,
                      `Total Admit Cards: ${ticketItems.length} · Photo, Exam Timetable, QR & Headmaster Signature`
                    )
                  : t(
                      lang,
                      `মোট টিকিট: ${ticketItems.length} টি · ছবি ছাড়া শুধুমাত্র QR, রোল, রুম ও সাবজেক্ট`,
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

          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setCardType('admit_two_up')}
              className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                cardType === 'admit_two_up' ? 'bg-[#0D3440] text-white shadow-sm' : 'text-slate-600'
              }`}
            >
              {t(lang, '২-আপ অ্যাডমিট (A4-এ ২ জন)', '2-Up Admit (2/A4)')}
            </button>
            <button
              type="button"
              onClick={() => setCardType('admit_card')}
              className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                cardType === 'admit_card' ? 'bg-[#0D3440] text-white shadow-sm' : 'text-slate-600'
              }`}
            >
              {t(lang, 'সিঙ্গেল A4', 'Single A4')}
            </button>
            <button
              type="button"
              onClick={() => setCardType('hall_ticket')}
              className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                cardType === 'hall_ticket' ? 'bg-[#0D3440] text-white shadow-sm' : 'text-slate-600'
              }`}
            >
              {t(lang, 'হল টিকিট (3"×2")', 'Hall Ticket (3"×2")')}
            </button>
          </div>

          {cardType === 'hall_ticket' && (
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
          )}

          <button
            type="button"
            disabled={printing || ticketItems.length === 0 || hasFeeDueLock}
            onClick={async () => {
              setPrinting(true);
              try {
                const filePrefix =
                  cardType === 'admit_two_up'
                    ? 'admit_cards_2up_A4'
                    : cardType === 'admit_card'
                    ? 'admit_cards'
                    : 'hall_tickets';
                const orientation = cardType === 'admit_two_up' ? 'landscape' : 'portrait';
                const mode = await handleSmartPrint(
                  sheetContainerRef.current,
                  `${filePrefix}_${selectedClass.replace(/\s+/g, '_')}.pdf`,
                  orientation
                );
                if (mode === 'downloaded') {
                  setMessage({
                    type: 'success',
                    text:
                      cardType === 'hall_ticket'
                        ? t(lang, 'হল টিকিট PDF হিসেবে ডাউনলোড হয়েছে।', 'Hall Tickets saved as PDF.')
                        : t(lang, 'অ্যাডমিট কার্ড PDF হিসেবে ডাউনলোড হয়েছে।', 'Admit Cards saved as PDF.'),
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

              {(cardType === 'admit_two_up' || cardType === 'admit_card') && (
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-[#0D3440]">
                    {t(lang, 'পরীক্ষার ফলাফল তারিখ (Result Date — লিখুন বা বেছে নিন)', 'Result Date (Type or Pick Date)')}
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={resultDate}
                      onChange={(e) => setResultDate(e.target.value)}
                      placeholder={t(lang, 'যেমন: 20/12/2026 বা পরে জানানো হবে', 'e.g. 20/12/2026 or TBA')}
                      className="flex-1 px-3 py-1.5 text-xs border border-slate-300 rounded-lg font-mono bg-white"
                    />
                    <input
                      type="date"
                      value={/^\d{4}-\d{2}-\d{2}$/.test(resultDate) ? resultDate : ''}
                      onChange={(e) => setResultDate(e.target.value)}
                      aria-label="Pick Result Date"
                      className="w-9 h-[30px] px-1 text-xs border border-slate-300 rounded-lg bg-slate-50 cursor-pointer shrink-0"
                    />
                  </div>
                </div>
              )}

              {cardType === 'admit_card' && (
                <div className="space-y-3 pt-1 border-t border-slate-100">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        {t(lang, 'পরীক্ষা কেন্দ্র', 'Exam Centre')}
                      </label>
                      <input
                        type="text"
                        value={examCenter}
                        onChange={(e) => setExamCenter(e.target.value)}
                        className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        {t(lang, 'রিপোর্টিং সময়', 'Reporting Time')}
                      </label>
                      <input
                        type="text"
                        value={reportingTime}
                        onChange={(e) => setReportingTime(e.target.value)}
                        placeholder="07:15 AM"
                        className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg font-mono"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {t(lang, 'পরীক্ষার্থীদের জন্য নির্দেশাবলী', 'Exam Instructions')}
                    </label>
                    <textarea
                      rows={3}
                      value={instructions}
                      onChange={(e) => setInstructions(e.target.value)}
                      className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
                    />
                  </div>
                </div>
              )}

              <div className="space-y-2 pt-1 border-t border-slate-100">
                <datalist id={subjectDatalistId}>
                  {subjectSuggestions.map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800">
                    {t(lang, `সাবজেক্ট ও পরীক্ষার সময়সূচি (${rows.length}/20)`, `Subjects & Timetable (${rows.length}/20)`)}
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
                      onClick={handleAddBlankSubjectRow}
                      disabled={rows.length >= 20}
                      className="px-2 py-1 text-[11px] font-semibold bg-[#0D3440] text-white rounded hover:bg-[#092730] disabled:opacity-50 flex items-center gap-1"
                    >
                      <Plus className="w-3 h-3" />
                      <span>{t(lang, 'সাবজেক্ট যোগ', 'Add Subject')}</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5 max-h-[300px] overflow-y-auto pr-1">
                  {rows.map((row, idx) => (
                    <div key={idx} className="space-y-1 border border-slate-200 rounded-lg p-1.5 bg-slate-50/50">
                      <div className="flex items-center gap-1.5">
                        <span className="w-5 text-[10px] font-mono font-bold text-slate-500 text-center shrink-0">
                          {idx + 1}.
                        </span>
                        <input
                          type="text"
                          list={subjectDatalistId}
                          value={row.subject}
                          onChange={(e) => handleRowChange(idx, 'subject', e.target.value)}
                          placeholder={t(lang, 'সাবজেক্টের নাম লিখুন', 'Type subject name')}
                          className="flex-1 min-w-0 px-2 py-1 text-xs font-medium border border-slate-300 rounded bg-white"
                        />
                        <button
                          type="button"
                          onClick={() => setRows((prev) => prev.filter((_, i) => i !== idx))}
                          aria-label="Remove subject"
                          className="p-1 text-red-600 hover:bg-red-50 rounded shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="grid grid-cols-12 gap-1.5 pl-6">
                        <input
                          type="date"
                          value={row.date}
                          onChange={(e) => handleRowChange(idx, 'date', e.target.value)}
                          className="col-span-5 px-1.5 py-1 text-[10px] border border-slate-200 rounded bg-white font-mono"
                        />
                        <input
                          type="text"
                          value={row.day}
                          onChange={(e) => handleRowChange(idx, 'day', e.target.value)}
                          placeholder={t(lang, 'বার', 'Day')}
                          className="col-span-3 px-1.5 py-1 text-[10px] border border-slate-200 rounded bg-white"
                        />
                        <input
                          type="text"
                          value={row.time}
                          onChange={(e) => handleRowChange(idx, 'time', e.target.value)}
                          placeholder="07:30 - 10:00 AM"
                          className="col-span-4 px-1.5 py-1 text-[10px] border border-slate-200 rounded bg-white font-mono text-slate-700"
                        />
                      </div>
                    </div>
                  ))}
                  {rows.length === 0 && (
                    <p className="text-[11px] text-center text-slate-400 py-3">
                      {t(lang, 'কোনো সাবজেক্ট যোগ করা হয়নি। "+ সাবজেক্ট যোগ" বাটনে ক্লিক করুন।', 'No subjects added yet. Click "Add Subject" above.')}
                    </p>
                  )}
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
          ) : ticketItems.length > 0 ? (
            <div className="space-y-3">
              {canEdit && (cardType === 'admit_two_up' || cardType === 'admit_card') && (
                <div ref={subjectEditorRef} className="no-print bg-white border border-slate-200 rounded-xl p-3 space-y-3">
                  {/* Top Quick Bar: Result Date + Edit Subjects Toggle */}
                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[220px]">
                      <span className="text-xs font-bold text-[#0D3440] whitespace-nowrap">
                        {t(lang, 'পরীক্ষার ফলাফল Date:', 'Result Date:')}
                      </span>
                      <input
                        type="text"
                        value={resultDate}
                        onChange={(e) => setResultDate(e.target.value)}
                        placeholder={t(lang, 'তারিখ লিখুন (যেমন 20/12/2026)', 'Enter date (e.g. 20/12/2026)')}
                        className="flex-1 min-w-[130px] max-w-[190px] px-2.5 py-1 text-xs font-mono border border-slate-300 rounded-lg bg-slate-50"
                      />
                      <input
                        type="date"
                        value={/^\d{4}-\d{2}-\d{2}$/.test(resultDate) ? resultDate : ''}
                        onChange={(e) => setResultDate(e.target.value)}
                        aria-label="Pick Result Date"
                        className="w-9 h-[28px] px-1 text-xs border border-slate-300 rounded-lg bg-white cursor-pointer shrink-0"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setSubjectEditorOpen((v) => !v)}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-lg border flex items-center gap-1.5 shrink-0 transition-colors ${
                          subjectEditorOpen
                            ? 'bg-amber-50 border-amber-300 text-amber-900'
                            : 'bg-slate-50 border-slate-300 text-slate-800 hover:bg-slate-100'
                        }`}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>
                          {t(lang, `সাবজেক্ট এডিট / যোগ (${rows.length})`, `Edit / Add Subjects (${rows.length})`)}
                        </span>
                        {subjectEditorOpen ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={handleSaveSchedule}
                        disabled={saving}
                        className="px-3 py-1.5 text-xs font-semibold bg-[#0D3440] text-white rounded-lg hover:bg-[#092730] disabled:opacity-50 flex items-center gap-1.5 shrink-0"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>{saving ? t(lang, 'সেভ হচ্ছে...', 'Saving...') : t(lang, 'সব সেভ করুন', 'Save All')}</span>
                      </button>
                    </div>
                  </div>

                  {/* Quick Add Subject Row (always accessible in 1 step) */}
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                    <span className="text-[11px] font-semibold text-slate-700 whitespace-nowrap">
                      {t(lang, 'নতুন সাবজেক্ট যোগ করুন:', 'Quick Add Subject:')}
                    </span>
                    <input
                      type="text"
                      list={subjectDatalistId}
                      value={newSubjectName}
                      onChange={(e) => setNewSubjectName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleQuickAddSubject();
                        }
                      }}
                      placeholder={t(lang, 'সাবজেক্টের নাম লিখুন (বাংলা / English)', 'Type subject name (e.g. Arabic, Math)')}
                      className="flex-1 min-w-[160px] px-2.5 py-1 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                    <input
                      type="date"
                      value={newSubjectDate}
                      onChange={(e) => setNewSubjectDate(e.target.value)}
                      aria-label="New subject date"
                      className="w-[126px] px-2 py-1 text-xs font-mono border border-slate-300 rounded-lg bg-white shrink-0"
                    />
                    <input
                      type="text"
                      value={newSubjectTime}
                      onChange={(e) => setNewSubjectTime(e.target.value)}
                      placeholder="07:30 - 10:00 AM"
                      aria-label="New subject time"
                      className="w-[126px] px-2 py-1 text-xs font-mono border border-slate-300 rounded-lg bg-white shrink-0"
                    />
                    <button
                      type="button"
                      onClick={handleQuickAddSubject}
                      disabled={!newSubjectName.trim() || rows.length >= 20}
                      className="px-3 py-1.5 text-xs font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 disabled:opacity-45 flex items-center gap-1 shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{t(lang, 'যোগ করুন', 'Add Subject')}</span>
                    </button>
                  </div>

                  {/* Expanded Full-Width Subject Table Editor */}
                  {subjectEditorOpen && (
                    <div className="pt-2 border-t border-slate-200 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-[11px] text-slate-600">
                          {t(
                            lang,
                            'যে কোনো সাবজেক্টের নাম সরাসরি পরিবর্তন করুন অথবা নিচে থাকা কার্ডের টেবিলে ক্লিক করে এডিট করুন। শেষে "সব সেভ করুন" বাটনে ক্লিক করুন।',
                            'Edit any subject name below or click any subject cell directly on the Admit Card preview. Click "Save All" to keep changes.'
                          )}
                        </p>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setRows(buildDefaultRows())}
                            className="px-2.5 py-1 text-[11px] font-medium border border-slate-200 rounded-md hover:bg-slate-50 flex items-center gap-1"
                          >
                            <RefreshCw className="w-3 h-3" />
                            <span>{t(lang, 'ক্লাসের সাবজেক্ট লোড', 'Load Class Subjects')}</span>
                          </button>
                          <button
                            type="button"
                            onClick={handleAddBlankSubjectRow}
                            disabled={rows.length >= 20}
                            className="px-2.5 py-1 text-[11px] font-semibold border border-emerald-300 bg-emerald-50 text-emerald-800 rounded-md hover:bg-emerald-100 disabled:opacity-45 flex items-center gap-1"
                          >
                            <Plus className="w-3 h-3" />
                            <span>{t(lang, 'খালি সারি যোগ', 'Add Empty Row')}</span>
                          </button>
                        </div>
                      </div>

                      <div className="overflow-x-auto border border-slate-200 rounded-lg">
                        <table className="w-full text-xs border-collapse">
                          <thead>
                            <tr className="bg-slate-100 text-slate-700 text-left">
                              <th className="px-2 py-1.5 border-b border-slate-200 w-9 text-center">#</th>
                              <th className="px-2 py-1.5 border-b border-slate-200 min-w-[180px]">
                                {t(lang, 'সাবজেক্টের নাম (Subject Name)', 'Subject Name')}
                              </th>
                              <th className="px-2 py-1.5 border-b border-slate-200 w-[132px]">
                                {t(lang, 'তারিখ (Date)', 'Date')}
                              </th>
                              <th className="px-2 py-1.5 border-b border-slate-200 w-[108px]">
                                {t(lang, 'বার (Day)', 'Day')}
                              </th>
                              <th className="px-2 py-1.5 border-b border-slate-200 w-[136px]">
                                {t(lang, 'সময় (Time)', 'Time')}
                              </th>
                              <th className="px-2 py-1.5 border-b border-slate-200 w-10 text-center"></th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 bg-white">
                            {rows.map((row, idx) => (
                              <tr key={idx} className="hover:bg-slate-50/70">
                                <td className="px-2 py-1 text-center font-mono text-slate-500 font-semibold">
                                  {idx + 1}
                                </td>
                                <td className="px-1.5 py-1">
                                  <input
                                    ref={(el) => {
                                      subjectInputRefs.current[idx] = el;
                                    }}
                                    type="text"
                                    list={subjectDatalistId}
                                    value={row.subject}
                                    onChange={(e) => handleRowChange(idx, 'subject', e.target.value)}
                                    placeholder={t(lang, 'সাবজেক্টের নাম লিখুন', 'Subject name')}
                                    className="w-full px-2 py-1 text-xs font-medium border border-slate-300 rounded bg-white"
                                  />
                                </td>
                                <td className="px-1.5 py-1">
                                  <input
                                    type="date"
                                    value={row.date}
                                    onChange={(e) => handleRowChange(idx, 'date', e.target.value)}
                                    className="w-full px-1.5 py-1 text-[11px] font-mono border border-slate-200 rounded bg-white"
                                  />
                                </td>
                                <td className="px-1.5 py-1">
                                  <input
                                    type="text"
                                    value={row.day}
                                    onChange={(e) => handleRowChange(idx, 'day', e.target.value)}
                                    placeholder={t(lang, 'বার', 'Day')}
                                    className="w-full px-1.5 py-1 text-[11px] border border-slate-200 rounded bg-white"
                                  />
                                </td>
                                <td className="px-1.5 py-1">
                                  <input
                                    type="text"
                                    value={row.time}
                                    onChange={(e) => handleRowChange(idx, 'time', e.target.value)}
                                    placeholder="07:30 - 10:00 AM"
                                    className="w-full px-1.5 py-1 text-[11px] font-mono border border-slate-200 rounded bg-white"
                                  />
                                </td>
                                <td className="px-1.5 py-1 text-center">
                                  <button
                                    type="button"
                                    onClick={() => setRows((prev) => prev.filter((_, i) => i !== idx))}
                                    aria-label="Delete subject row"
                                    className="p-1 text-red-600 hover:bg-red-50 rounded inline-flex"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </td>
                              </tr>
                            ))}
                            {rows.length === 0 && (
                              <tr>
                                <td colSpan={6} className="px-3 py-4 text-center text-slate-400">
                                  {t(lang, 'কোনো সাবজেক্ট নেই। উপরের বক্স থেকে সাবজেক্ট যোগ করুন।', 'No subjects yet. Add one using the Quick Add bar above.')}
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div ref={sheetContainerRef} className="space-y-6">
              {cardType === 'admit_two_up'
                ? twoUpPages.map((pair, pageIdx) => (
                    <div
                      key={pageIdx}
                      className="a4-sheet-landscape border border-amber-200 mx-auto bg-white p-[5mm] print-container"
                    >
                      <div className="relative w-full h-full grid grid-cols-2 items-stretch">
                        <div className="pr-[3.5mm] border-r border-dashed border-slate-400 h-full">
                          <AdmitCardTwoUpItem
                            student={pair[0].student}
                            settings={settings}
                            examTitle={examTitle}
                            sectionName={sectionName}
                            roomNo={roomNo}
                            resultDate={resultDate}
                            rows={rows}
                            qrDataUrl={qrMap[pair[0].student.id]}
                            onEditSubjectRow={canEdit ? handleEditSubjectFromCard : undefined}
                          />
                        </div>

                        <div className="pl-[3.5mm] h-full">
                          {pair[1] && (
                            <AdmitCardTwoUpItem
                              student={pair[1].student}
                              settings={settings}
                              examTitle={examTitle}
                              sectionName={sectionName}
                              roomNo={roomNo}
                              resultDate={resultDate}
                              rows={rows}
                              qrDataUrl={qrMap[pair[1].student.id]}
                              onEditSubjectRow={canEdit ? handleEditSubjectFromCard : undefined}
                            />
                          )}
                        </div>

                        <div
                          className="pointer-events-none absolute left-1/2 top-2 -translate-x-1/2 bg-white px-0.5 text-slate-400"
                          aria-hidden="true"
                        >
                          <Scissors className="w-3.5 h-3.5 rotate-90" />
                        </div>
                      </div>
                    </div>
                  ))
                : cardType === 'admit_card'
                ? ticketItems.map((item) => (
                    <AdmitCardSheet
                      key={item.key}
                      student={item.student}
                      settings={settings}
                      examTitle={examTitle}
                      sectionName={sectionName}
                      roomNo={roomNo}
                      resultDate={resultDate}
                      examCenter={examCenter}
                      reportingTime={reportingTime}
                      instructions={instructions}
                      rows={rows}
                      qrDataUrl={qrMap[item.student.id]}
                      onEditSubjectRow={canEdit ? handleEditSubjectFromCard : undefined}
                    />
                  ))
                : pages.map((page, pageIdx) => (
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
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-xs text-slate-500">
              {t(
                lang,
                'অ্যাডমিট কার্ড বা হল টিকিট দেখতে অন্তত ১ জন শিক্ষার্থী নির্বাচন করুন।',
                'Select at least 1 student to generate Admit Cards or Hall Tickets.'
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
