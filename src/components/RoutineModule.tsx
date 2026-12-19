import { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, Printer, Save } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { handleSmartPrint } from '../lib/printPdf';
import { CLASS_LABELS_BN, CLASS_LIST, DAYS_OF_WEEK, getSubjectsForClass, t } from '../i18n';
import type { Language, RoutineItem, SchoolSettings, Subject, Teacher, UserRole } from '../types';
import SchoolHeaderBlock from './SchoolHeaderBlock';

interface RoutineModuleProps {
  settings: SchoolSettings;
  subjects: Subject[];
  teachers: Teacher[];
  role: UserRole;
  defaultClass?: string;
  lang: Language;
}

const DEFAULT_PERIODS = [
  { period: 1, time: '10:30 - 11:15' },
  { period: 2, time: '11:15 - 12:00' },
  { period: 3, time: '12:00 - 12:45' },
  { period: 4, time: '01:15 - 02:00' },
  { period: 5, time: '02:00 - 02:45' },
];

export default function RoutineModule({
  settings,
  subjects,
  teachers,
  role,
  defaultClass = 'Class 2',
  lang,
}: RoutineModuleProps) {
  const routineRef = useRef<HTMLDivElement>(null);
  const [selectedClass, setSelectedClass] = useState(defaultClass);
  const [grid, setGrid] = useState<Record<string, { time_slot: string; subject_name: string; teacher_name: string }>>({});
  const [saving, setSaving] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const canEdit = role === 'admin';

  const classSubjects = useMemo(
    () => getSubjectsForClass(subjects, selectedClass),
    [subjects, selectedClass]
  );

  useEffect(() => {
    apiFetch<RoutineItem[]>(`/api/routines?className=${encodeURIComponent(selectedClass)}`)
      .then((rows) => {
        const next: Record<string, { time_slot: string; subject_name: string; teacher_name: string }> = {};
        for (const day of DAYS_OF_WEEK) {
          for (const p of DEFAULT_PERIODS) {
            const match = rows.find((r) => r.day_name === day && r.period_no === p.period);
            next[`${day}-${p.period}`] = {
              time_slot: match?.time_slot || p.time,
              subject_name: match?.subject_name || '',
              teacher_name: match?.teacher_name || '',
            };
          }
        }
        setGrid(next);
      })
      .catch(() => {});
  }, [selectedClass]);

  const handleCellChange = (
    day: string,
    period: number,
    field: 'time_slot' | 'subject_name' | 'teacher_name',
    val: string
  ) => {
    const key = `${day}-${period}`;
    setGrid((prev) => ({
      ...prev,
      [key]: {
        time_slot: prev[key]?.time_slot || '10:30 - 11:15',
        subject_name: prev[key]?.subject_name || '',
        teacher_name: prev[key]?.teacher_name || '',
        [field]: val,
      },
    }));
  };

  const handleSaveRoutine = async () => {
    setSaving(true);
    setMessage(null);
    try {
      const items: RoutineItem[] = [];
      for (const day of DAYS_OF_WEEK) {
        for (const p of DEFAULT_PERIODS) {
          const cell = grid[`${day}-${p.period}`];
          if (cell && cell.subject_name.trim()) {
            items.push({
              class_name: selectedClass,
              day_name: day,
              period_no: p.period,
              time_slot: cell.time_slot,
              subject_name: cell.subject_name,
              teacher_name: cell.teacher_name,
            });
          }
        }
      }
      await apiFetch('/api/routines/batch', {
        method: 'PUT',
        body: JSON.stringify({ class_name: selectedClass, items }),
      });
      setMessage({
        type: 'success',
        text: t(lang, `${selectedClass} এর রুটিন সেভ হয়েছে।`, `Class routine saved for ${selectedClass}.`),
      });
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof Error ? err.message : 'Save failed' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="no-print bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <CalendarDays className="w-5 h-5 text-slate-700" />
          <div>
            <h2 className="text-base font-bold text-slate-950">
              {t(lang, 'ক্লাস রুটিন ও সময়সূচী', 'Class Routine & Timetable')}
            </h2>
            <p className="text-xs text-slate-500">
              {canEdit
                ? t(lang, 'এডমিন ক্লাস অনুযায়ী রুটিন সাজাতে ও সেভ করতে পারবেন।', 'Admin can assign periods, subjects, and faculty.')
                : t(lang, 'সাপ্তাহিক ক্লাস রুটিন (শুধুমাত্র দেখার ও প্রিন্টের জন্য)।', 'Weekly class schedule (read-only view & print).')}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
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

          <button
            type="button"
            disabled={printing}
            onClick={async () => {
              setPrinting(true);
              try {
                const mode = await handleSmartPrint(
                  routineRef.current,
                  `routine_${selectedClass.replace(/\s+/g, '_')}.pdf`
                );
                if (mode === 'downloaded') {
                  setMessage({
                    type: 'success',
                    text: t(lang, 'ক্লাস রুটিন PDF হিসেবে ডাউনলোড হয়েছে।', 'Class routine saved as PDF.'),
                  });
                }
              } finally {
                setPrinting(false);
              }
            }}
            className="px-3.5 py-2 text-xs font-medium border border-slate-200 bg-white text-slate-700 rounded-lg hover:bg-slate-50 disabled:opacity-50 flex items-center gap-1.5"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>{printing ? t(lang, 'তৈরি হচ্ছে...', 'Preparing...') : t(lang, 'প্রিন্ট রুটিন', 'Print Routine')}</span>
          </button>

          {canEdit && (
            <button
              type="button"
              onClick={handleSaveRoutine}
              disabled={saving}
              className="px-4 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-50 flex items-center gap-1.5"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? t(lang, 'সেভ হচ্ছে...', 'Saving...') : t(lang, 'রুটিন সেভ করুন', 'Save Routine')}</span>
            </button>
          )}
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

      <div ref={routineRef} className="bg-white border border-slate-200 rounded-xl p-6 print-container">
        <div className="hidden print:block">
          <SchoolHeaderBlock
            settings={settings}
            documentTitle={`CLASS ROUTINE — ${selectedClass.toUpperCase()}`}
            compact
          />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse border border-slate-200 text-xs">
            <thead>
              <tr className="bg-slate-50 text-slate-700">
                <th className="border border-slate-200 py-3 px-3 font-semibold w-28">
                  {t(lang, 'বার / দিন', 'Day')}
                </th>
                {DEFAULT_PERIODS.map((p) => (
                  <th key={p.period} className="border border-slate-200 py-3 px-3 font-semibold text-center">
                    <div>{t(lang, `পিরিয়ড ${p.period}`, `Period ${p.period}`)}</div>
                    <div className="text-[11px] font-mono font-normal text-slate-500 tabular-nums">{p.time}</div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {DAYS_OF_WEEK.map((day) => (
                <tr key={day} className="hover:bg-slate-50/50">
                  <td className="border border-slate-200 py-3 px-3 font-semibold text-slate-900 bg-slate-50/50">
                    {day}
                  </td>
                  {DEFAULT_PERIODS.map((p) => {
                    const cell = grid[`${day}-${p.period}`] || {
                      time_slot: p.time,
                      subject_name: '',
                      teacher_name: '',
                    };
                    return (
                      <td key={p.period} className="border border-slate-200 p-2 align-top min-w-[160px]">
                        {canEdit ? (
                          <div className="space-y-1.5">
                            <select
                              value={cell.subject_name}
                              onChange={(e) => handleCellChange(day, p.period, 'subject_name', e.target.value)}
                              className="w-full px-2 py-1 text-xs border border-slate-200 rounded bg-white font-medium"
                            >
                              <option value="">{t(lang, '-- বিষয় --', '-- Subject --')}</option>
                              {cell.subject_name &&
                                !classSubjects.some((s) => s.name === cell.subject_name) && (
                                  <option value={cell.subject_name}>{cell.subject_name}</option>
                                )}
                              {classSubjects.map((sub) => (
                                <option key={sub.id ?? sub.code} value={sub.name}>
                                  {lang === 'bn' && sub.name_bn ? sub.name_bn : sub.name}
                                </option>
                              ))}
                            </select>
                            <select
                              value={cell.teacher_name}
                              onChange={(e) => handleCellChange(day, p.period, 'teacher_name', e.target.value)}
                              className="w-full px-2 py-1 text-[11px] border border-slate-200 rounded bg-white text-slate-600"
                            >
                              <option value="">{t(lang, '-- শিক্ষক --', '-- Teacher --')}</option>
                              {teachers.map((tc) => (
                                <option key={tc.id} value={tc.name}>
                                  {tc.name}
                                </option>
                              ))}
                            </select>
                          </div>
                        ) : (
                          <div className="text-center py-1">
                            <p className="font-semibold text-slate-900">{cell.subject_name || '—'}</p>
                            <p className="text-[11px] text-slate-500 mt-0.5">{cell.teacher_name || ''}</p>
                          </div>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
