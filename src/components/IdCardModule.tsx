import { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { IdCard, Printer, School, User } from 'lucide-react';
import { handleSmartPrint } from '../lib/printPdf';
import { CLASS_LABELS_BN, CLASS_LIST, t } from '../i18n';
import type { Language, SchoolSettings, Student, UserRole } from '../types';

interface IdCardModuleProps {
  settings: SchoolSettings;
  students: Student[];
  role: UserRole;
  lang: Language;
  initialStudentId?: number | null;
}

function StudentIdCardUnit({
  student,
  settings,
  qrDataUrl,
}: {
  student: Student;
  settings: SchoolSettings;
  qrDataUrl: string;
}) {
  return (
    <div className="id-card-print-item w-[300px] h-[472px] bg-white rounded-xl overflow-hidden shadow-md border border-slate-300 relative flex flex-col justify-between select-none">
      {/* Top Curved Maroon Header with Gold Ribbon */}
      <div className="relative bg-[#7d0a0a] text-white pt-3 px-3.5 pb-10">
        <div className="flex items-center gap-2.5">
          {/* Circular School Logo */}
          <div className="w-12 h-12 rounded-full bg-white p-0.5 border-2 border-amber-400 shrink-0 flex items-center justify-center overflow-hidden shadow-sm">
            {settings.logo_url ? (
              <img
                src={settings.logo_url}
                alt={settings.school_name}
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain rounded-full"
              />
            ) : (
              <School className="w-6 h-6 text-[#7d0a0a]" />
            )}
          </div>

          {/* Vertical Divider & School Name */}
          <div className="border-l-2 border-white/90 pl-2.5 min-w-0 flex-1">
            <h3 className="text-[13px] font-extrabold uppercase tracking-wide leading-tight text-white line-clamp-2">
              {settings.school_name}
            </h3>
            <p className="text-[9px] italic text-amber-100 mt-0.5 truncate">
              {settings.registration_no?.trim()
                ? `Reg: ${settings.registration_no.trim()} · Session ${settings.academic_session}`
                : `[Academic Session · ${settings.academic_session}]`}
            </p>
          </div>
        </div>

        {/* IDENTITY CARD Badge */}
        <div className="mt-2 flex justify-center relative z-10">
          <div className="bg-[#facc15] text-slate-950 font-bold text-[10.5px] tracking-[0.12em] px-4 py-0.5 rounded border border-amber-600/40 shadow-sm">
            IDENTITY CARD
          </div>
        </div>

        {/* Bottom Wave of Maroon Header + Gold Curve */}
        <svg
          viewBox="0 0 300 44"
          preserveAspectRatio="none"
          className="absolute bottom-0 left-0 w-full h-10 pointer-events-none"
          aria-hidden="true"
        >
          <path d="M0,12 Q150,44 300,4 L300,44 L0,44 Z" fill="#d99b1e" />
          <path d="M0,18 Q150,48 300,10 L300,44 L0,44 Z" fill="#ffffff" />
        </svg>
      </div>

      {/* Center Portrait Photo Overlapping Header Curve */}
      <div className="relative z-10 -mt-9 flex justify-center">
        <div className="w-[84px] h-[98px] bg-white p-0.5 border-2 border-[#7d0a0a] shadow-sm overflow-hidden flex items-center justify-center">
          {student.photo_url ? (
            <img
              src={student.photo_url}
              alt={student.name}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          ) : (
            <User className="w-9 h-9 text-slate-400" />
          )}
        </div>
      </div>

      {/* White Body with Centered Faint School Logo Watermark */}
      <div className="relative px-3.5 pt-2 pb-1 flex-1 flex flex-col justify-center">
        {settings.logo_url && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex items-center justify-center"
          >
            <img
              src={settings.logo_url}
              alt=""
              referrerPolicy="no-referrer"
              className="w-28 h-28 object-contain opacity-[0.1]"
            />
          </div>
        )}

        <div className="relative z-10 space-y-0.5 text-[10.5px] leading-[1.3]">
          <div className="grid grid-cols-[84px_10px_1fr] items-baseline">
            <span className="text-right font-extrabold text-[#9b0d0d]">STUDENT&apos;S ID</span>
            <span className="text-center font-bold text-[#9b0d0d]">:</span>
            <span className="font-mono font-extrabold text-[#9b0d0d] tabular-nums">
              {student.student_code}
            </span>
          </div>
          <div className="grid grid-cols-[84px_10px_1fr] items-baseline">
            <span className="text-right font-extrabold text-[#9b0d0d]">NAME</span>
            <span className="text-center font-bold text-[#9b0d0d]">:</span>
            <span className="font-extrabold text-[#1e1b4b] uppercase truncate">{student.name}</span>
          </div>
          <div className="grid grid-cols-[84px_10px_1fr] items-baseline">
            <span className="text-right font-extrabold text-[#9b0d0d]">FATHER</span>
            <span className="text-center font-bold text-[#9b0d0d]">:</span>
            <span className="font-bold text-[#1e1b4b] uppercase truncate">{student.father_name}</span>
          </div>
          <div className="grid grid-cols-[84px_10px_1fr] items-baseline">
            <span className="text-right font-extrabold text-[#9b0d0d]">CLASS</span>
            <span className="text-center font-bold text-[#9b0d0d]">:</span>
            <span className="font-bold text-[#1e1b4b] uppercase tabular-nums">
              {student.class_name}, ROLL- {student.roll_no}
            </span>
          </div>
          <div className="grid grid-cols-[84px_10px_1fr] items-baseline">
            <span className="text-right font-extrabold text-[#9b0d0d]">D.O.B</span>
            <span className="text-center font-bold text-[#9b0d0d]">:</span>
            <span className="font-mono font-bold text-[#1e1b4b] tabular-nums">{student.dob}</span>
          </div>
          <div className="grid grid-cols-[84px_10px_1fr] items-baseline">
            <span className="text-right font-extrabold text-[#9b0d0d]">ADDRESS</span>
            <span className="text-center font-bold text-[#9b0d0d]">:</span>
            <span className="font-bold text-[#1e1b4b] uppercase leading-tight line-clamp-2">
              {student.address}
            </span>
          </div>
          <div className="grid grid-cols-[84px_10px_1fr] items-baseline">
            <span className="text-right font-extrabold text-[#9b0d0d]">CONTACT</span>
            <span className="text-center font-bold text-[#9b0d0d]">:</span>
            <span className="font-mono font-bold text-[#1e1b4b] tabular-nums">{student.phone}</span>
          </div>
          <div className="grid grid-cols-[84px_10px_1fr] items-baseline">
            <span className="text-right font-extrabold text-[#9b0d0d]">B. GROUP</span>
            <span className="text-center font-bold text-[#9b0d0d]">:</span>
            <span className="font-extrabold text-[#1e1b4b]">
              &lsquo;{student.blood_group || 'N/A'}&rsquo;
            </span>
          </div>
        </div>
      </div>

      {/* Bottom Curved Gold & Maroon Footer with Signature, School Address & QR Code */}
      <div className="relative pt-2">
        {/* Director / Headmaster Signature above curve */}
        <div className="relative z-10 px-4 pb-1 flex items-end justify-between">
          <div className="text-center w-28">
            <div className="h-6 flex items-end justify-center pb-0.5">
              {settings.headmaster_signature_url ? (
                <img
                  src={settings.headmaster_signature_url}
                  alt="Headmaster Signature"
                  className="max-h-6 max-w-[96px] object-contain mix-blend-multiply"
                />
              ) : (
                <span className="text-[10px] italic font-semibold text-slate-700 font-serif">
                  {settings.principal_name ? settings.principal_name.split(' ').slice(0, 2).join(' ') : 'Headmaster'}
                </span>
              )}
            </div>
            <div className="border-t border-slate-700 pt-0.5 text-[9px] font-semibold text-slate-800 whitespace-nowrap">
              Director / Headmaster
            </div>
          </div>
          <div className="w-16" aria-hidden="true" />
        </div>

        {/* Curved Gold + Maroon Footer Background */}
        <div className="relative bg-[#7d0a0a] text-white px-3.5 pt-3 pb-2.5">
          <svg
            viewBox="0 0 300 32"
            preserveAspectRatio="none"
            className="absolute -top-6 left-0 w-full h-7 pointer-events-none"
            aria-hidden="true"
          >
            <path d="M0,8 Q145,32 300,0 L300,32 L0,32 Z" fill="#d99b1e" />
            <path d="M0,14 Q145,36 300,6 L300,32 L0,32 Z" fill="#7d0a0a" />
          </svg>

          <div className="relative z-10 flex items-end justify-between gap-2.5">
            <div className="min-w-0 flex-1 space-y-0.5 text-[9px] leading-tight text-white">
              <p className="font-bold tracking-wide truncate">
                SCHOOL ADDRESS:- <span className="font-mono font-semibold tabular-nums">CONT:- {settings.phone}</span>
              </p>
              <p className="font-semibold uppercase text-amber-100 leading-tight line-clamp-2">
                {settings.address}
              </p>
            </div>

            {/* Scannable QR Code in Crisp White Box */}
            <div className="shrink-0 bg-white p-1 rounded shadow-sm -mt-6">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`QR ${student.student_code}`}
                  className="w-[54px] h-[54px] block"
                />
              ) : (
                <div className="w-[54px] h-[54px] bg-slate-100" />
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function IdCardModule({
  settings,
  students,
  role,
  lang,
  initialStudentId = null,
}: IdCardModuleProps) {
  const cardsRef = useRef<HTMLDivElement>(null);
  const initialStu = students.find((s) => s.id === initialStudentId) || students[0] || null;
  const [selectedClass, setSelectedClass] = useState(initialStu?.class_name || 'Class 2');
  const [selectedStudentId, setSelectedStudentId] = useState<number>(initialStu?.id || 0);
  const [printMode, setPrintMode] = useState<'single' | 'class_batch'>('single');
  const [qrMap, setQrMap] = useState<Record<number, string>>({});
  const [printing, setPrinting] = useState(false);

  useEffect(() => {
    if (initialStudentId) {
      const target = students.find((s) => s.id === initialStudentId);
      if (target) {
        setSelectedClass(target.class_name);
        setSelectedStudentId(target.id);
      }
    }
  }, [initialStudentId, students]);

  const classStudents = useMemo(() => {
    if (role === 'student') return students;
    return students.filter((s) => s.class_name === selectedClass);
  }, [students, selectedClass, role]);

  useEffect(() => {
    if (classStudents.length > 0 && !classStudents.some((s) => s.id === selectedStudentId)) {
      setSelectedStudentId(classStudents[0].id);
    }
  }, [classStudents, selectedStudentId]);

  const targetStudents = useMemo(() => {
    if (role === 'student' || printMode === 'single') {
      const one = students.find((s) => s.id === selectedStudentId) || classStudents[0];
      return one ? [one] : [];
    }
    return classStudents;
  }, [role, printMode, students, selectedStudentId, classStudents]);

  useEffect(() => {
    let active = true;
    async function generateAllQRs() {
      const next: Record<number, string> = {};
      for (const s of targetStudents) {
        const payload = [
          `School: ${settings.school_name}`,
          ...(settings.registration_no?.trim() ? [`Reg. No: ${settings.registration_no.trim()}`] : []),
          `ID: ${s.student_code}`,
          `Name: ${s.name}`,
          `Class: ${s.class_name} (Roll ${s.roll_no})`,
          `Father: ${s.father_name}`,
          `DOB: ${s.dob}`,
          `Blood Group: ${s.blood_group || 'N/A'}`,
          `Phone: ${s.phone}`,
          `Address: ${s.address}`,
        ].join('\n');
        try {
          next[s.id] = await QRCode.toDataURL(payload, {
            width: 180,
            margin: 1,
            color: { dark: '#0f172a', light: '#ffffff' },
          });
        } catch {
          next[s.id] = '';
        }
      }
      if (active) setQrMap(next);
    }
    if (targetStudents.length > 0) {
      generateAllQRs();
    }
    return () => {
      active = false;
    };
  }, [targetStudents, settings.school_name, settings.registration_no]);

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="no-print bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 mr-2">
            <IdCard className="w-5 h-5 text-slate-700" />
            <h2 className="text-base font-bold text-slate-950">
              {t(lang, 'অটো স্টুডেন্ট আই কার্ড (QR সহ)', 'Auto Student ID Card with QR')}
            </h2>
          </div>

          {role !== 'student' && (
            <>
              <select
                value={selectedClass}
                onChange={(e) => setSelectedClass(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                {CLASS_LIST.map((cls) => (
                  <option key={cls} value={cls}>
                    {lang === 'bn' ? CLASS_LABELS_BN[cls] || cls : cls}
                  </option>
                ))}
              </select>

              {printMode === 'single' && (
                <select
                  value={selectedStudentId}
                  onChange={(e) => setSelectedStudentId(Number(e.target.value))}
                  className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white min-w-[200px]"
                >
                  {classStudents.map((s) => (
                    <option key={s.id} value={s.id}>
                      Roll {s.roll_no} · {s.name}
                    </option>
                  ))}
                </select>
              )}
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {role !== 'student' && (
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setPrintMode('single')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  printMode === 'single' ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-600'
                }`}
              >
                {t(lang, 'একটি কার্ড', 'Single Card')}
              </button>
              <button
                type="button"
                onClick={() => setPrintMode('class_batch')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  printMode === 'class_batch' ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-600'
                }`}
              >
                {t(lang, 'সকল ক্লাস ব্যাচ', 'Batch Class Print')}
              </button>
            </div>
          )}

          <button
            type="button"
            disabled={printing || targetStudents.length === 0}
            onClick={async () => {
              setPrinting(true);
              try {
                await handleSmartPrint(
                  cardsRef.current,
                  `id_cards_${selectedClass.replace(/\s+/g, '_')}.pdf`
                );
              } finally {
                setPrinting(false);
              }
            }}
            className="px-4 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-50 flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>{printing ? t(lang, 'তৈরি হচ্ছে...', 'Preparing...') : t(lang, 'প্রিন্ট আই কার্ড', 'Print ID Card')}</span>
          </button>
        </div>
      </div>

      {/* ID Card Preview / Print Grid */}
      {targetStudents.length > 0 ? (
        <div ref={cardsRef} className="bg-slate-100/70 border border-slate-200 rounded-xl p-6 sm:p-10 print-container">
          <div className="flex flex-wrap justify-center gap-6">
            {targetStudents.map((stu) => (
              <StudentIdCardUnit
                key={stu.id}
                student={stu}
                settings={settings}
                qrDataUrl={qrMap[stu.id] || ''}
              />
            ))}
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-xs text-slate-500">
          {t(lang, 'এই ক্লাসে কোনো শিক্ষার্থী নেই।', 'No students available in this class.')}
        </div>
      )}
    </div>
  );
}
