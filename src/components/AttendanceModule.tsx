import { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarCheck, CheckCircle2, Clock, Download, Printer, Save, UserCheck, XCircle } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { exportRowsToExcel } from '../lib/excel';
import { handleSmartPrint } from '../lib/printPdf';
import { CLASS_LABELS_BN, CLASS_LIST, t } from '../i18n';
import type {
  AttendanceRecord,
  AttendanceStatus,
  Language,
  MonthlyAttendanceSummary,
  SchoolSettings,
  Student,
} from '../types';
import SchoolHeaderBlock from './SchoolHeaderBlock';

interface AttendanceModuleProps {
  settings: SchoolSettings;
  students: Student[];
  lang: Language;
}

export default function AttendanceModule({ settings, students, lang }: AttendanceModuleProps) {
  const reportSheetRef = useRef<HTMLDivElement>(null);
  const [selectedClass, setSelectedClass] = useState<string>(CLASS_LIST[0]);
  const [attDate, setAttDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [monthFilter, setMonthFilter] = useState<string>(new Date().toISOString().slice(0, 7));
  const [viewMode, setViewMode] = useState<'daily' | 'monthly'>('daily');

  const [statusMap, setStatusMap] = useState<Record<number, { status: AttendanceStatus; note: string }>>({});
  const [monthlyRows, setMonthlyRows] = useState<MonthlyAttendanceSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const classStudents = useMemo(
    () =>
      students
        .filter((s) => s.class_name === selectedClass)
        .sort((a, b) => Number(a.roll_no || 0) - Number(b.roll_no || 0)),
    [students, selectedClass]
  );

  useEffect(() => {
    if (viewMode !== 'daily') return;
    let active = true;
    setLoading(true);
    apiFetch<AttendanceRecord[]>(
      `/api/attendance?className=${encodeURIComponent(selectedClass)}&date=${encodeURIComponent(attDate)}`
    )
      .then((rows) => {
        if (!active) return;
        const map: Record<number, { status: AttendanceStatus; note: string }> = {};
        for (const r of rows) {
          map[r.student_id] = { status: r.status, note: r.note || '' };
        }
        setStatusMap(map);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedClass, attDate, viewMode]);

  useEffect(() => {
    if (viewMode !== 'monthly') return;
    let active = true;
    setLoading(true);
    apiFetch<MonthlyAttendanceSummary[]>(
      `/api/attendance/monthly?className=${encodeURIComponent(selectedClass)}&month=${encodeURIComponent(monthFilter)}`
    )
      .then((rows) => {
        if (active) setMonthlyRows(rows);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedClass, monthFilter, viewMode]);

  const setStudentStatus = (studentId: number, status: AttendanceStatus) => {
    setStatusMap((prev) => ({
      ...prev,
      [studentId]: { status, note: prev[studentId]?.note || '' },
    }));
  };

  const setStudentNote = (studentId: number, note: string) => {
    setStatusMap((prev) => ({
      ...prev,
      [studentId]: { status: prev[studentId]?.status || 'present', note },
    }));
  };

  const markAll = (status: AttendanceStatus) => {
    const next: Record<number, { status: AttendanceStatus; note: string }> = {};
    for (const s of classStudents) {
      next[s.id] = { status, note: statusMap[s.id]?.note || '' };
    }
    setStatusMap(next);
  };

  const dailySummary = useMemo(() => {
    let present = 0;
    let absent = 0;
    let late = 0;
    for (const s of classStudents) {
      const st = statusMap[s.id]?.status || 'present';
      if (st === 'present') present += 1;
      else if (st === 'absent') absent += 1;
      else late += 1;
    }
    return { present, absent, late, total: classStudents.length };
  }, [classStudents, statusMap]);

  const handleSaveAttendance = async () => {
    if (classStudents.length === 0) return;
    setSaving(true);
    setMessage(null);
    try {
      const entries = classStudents.map((s) => ({
        student_id: s.id,
        status: statusMap[s.id]?.status || 'present',
        note: statusMap[s.id]?.note || '',
      }));
      await apiFetch('/api/attendance/batch', {
        method: 'PUT',
        body: JSON.stringify({
          class_name: selectedClass,
          att_date: attDate,
          entries,
        }),
      });
      setMessage({
        type: 'success',
        text: t(
          lang,
          `${selectedClass} (${attDate}) এর হাজিরা সফলভাবে সেভ হয়েছে!`,
          `Attendance saved for ${selectedClass} (${attDate})!`
        ),
      });
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof Error ? err.message : 'Failed to save attendance' });
    } finally {
      setSaving(false);
    }
  };

  const handleExportMonthly = () => {
    const rows = monthlyRows.map((r) => {
      const pct = r.total_marked > 0 ? Math.round(((r.present_days + r.late_days) / r.total_marked) * 100) : 0;
      return {
        'Student ID': r.student_code,
        'Roll No': r.roll_no,
        'Student Name': r.name,
        Class: r.class_name,
        Month: monthFilter,
        Present: r.present_days,
        Absent: r.absent_days,
        Late: r.late_days,
        'Working Days': r.total_marked,
        'Attendance %': `${pct}%`,
      };
    });
    exportRowsToExcel(rows, `attendance_${selectedClass.replace(/\s+/g, '_')}_${monthFilter}.xlsx`, 'Attendance');
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="no-print bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 mr-1">
            <CalendarCheck className="w-5 h-5 text-[#0D3440]" />
            <div>
              <h2 className="text-base font-bold text-slate-950">
                {t(lang, 'দৈনিক হাজিরা ও মাসিক রিপোর্ট', 'Daily Attendance & Monthly Report')}
              </h2>
              <p className="text-xs text-slate-500">
                {t(lang, 'ক্লাস অনুযায়ী উপস্থিতি নিন এবং মাসিক রিপোর্ট প্রিন্ট করুন।', 'Mark daily class roll call and export monthly attendance registers.')}
              </p>
            </div>
          </div>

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

          {viewMode === 'daily' ? (
            <input
              type="date"
              value={attDate}
              onChange={(e) => setAttDate(e.target.value)}
              className="px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
            />
          ) : (
            <input
              type="month"
              value={monthFilter}
              onChange={(e) => setMonthFilter(e.target.value)}
              className="px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
            />
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setViewMode('daily')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                viewMode === 'daily' ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-600'
              }`}
            >
              {t(lang, 'দৈনিক হাজিরা', 'Daily Roll Call')}
            </button>
            <button
              type="button"
              onClick={() => setViewMode('monthly')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                viewMode === 'monthly' ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-600'
              }`}
            >
              {t(lang, 'মাসিক রিপোর্ট', 'Monthly Report')}
            </button>
          </div>

          {viewMode === 'daily' ? (
            <button
              type="button"
              disabled={saving || classStudents.length === 0}
              onClick={handleSaveAttendance}
              className="px-4 py-2 text-xs font-semibold bg-[#0D3440] text-white rounded-lg hover:bg-[#09242d] disabled:opacity-50 flex items-center gap-1.5"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? t(lang, 'সেভ হচ্ছে...', 'Saving...') : t(lang, 'হাজিরা সেভ করুন', 'Save Attendance')}</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={handleExportMonthly}
                className="px-3.5 py-2 text-xs font-medium border border-slate-200 bg-white rounded-lg hover:bg-slate-50 flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{t(lang, 'এক্সেল', 'Excel')}</span>
              </button>
              <button
                type="button"
                disabled={printing}
                onClick={async () => {
                  setPrinting(true);
                  try {
                    await handleSmartPrint(
                      reportSheetRef.current,
                      `attendance_${selectedClass.replace(/\s+/g, '_')}_${monthFilter}.pdf`
                    );
                  } finally {
                    setPrinting(false);
                  }
                }}
                className="px-4 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-50 flex items-center gap-1.5"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{printing ? t(lang, 'তৈরি হচ্ছে...', 'Preparing...') : t(lang, 'প্রিন্ট / PDF', 'Print / PDF')}</span>
              </button>
            </>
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

      {viewMode === 'daily' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 bg-slate-50/60">
            <div className="flex flex-wrap items-center gap-3 text-xs font-semibold">
              <span className="px-2.5 py-1 rounded bg-slate-100 text-slate-700">
                {t(lang, 'মোট:', 'Total:')} {dailySummary.total}
              </span>
              <span className="px-2.5 py-1 rounded bg-emerald-50 text-emerald-800 border border-emerald-200">
                {t(lang, 'উপস্থিত:', 'Present:')} {dailySummary.present}
              </span>
              <span className="px-2.5 py-1 rounded bg-red-50 text-red-800 border border-red-200">
                {t(lang, 'অনুপস্থিত:', 'Absent:')} {dailySummary.absent}
              </span>
              <span className="px-2.5 py-1 rounded bg-amber-50 text-amber-800 border border-amber-200">
                {t(lang, 'বিলম্ব:', 'Late:')} {dailySummary.late}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => markAll('present')}
                className="px-3 py-1.5 text-xs font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 flex items-center gap-1"
              >
                <UserCheck className="w-3.5 h-3.5" />
                <span>{t(lang, 'সবাই উপস্থিত', 'Mark All Present')}</span>
              </button>
              <button
                type="button"
                onClick={() => markAll('absent')}
                className="px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg hover:bg-slate-50 text-slate-700"
              >
                {t(lang, 'সবাই অনুপস্থিত', 'All Absent')}
              </button>
            </div>
          </div>

          {loading ? (
            <p className="p-8 text-center text-xs text-slate-500">{t(lang, 'লোড হচ্ছে...', 'Loading...')}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-semibold">
                    <th className="py-3 px-4 w-20">{t(lang, 'রোল', 'Roll')}</th>
                    <th className="py-3 px-4">{t(lang, 'শিক্ষার্থীর নাম', 'Student Name')}</th>
                    <th className="py-3 px-4">{t(lang, 'অবস্থা (Status)', 'Attendance Status')}</th>
                    <th className="py-3 px-4 w-64">{t(lang, 'মন্তব্য (ঐচ্ছিক)', 'Note (Optional)')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {classStudents.map((stu) => {
                    const entry = statusMap[stu.id] || { status: 'present' as AttendanceStatus, note: '' };
                    return (
                      <tr key={stu.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-mono font-bold text-slate-900">{stu.roll_no}</td>
                        <td className="py-3 px-4">
                          <p className="font-semibold text-slate-900">{stu.name}</p>
                          <p className="text-[11px] font-mono text-slate-500">{stu.student_code}</p>
                        </td>
                        <td className="py-3 px-4">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setStudentStatus(stu.id, 'present')}
                              className={`px-3 py-1.5 rounded-lg font-semibold flex items-center gap-1 border transition-colors ${
                                entry.status === 'present'
                                  ? 'bg-emerald-700 text-white border-emerald-700'
                                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                              }`}
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>{t(lang, 'উপস্থিত', 'Present')}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setStudentStatus(stu.id, 'absent')}
                              className={`px-3 py-1.5 rounded-lg font-semibold flex items-center gap-1 border transition-colors ${
                                entry.status === 'absent'
                                  ? 'bg-red-700 text-white border-red-700'
                                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                              }`}
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              <span>{t(lang, 'অনুপস্থিত', 'Absent')}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setStudentStatus(stu.id, 'late')}
                              className={`px-3 py-1.5 rounded-lg font-semibold flex items-center gap-1 border transition-colors ${
                                entry.status === 'late'
                                  ? 'bg-amber-600 text-white border-amber-600'
                                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                              }`}
                            >
                              <Clock className="w-3.5 h-3.5" />
                              <span>{t(lang, 'বিলম্ব', 'Late')}</span>
                            </button>
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <input
                            type="text"
                            value={entry.note}
                            onChange={(e) => setStudentNote(stu.id, e.target.value)}
                            placeholder={t(lang, 'ছুটি / কারণ...', 'Leave / remark...')}
                            className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md text-xs"
                          />
                        </td>
                      </tr>
                    );
                  })}
                  {classStudents.length === 0 && (
                    <tr>
                      <td colSpan={4} className="py-10 text-center text-slate-400">
                        {t(lang, 'এই শ্রেণিতে কোনো শিক্ষার্থী নেই।', 'No students enrolled in this class.')}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <div ref={reportSheetRef} className="a4-sheet border border-slate-200 mx-auto p-8 bg-white">
            <SchoolHeaderBlock
              settings={settings}
              documentTitle={`${t(lang, 'মাসিক হাজিরা রিপোর্ট', 'MONTHLY ATTENDANCE REGISTER')} — ${selectedClass} (${monthFilter})`}
            />
            <table className="w-full border-collapse border border-slate-300 text-xs mt-4">
              <thead>
                <tr className="bg-slate-100 text-slate-800">
                  <th className="border border-slate-300 px-3 py-2 text-left">Roll</th>
                  <th className="border border-slate-300 px-3 py-2 text-left">Student ID</th>
                  <th className="border border-slate-300 px-3 py-2 text-left">Student Name</th>
                  <th className="border border-slate-300 px-3 py-2 text-center">Present</th>
                  <th className="border border-slate-300 px-3 py-2 text-center">Absent</th>
                  <th className="border border-slate-300 px-3 py-2 text-center">Late</th>
                  <th className="border border-slate-300 px-3 py-2 text-center">Total Days</th>
                  <th className="border border-slate-300 px-3 py-2 text-center">Attendance %</th>
                </tr>
              </thead>
              <tbody>
                {monthlyRows.map((row) => {
                  const pct =
                    row.total_marked > 0
                      ? Math.round(((row.present_days + row.late_days) / row.total_marked) * 100)
                      : 0;
                  return (
                    <tr key={row.student_id}>
                      <td className="border border-slate-300 px-3 py-2 font-mono font-bold">{row.roll_no}</td>
                      <td className="border border-slate-300 px-3 py-2 font-mono">{row.student_code}</td>
                      <td className="border border-slate-300 px-3 py-2 font-semibold">{row.name}</td>
                      <td className="border border-slate-300 px-3 py-2 text-center font-mono text-emerald-700 font-bold">
                        {row.present_days}
                      </td>
                      <td className="border border-slate-300 px-3 py-2 text-center font-mono text-red-700 font-bold">
                        {row.absent_days}
                      </td>
                      <td className="border border-slate-300 px-3 py-2 text-center font-mono text-amber-700 font-bold">
                        {row.late_days}
                      </td>
                      <td className="border border-slate-300 px-3 py-2 text-center font-mono">{row.total_marked}</td>
                      <td className="border border-slate-300 px-3 py-2 text-center font-mono font-bold">{pct}%</td>
                    </tr>
                  );
                })}
                {monthlyRows.length === 0 && (
                  <tr>
                    <td colSpan={8} className="border border-slate-300 px-4 py-8 text-center text-slate-400">
                      {t(lang, 'এই মাসে কোনো হাজিরা তথ্য নেই।', 'No attendance records for this month.')}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
