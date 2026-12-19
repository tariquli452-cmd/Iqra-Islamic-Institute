import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { GraduationCap, Lock, Printer, User } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { handleSmartPrint } from '../lib/printPdf';
import { CLASS_LABELS_BN, CLASS_LIST, getGradeInfo, getSubjectsForClass, t } from '../i18n';
import type { Language, MarkRecord, SchoolSettings, Student, Subject, UserRole } from '../types';
import SchoolHeaderBlock from './SchoolHeaderBlock';

interface MarksheetModuleProps {
  settings: SchoolSettings;
  students: Student[];
  subjects: Subject[];
  role: UserRole;
  lang: Language;
  initialStudentId?: number | null;
}

type ReportMode = 'combined' | 'first_term' | 'second_term' | 'annual';

export default function MarksheetModule({
  settings,
  students,
  subjects,
  role,
  lang,
  initialStudentId = null,
}: MarksheetModuleProps) {
  const initialStu =
    students.find((s) => s.id === initialStudentId) || students[0] || null;

  const uid = useId().replace(/:/g, '');
  const patH = `ms-braid-h-${uid}`;
  const patV = `ms-braid-v-${uid}`;
  const sheetRef = useRef<HTMLDivElement>(null);
  const [selectedClass, setSelectedClass] = useState(initialStu?.class_name || 'Class 2');
  const [selectedStudentId, setSelectedStudentId] = useState<number>(initialStu?.id || 0);
  const [reportMode, setReportMode] = useState<ReportMode>('combined');
  const [marks, setMarks] = useState<MarkRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [feeDueLockMsg, setFeeDueLockMsg] = useState<string | null>(null);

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

  const student =
    students.find((s) => s.id === selectedStudentId) || classStudents[0] || null;

  const hasFeeDueLock =
    role === 'student' && ((student?.fee_due ?? 0) > 0 || Boolean(feeDueLockMsg));

  useEffect(() => {
    if (!student) {
      setMarks([]);
      setFeeDueLockMsg(null);
      return;
    }
    if (role === 'student' && (student.fee_due ?? 0) > 0) {
      setMarks([]);
      setFeeDueLockMsg(
        t(
          lang,
          'আপনার বেতন বকেয়া রয়েছে। বকেয়া পরিশোধ না করা পর্যন্ত রেজাল্ট দেখা যাবে না।',
          'Your fee payment is pending. Please clear your due fees to view your results.'
        )
      );
      return;
    }
    setLoading(true);
    setFeeDueLockMsg(null);
    apiFetch<MarkRecord[]>(`/api/marks/student/${student.id}`)
      .then((rows) => {
        setMarks(rows);
        setFeeDueLockMsg(null);
      })
      .catch((err) => {
        setMarks([]);
        if (role === 'student' && err instanceof Error && err.message) {
          setFeeDueLockMsg(err.message);
        }
      })
      .finally(() => setLoading(false));
  }, [student?.id, student?.fee_due, role, lang]);

  const classSubjects = useMemo(
    () => getSubjectsForClass(subjects, student?.class_name || selectedClass),
    [subjects, student?.class_name, selectedClass]
  );

  const subjectRows = useMemo(() => {
    return classSubjects.map((sub) => {
      const t1 = marks.find((m) => m.subject_id === sub.id && m.exam_term === 'first_term');
      const t2 = marks.find((m) => m.subject_id === sub.id && m.exam_term === 'second_term');
      const ann = marks.find((m) => m.subject_id === sub.id && m.exam_term === 'annual');

      const t1Max = t1?.max_marks || sub.full_marks_t1 || 50;
      const t2Max = t2?.max_marks || sub.full_marks_t2 || 50;
      const annMax = ann?.max_marks || sub.full_marks_annual || 100;

      const t1Obt = t1?.marks_obtained ?? 0;
      const t2Obt = t2?.marks_obtained ?? 0;
      const annObt = ann?.marks_obtained ?? 0;

      let rowObt = 0;
      let rowMax = 0;
      if (reportMode === 'combined') {
        rowObt = t1Obt + t2Obt + annObt;
        rowMax = t1Max + t2Max + annMax;
      } else if (reportMode === 'first_term') {
        rowObt = t1Obt;
        rowMax = t1Max;
      } else if (reportMode === 'second_term') {
        rowObt = t2Obt;
        rowMax = t2Max;
      } else {
        rowObt = annObt;
        rowMax = annMax;
      }

      const pct = rowMax > 0 ? (rowObt / rowMax) * 100 : 0;
      const gradeInfo = getGradeInfo(pct);

      return {
        sub,
        t1Obt,
        t1Max,
        t2Obt,
        t2Max,
        annObt,
        annMax,
        rowObt,
        rowMax,
        pct,
        grade: gradeInfo.grade,
        passed: gradeInfo.passed,
      };
    });
  }, [classSubjects, marks, reportMode]);

  const summary = useMemo(() => {
    const totalObt = subjectRows.reduce((sum, r) => sum + r.rowObt, 0);
    const totalMax = subjectRows.reduce((sum, r) => sum + r.rowMax, 0);
    const pct = totalMax > 0 ? (totalObt / totalMax) * 100 : 0;
    const gradeInfo = getGradeInfo(pct);
    return { totalObt, totalMax, pct, ...gradeInfo };
  }, [subjectRows]);

  return (
    <div className="space-y-5">
      {/* Control Toolbar */}
      <div className="no-print bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 mr-2">
            <GraduationCap className="w-5 h-5 text-slate-700" />
            <h2 className="text-base font-bold text-slate-950">
              {t(lang, 'অটো মার্কশিট (A4)', 'Auto-Generated Marksheet (A4)')}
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
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setReportMode('combined')}
              className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                reportMode === 'combined' ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-600'
              }`}
            >
              {t(lang, 'পূর্ণাঙ্গ (২০০)', 'Combined (200)')}
            </button>
            <button
              type="button"
              onClick={() => setReportMode('first_term')}
              className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                reportMode === 'first_term' ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-600'
              }`}
            >
              {t(lang, '১ম টার্ম (৫০)', '1st Term (50)')}
            </button>
            <button
              type="button"
              onClick={() => setReportMode('second_term')}
              className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                reportMode === 'second_term' ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-600'
              }`}
            >
              {t(lang, '২য় টার্ম (৫০)', '2nd Term (50)')}
            </button>
            <button
              type="button"
              onClick={() => setReportMode('annual')}
              className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                reportMode === 'annual' ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-600'
              }`}
            >
              {t(lang, 'অ্যানুয়াল (১০০)', 'Annual (100)')}
            </button>
          </div>

          <button
            type="button"
            disabled={printing || !student || hasFeeDueLock}
            onClick={async () => {
              setPrinting(true);
              try {
                await handleSmartPrint(
                  sheetRef.current,
                  `marksheet_${student?.student_code || 'student'}_${reportMode}.pdf`
                );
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

      {/* Printable A4 Marksheet */}
      {hasFeeDueLock ? (
        <div className="bg-red-50 border border-red-200 rounded-xl p-10 text-center space-y-3 max-w-2xl mx-auto">
          <div className="w-12 h-12 rounded-full bg-red-100 text-red-700 flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-red-900">
            {t(lang, 'বেতন বকেয়া থাকার কারণে রেজাল্ট বন্ধ রয়েছে', 'Result Locked Due to Pending Fee Due')}
          </h3>
          <p className="text-xs text-red-800 max-w-md mx-auto leading-relaxed">
            {feeDueLockMsg ||
              t(
                lang,
                'আপনার বেতন বকেয়া রয়েছে। বকেয়া পরিশোধ না করা পর্যন্ত রেজাল্ট দেখা যাবে না।',
                'You have pending fee dues. Please clear your fee payment with the school office to unlock your marksheet.'
              )}
          </p>
          {(student?.fee_due ?? 0) > 0 && (
            <div className="inline-block px-4 py-2 bg-white border border-red-200 rounded-lg font-mono text-sm font-bold text-red-800">
              {t(lang, 'বকেয়া পরিমাণ:', 'Pending Due:')} ₹{(student?.fee_due || 0).toLocaleString('en-IN')}
              {student?.fee_due_note ? ` (${student.fee_due_note})` : ''}
            </div>
          )}
        </div>
      ) : student ? (
        <div className="overflow-x-auto">
          <div
            ref={sheetRef}
            className="a4-sheet border border-amber-200 mx-auto bg-white p-[7mm] print-container"
          >
            {/* Braided Warm Gold Ribbon Border (matching Admit Card design) */}
            <div className="relative bg-[#e9c896] p-[10px] box-border">
              <svg
                className="pointer-events-none absolute top-0 left-0 right-0 w-full h-[10px]"
                aria-hidden="true"
              >
                <defs>
                  <pattern id={patH} width="34" height="10" patternUnits="userSpaceOnUse">
                    <rect width="34" height="10" fill="#e9c896" />
                    <path
                      d="M0 10 C8.5 0, 25.5 0, 34 10"
                      fill="none"
                      stroke="#c87e34"
                      strokeWidth="2"
                      opacity="0.85"
                    />
                    <path
                      d="M0 0 C8.5 10, 25.5 10, 34 0"
                      fill="none"
                      stroke="#f8e8cc"
                      strokeWidth="1.5"
                      opacity="0.9"
                    />
                  </pattern>
                </defs>
                <rect width="100%" height="10" fill={`url(#${patH})`} />
              </svg>
              <svg
                className="pointer-events-none absolute bottom-0 left-0 right-0 w-full h-[10px]"
                aria-hidden="true"
              >
                <rect width="100%" height="10" fill={`url(#${patH})`} />
              </svg>
              <svg
                className="pointer-events-none absolute top-0 bottom-0 left-0 w-[10px] h-full"
                aria-hidden="true"
              >
                <defs>
                  <pattern id={patV} width="10" height="34" patternUnits="userSpaceOnUse">
                    <rect width="10" height="34" fill="#e9c896" />
                    <path
                      d="M10 0 C0 8.5, 0 25.5, 10 34"
                      fill="none"
                      stroke="#c87e34"
                      strokeWidth="2"
                      opacity="0.85"
                    />
                    <path
                      d="M0 0 C10 8.5, 10 25.5, 0 34"
                      fill="none"
                      stroke="#f8e8cc"
                      strokeWidth="1.5"
                      opacity="0.9"
                    />
                  </pattern>
                </defs>
                <rect width="10" height="100%" fill={`url(#${patV})`} />
              </svg>
              <svg
                className="pointer-events-none absolute top-0 bottom-0 right-0 w-[10px] h-full"
                aria-hidden="true"
              >
                <rect width="10" height="100%" fill={`url(#${patV})`} />
              </svg>

              {/* Inner Parchment Content Area */}
              <div className="relative z-10 bg-[#fbfaf6] border border-[#c98842] p-5 sm:p-6 min-h-[268mm] flex flex-col justify-between">
                <div>
                <SchoolHeaderBlock
                  settings={settings}
                  documentTitle={
                    reportMode === 'combined'
                      ? 'ACADEMIC PROGRESS REPORT / MARKSHEET'
                      : reportMode === 'first_term'
                      ? 'FIRST TERM EXAMINATION MARKSHEET (50 MARKS)'
                      : reportMode === 'second_term'
                      ? 'SECOND TERM EXAMINATION MARKSHEET (50 MARKS)'
                      : 'ANNUAL EXAMINATION MARKSHEET (100 MARKS)'
                  }
                />

                {/* Student Particulars */}
                <div className="flex items-start justify-between gap-4 border border-slate-300 rounded p-4 mb-5 bg-slate-50/50 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-1.5 flex-1">
                    <p>
                      <span className="font-semibold text-slate-600">Student Name:</span>{' '}
                      <span className="font-bold text-slate-950">{student.name}</span>
                    </p>
                    <p>
                      <span className="font-semibold text-slate-600">Student ID:</span>{' '}
                      <span className="font-mono font-semibold text-slate-900">{student.student_code}</span>
                    </p>
                    <p>
                      <span className="font-semibold text-slate-600">Class:</span>{' '}
                      <span className="font-semibold text-slate-950">{student.class_name}</span>
                    </p>
                    <p>
                      <span className="font-semibold text-slate-600">Roll Number:</span>{' '}
                      <span className="font-mono font-bold text-slate-950 tabular-nums">{student.roll_no}</span>
                    </p>
                    <p>
                      <span className="font-semibold text-slate-600">Father&apos;s Name:</span>{' '}
                      <span>{student.father_name}</span>
                    </p>
                    <p>
                      <span className="font-semibold text-slate-600">Date of Birth:</span>{' '}
                      <span className="font-mono tabular-nums">{student.dob}</span>
                    </p>
                  </div>

                  <div className="w-20 h-24 border border-slate-300 rounded bg-white flex items-center justify-center overflow-hidden shrink-0">
                    {student.photo_url ? (
                      <img
                        src={student.photo_url}
                        alt={student.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <User className="w-7 h-7 text-slate-400" />
                    )}
                  </div>
                </div>

                {/* Marks Table */}
                {loading ? (
                  <div className="py-12 text-center text-xs text-slate-400">Loading marks...</div>
                ) : (
                  <table className="w-full border-collapse border border-slate-400 text-xs">
                    <thead>
                      <tr className="bg-slate-900 text-white">
                        <th className="border border-slate-400 py-2.5 px-3 text-left w-12">Sl.</th>
                        <th className="border border-slate-400 py-2.5 px-3 text-left">Subject / বিষয়</th>
                        {reportMode === 'combined' ? (
                          <>
                            <th className="border border-slate-400 py-2.5 px-2.5 text-center">1st Term (50)</th>
                            <th className="border border-slate-400 py-2.5 px-2.5 text-center">2nd Term (50)</th>
                            <th className="border border-slate-400 py-2.5 px-2.5 text-center">Annual (100)</th>
                            <th className="border border-slate-400 py-2.5 px-2.5 text-center">Total (200)</th>
                          </>
                        ) : (
                          <>
                            <th className="border border-slate-400 py-2.5 px-3 text-center">Full Marks</th>
                            <th className="border border-slate-400 py-2.5 px-3 text-center">Marks Obtained</th>
                          </>
                        )}
                        <th className="border border-slate-400 py-2.5 px-2.5 text-center">%</th>
                        <th className="border border-slate-400 py-2.5 px-2.5 text-center">Grade</th>
                      </tr>
                    </thead>
                    <tbody className="tabular-nums">
                      {subjectRows.map((row, idx) => (
                        <tr key={row.sub.code} className={idx % 2 === 1 ? 'bg-slate-50/70' : 'bg-white'}>
                          <td className="border border-slate-300 py-2 px-3 font-mono text-slate-600">{idx + 1}</td>
                          <td className="border border-slate-300 py-2 px-3 font-medium text-slate-950">
                            {row.sub.name} {row.sub.name_bn ? `(${row.sub.name_bn})` : ''}
                          </td>
                          {reportMode === 'combined' ? (
                            <>
                              <td className="border border-slate-300 py-2 px-2.5 text-center font-mono">
                                {row.t1Obt} <span className="text-slate-400 text-[10px]">/{row.t1Max}</span>
                              </td>
                              <td className="border border-slate-300 py-2 px-2.5 text-center font-mono">
                                {row.t2Obt} <span className="text-slate-400 text-[10px]">/{row.t2Max}</span>
                              </td>
                              <td className="border border-slate-300 py-2 px-2.5 text-center font-mono">
                                {row.annObt} <span className="text-slate-400 text-[10px]">/{row.annMax}</span>
                              </td>
                              <td className="border border-slate-300 py-2 px-2.5 text-center font-mono font-bold text-slate-950">
                                {row.rowObt}
                              </td>
                            </>
                          ) : (
                            <>
                              <td className="border border-slate-300 py-2 px-3 text-center font-mono">
                                {row.rowMax}
                              </td>
                              <td className="border border-slate-300 py-2 px-3 text-center font-mono font-bold text-slate-950">
                                {row.rowObt}
                              </td>
                            </>
                          )}
                          <td className="border border-slate-300 py-2 px-2.5 text-center font-mono">
                            {row.pct.toFixed(1)}%
                          </td>
                          <td className={`border border-slate-300 py-2 px-2.5 text-center font-bold ${row.passed ? 'text-slate-950' : 'text-red-700'}`}>
                            {row.grade}
                          </td>
                        </tr>
                      ))}

                      <tr className="bg-slate-100 font-bold text-slate-950">
                        <td colSpan={reportMode === 'combined' ? 5 : 3} className="border border-slate-400 py-2.5 px-3 text-right">
                          Grand Total / সর্বমোট নম্বর
                        </td>
                        <td className="border border-slate-400 py-2.5 px-2.5 text-center font-mono">
                          {summary.totalObt} / {summary.totalMax}
                        </td>
                        <td className="border border-slate-400 py-2.5 px-2.5 text-center font-mono">
                          {summary.pct.toFixed(1)}%
                        </td>
                        <td className={`border border-slate-400 py-2.5 px-2.5 text-center ${summary.passed ? 'text-slate-950' : 'text-red-700'}`}>
                          {summary.grade}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                )}

                {/* Result Summary Box */}
                <div className="mt-5 grid grid-cols-3 gap-4 border border-slate-300 rounded p-4 text-xs bg-slate-50/50">
                  <div>
                    <p className="text-slate-500">Overall Percentage</p>
                    <p className="text-base font-bold font-mono text-slate-950 tabular-nums mt-0.5">
                      {summary.pct.toFixed(2)}%
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Grade & Assessment</p>
                    <p className="text-base font-bold text-slate-950 mt-0.5">
                      {summary.grade} · {summary.remark}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-slate-500">Final Status</p>
                    <p className={`text-base font-bold mt-0.5 ${summary.passed ? 'text-emerald-700' : 'text-red-700'}`}>
                      {summary.passed ? 'PROMOTED / PASSED' : 'DISQUALIFIED'}
                    </p>
                  </div>
                </div>
              </div>

              {/* Footer Signatures */}
              <div className="mt-8 pt-4">
                <p className="text-[10px] text-slate-500 mb-4">
                  WBBSE Grading Scale: AA (90–100% | 45–50) · A+ (80–89% | 40–44.5) · A (60–79% | 30–39.5) · B+ (45–59% | 22.5–29.5) · B (35–44% | 17.5–22) · C (25–34% | 12.5–17) · D (&lt;25% | &lt;12.5 Fail)
                </p>
                <div className="grid grid-cols-3 gap-8 text-center text-xs text-slate-700">
                  <div>
                    <div className="h-12 flex items-end justify-center pb-1" />
                    <div className="border-t border-slate-400 pt-1.5 font-medium">Class Teacher</div>
                  </div>
                  <div>
                    <div className="h-12 flex items-end justify-center pb-1" />
                    <div className="border-t border-slate-400 pt-1.5 font-medium">Controller of Exams</div>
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
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-xs text-slate-500">
          {t(lang, 'কোনো শিক্ষার্থী নির্বাচন করা হয়নি।', 'No student selected.')}
        </div>
      )}
    </div>
  );
}
