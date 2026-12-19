import { useEffect, useMemo, useState } from 'react';
import { FileSpreadsheet, GraduationCap, Save } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { CLASS_LABELS_BN, CLASS_LIST, getGradeInfo, getSubjectsForClass, t } from '../i18n';
import type { ExamTerm, Language, MarkRecord, Student, Subject } from '../types';

interface MarksEntryModuleProps {
  students: Student[];
  subjects: Subject[];
  lang: Language;
  onSaveAndViewMarksheet: (student: Student) => void;
}

export default function MarksEntryModule({
  students,
  subjects,
  lang,
  onSaveAndViewMarksheet,
}: MarksEntryModuleProps) {
  const [selectedClass, setSelectedClass] = useState<string>(students[0]?.class_name || 'Class 2');
  const [selectedStudentId, setSelectedStudentId] = useState<number>(students[0]?.id || 0);
  const [examTerm, setExamTerm] = useState<ExamTerm>('first_term');
  const [marksMap, setMarksMap] = useState<Record<number, { obtained: string; remarks: string }>>({});
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const classStudents = useMemo(
    () => students.filter((s) => s.class_name === selectedClass),
    [students, selectedClass]
  );

  const classSubjects = useMemo(
    () => getSubjectsForClass(subjects, selectedClass),
    [subjects, selectedClass]
  );

  useEffect(() => {
    if (classStudents.length > 0 && !classStudents.some((s) => s.id === selectedStudentId)) {
      setSelectedStudentId(classStudents[0].id);
    } else if (classStudents.length === 0) {
      setSelectedStudentId(0);
    }
  }, [classStudents, selectedStudentId]);

  const currentStudent = classStudents.find((s) => s.id === selectedStudentId) || null;

  useEffect(() => {
    if (!currentStudent) {
      setMarksMap({});
      return;
    }
    apiFetch<MarkRecord[]>(`/api/marks/student/${currentStudent.id}`)
      .then((records) => {
        const nextMap: Record<number, { obtained: string; remarks: string }> = {};
        for (const sub of classSubjects) {
          if (!sub.id) continue;
          const found = records.find((r) => r.subject_id === sub.id && r.exam_term === examTerm);
          nextMap[sub.id] = {
            obtained: found ? String(found.marks_obtained) : '',
            remarks: found?.remarks || '',
          };
        }
        setMarksMap(nextMap);
      })
      .catch(() => {});
  }, [currentStudent?.id, examTerm, classSubjects]);

  const getMaxMarksForSub = (sub: Subject): number => {
    if (examTerm === 'first_term') return sub.full_marks_t1 || 50;
    if (examTerm === 'second_term') return sub.full_marks_t2 || 50;
    return sub.full_marks_annual || 100;
  };

  const totals = useMemo(() => {
    let obtainedSum = 0;
    let maxSum = 0;
    for (const sub of classSubjects) {
      if (!sub.id) continue;
      const max = getMaxMarksForSub(sub);
      const val = Number(marksMap[sub.id]?.obtained || 0);
      obtainedSum += val;
      maxSum += max;
    }
    const pct = maxSum > 0 ? (obtainedSum / maxSum) * 100 : 0;
    return { obtainedSum, maxSum, pct, ...getGradeInfo(pct) };
  }, [classSubjects, marksMap, examTerm]);

  const saveMarks = async (): Promise<boolean> => {
    if (!currentStudent) return false;
    setSaving(true);
    setMessage(null);
    try {
      const entries = classSubjects
        .filter((s) => Boolean(s.id))
        .map((sub) => {
          const max = getMaxMarksForSub(sub);
          const raw = Number(marksMap[sub.id!]?.obtained || 0);
          return {
            subject_id: sub.id,
            marks_obtained: Math.max(0, Math.min(max, raw)),
            max_marks: max,
            remarks: marksMap[sub.id!]?.remarks || '',
          };
        });

      await apiFetch('/api/marks/batch', {
        method: 'POST',
        body: JSON.stringify({
          student_id: currentStudent.id,
          exam_term: examTerm,
          entries,
        }),
      });
      setMessage({
        type: 'success',
        text: t(
          lang,
          `${currentStudent.name} এর পরীক্ষার নম্বর সফলভাবে সেভ হয়েছে!`,
          `Marks saved successfully for ${currentStudent.name}!`
        ),
      });
      return true;
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof Error ? err.message : 'Failed to save marks' });
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAndView = async () => {
    const ok = await saveMarks();
    if (ok && currentStudent) {
      onSaveAndViewMarksheet(currentStudent);
    }
  };

  return (
    <div className="space-y-5">
      {/* Selector Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-slate-700" />
            <h2 className="text-base font-bold text-slate-950">
              {t(lang, 'সাবজেক্ট অনুযায়ী মার্কস এন্ট্রি', 'Subject-Wise Marks Entry')}
            </h2>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setExamTerm('first_term')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                examTerm === 'first_term' ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-600'
              }`}
            >
              {t(lang, 'ফার্স্ট টার্ম (৫০)', 'First Term (50)')}
            </button>
            <button
              type="button"
              onClick={() => setExamTerm('second_term')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                examTerm === 'second_term' ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-600'
              }`}
            >
              {t(lang, 'সেকেন্ড টার্ম (৫০)', 'Second Term (50)')}
            </button>
            <button
              type="button"
              onClick={() => setExamTerm('annual')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                examTerm === 'annual' ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-600'
              }`}
            >
              {t(lang, 'অ্যানুয়াল (১০০)', 'Annual (100)')}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              {t(lang, '১. ক্লাস নির্বাচন করুন', '1. Select Class')}
            </label>
            <select
              value={selectedClass}
              onChange={(e) => setSelectedClass(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg bg-white"
            >
              {CLASS_LIST.map((cls) => (
                <option key={cls} value={cls}>
                  {lang === 'bn' ? CLASS_LABELS_BN[cls] || cls : cls}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              {t(lang, '২. স্টুডেন্টের নাম নির্বাচন করুন', '2. Select Student')}
            </label>
            <select
              value={selectedStudentId}
              onChange={(e) => setSelectedStudentId(Number(e.target.value))}
              disabled={classStudents.length === 0}
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg bg-white disabled:bg-slate-50"
            >
              {classStudents.length > 0 ? (
                classStudents.map((s) => (
                  <option key={s.id} value={s.id}>
                    Roll {s.roll_no} · {s.name} ({s.student_code})
                  </option>
                ))
              ) : (
                <option value={0}>{t(lang, 'এই ক্লাসে কোনো শিক্ষার্থী নেই', 'No students in this class')}</option>
              )}
            </select>
          </div>
        </div>
      </div>

      {message && (
        <div
          className={`px-4 py-3 rounded-lg border text-xs font-medium ${
            message.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {message.text}
        </div>
      )}

      {currentStudent ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-4">
            <div className="text-xs text-slate-700">
              <span className="font-bold text-slate-950">{currentStudent.name}</span>
              <span className="mx-2 text-slate-300">|</span>
              <span>{currentStudent.class_name}</span>
              <span className="mx-2 text-slate-300">|</span>
              <span className="font-mono">Roll: {currentStudent.roll_no}</span>
            </div>

            <div className="flex items-center gap-4 text-xs font-mono tabular-nums">
              <span>
                Total: <strong>{totals.obtainedSum}</strong> / {totals.maxSum}
              </span>
              <span>
                {totals.pct.toFixed(1)}% · Grade <strong>{totals.grade}</strong>
              </span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-600">
                  <th className="py-3 px-4 font-semibold w-24">{t(lang, 'কোড', 'Code')}</th>
                  <th className="py-3 px-4 font-semibold">{t(lang, 'সাবজেক্ট', 'Subject')}</th>
                  <th className="py-3 px-4 font-semibold w-28 text-center">{t(lang, 'পূর্ণমান', 'Max Marks')}</th>
                  <th className="py-3 px-4 font-semibold w-36">{t(lang, 'প্রাপ্ত নম্বর', 'Marks Obtained')}</th>
                  <th className="py-3 px-4 font-semibold w-24 text-center">{t(lang, 'গ্রেড', 'Grade')}</th>
                  <th className="py-3 px-4 font-semibold">{t(lang, 'মন্তব্য', 'Remarks')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {classSubjects.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 px-4 text-center text-slate-500">
                      {t(
                        lang,
                        `${selectedClass}-এর জন্য কোনো সাবজেক্ট সেট করা নেই। সাবজেক্ট ম্যানেজার থেকে যোগ করুন।`,
                        `No subjects assigned to ${selectedClass}. Configure them in Subject Manager.`
                      )}
                    </td>
                  </tr>
                ) : (
                  classSubjects.map((sub) => {
                  if (!sub.id) return null;
                  const max = getMaxMarksForSub(sub);
                  const valStr = marksMap[sub.id]?.obtained ?? '';
                  const numVal = Number(valStr || 0);
                  const pct = max > 0 ? (numVal / max) * 100 : 0;
                  const gInfo = valStr !== '' ? getGradeInfo(pct) : null;
                  const g = gInfo ? gInfo.grade : '—';

                  return (
                    <tr key={sub.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 font-mono text-slate-500">{sub.code}</td>
                      <td className="py-2.5 px-4 font-medium text-slate-950">
                        {lang === 'bn' && sub.name_bn ? `${sub.name_bn} (${sub.name})` : sub.name}
                      </td>
                      <td className="py-2.5 px-4 text-center font-mono tabular-nums text-slate-700">{max}</td>
                      <td className="py-2.5 px-4">
                        <input
                          type="number"
                          min={0}
                          max={max}
                          step="0.5"
                          value={valStr}
                          onChange={(e) => {
                            const v = e.target.value;
                            setMarksMap((prev) => ({
                              ...prev,
                              [sub.id!]: {
                                obtained: v,
                                remarks: prev[sub.id!]?.remarks || '',
                              },
                            }));
                          }}
                          placeholder={`0 - ${max}`}
                          className="w-full px-3 py-1.5 border border-slate-200 rounded-md font-mono tabular-nums text-sm focus:outline-none focus:border-slate-900"
                        />
                      </td>
                      <td className={`py-2.5 px-4 text-center font-semibold ${gInfo && !gInfo.passed ? 'text-red-700' : 'text-slate-900'}`}>{g}</td>
                      <td className="py-2.5 px-4">
                        <input
                          type="text"
                          value={marksMap[sub.id]?.remarks || ''}
                          onChange={(e) =>
                            setMarksMap((prev) => ({
                              ...prev,
                              [sub.id!]: {
                                obtained: prev[sub.id!]?.obtained || '',
                                remarks: e.target.value,
                              },
                            }))
                          }
                          placeholder={t(lang, 'ঐচ্ছিক মন্তব্য', 'Optional remark')}
                          className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md text-xs"
                        />
                      </td>
                    </tr>
                  );
                })
                )}
              </tbody>
            </table>
          </div>

          <div className="px-5 py-4 border-t border-slate-100 bg-slate-50/50 flex flex-wrap items-center justify-between gap-3">
            <p className="text-[11px] text-slate-500 font-mono">
              WBBSE: AA (90–100%) · A+ (80–89%) · A (60–79%) · B+ (45–59%) · B (35–44%) · C (25–34%) · D (&lt;25%)
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={saveMarks}
                disabled={saving}
                className="px-4 py-2 text-xs font-semibold border border-slate-300 bg-white text-slate-900 rounded-lg hover:bg-slate-50 disabled:opacity-50 flex items-center gap-1.5"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{saving ? t(lang, 'সেভ হচ্ছে...', 'Saving...') : t(lang, 'সেভ করুন', 'Save Marks')}</span>
              </button>
              <button
                type="button"
                onClick={handleSaveAndView}
                disabled={saving}
                className="px-4 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-50 flex items-center gap-1.5"
              >
                <GraduationCap className="w-3.5 h-3.5" />
                <span>{t(lang, 'সেভ এবং ভিউ মার্কশিট', 'Save & View Marksheet')}</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-xs text-slate-500">
          {t(lang, 'মার্কস এন্ট্রি করতে উপরের ড্রপডাউন থেকে একটি ক্লাস ও স্টুডেন্ট নির্বাচন করুন।', 'Select a class with enrolled students to enter marks.')}
        </div>
      )}
    </div>
  );
}
