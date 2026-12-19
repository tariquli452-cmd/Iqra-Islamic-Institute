import { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Check, ChevronDown, Copy, MinusCircle, Plus, Save, Trash2 } from 'lucide-react';
import { apiFetch } from '../lib/api';
import {
  CLASS_LABELS_BN,
  CLASS_LIST,
  getSubjectsForClass,
  parseClassScope,
  subjectMatchesClass,
  t,
} from '../i18n';
import type { Language, Subject } from '../types';

interface SubjectManagerModuleProps {
  subjects: Subject[];
  lang: Language;
  onRefreshSubjects: () => Promise<void>;
}

function generateUniqueCode(existingRows: Subject[], classFilter: string): string {
  const existing = new Set(existingRows.map((r) => r.code.trim().toLowerCase()));
  const prefix =
    classFilter === 'ALL'
      ? 'SUB'
      : classFilter.startsWith('Class ')
      ? `C${classFilter.replace('Class ', '')}`
      : classFilter.slice(0, 3).toUpperCase();

  let num = 1;
  while (existing.has(`${prefix}-${String(num).padStart(2, '0')}`.toLowerCase())) {
    num += 1;
  }
  return `${prefix}-${String(num).padStart(2, '0')}`;
}

function formatScopeLabel(classScope: string | undefined, lang: Language): string {
  const scopes = parseClassScope(classScope);
  if (scopes.includes('All Classes')) {
    return t(lang, 'সকল ক্লাস (All)', 'All Classes');
  }
  if (scopes.length === 1) {
    return lang === 'bn' ? CLASS_LABELS_BN[scopes[0]]?.split(' (')[0] || scopes[0] : scopes[0];
  }
  if (scopes.length === 2) {
    return scopes.join(', ');
  }
  return `${scopes[0]}, ${scopes[1]} (+${scopes.length - 2})`;
}

function removeClassFromScope(classScope: string | undefined, classToRemove: string): string | null {
  const scopes = parseClassScope(classScope);
  if (scopes.includes('All Classes')) {
    const remaining = CLASS_LIST.filter((c) => c !== classToRemove);
    return remaining.length > 0 ? remaining.join(', ') : null;
  }
  const remaining = scopes.filter((c) => c !== classToRemove);
  return remaining.length > 0 ? remaining.join(', ') : null;
}

export default function SubjectManagerModule({
  subjects,
  lang,
  onRefreshSubjects,
}: SubjectManagerModuleProps) {
  const tableEndRef = useRef<HTMLInputElement>(null);
  const scopeDropdownRef = useRef<HTMLDivElement>(null);

  const [rows, setRows] = useState<Subject[]>(subjects);
  const [selectedClass, setSelectedClass] = useState<string>('ALL');
  const [openScopeRowIdx, setOpenScopeRowIdx] = useState<number | null>(null);
  const [hasChanges, setHasChanges] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    setRows(subjects);
    setHasChanges(false);
  }, [subjects]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (scopeDropdownRef.current && !scopeDropdownRef.current.contains(e.target as Node)) {
        setOpenScopeRowIdx(null);
      }
    };
    if (openScopeRowIdx !== null) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [openScopeRowIdx]);

  const visibleEntries = useMemo(() => {
    return rows
      .map((row, originalIdx) => ({ row, originalIdx }))
      .filter(({ row }) =>
        selectedClass === 'ALL' ? true : subjectMatchesClass(row, selectedClass)
      );
  }, [rows, selectedClass]);

  const classCounts = useMemo(() => {
    const counts: Record<string, number> = { ALL: rows.length };
    for (const cls of CLASS_LIST) {
      counts[cls] = getSubjectsForClass(rows, cls).length;
    }
    return counts;
  }, [rows]);

  const hasSharedInSelectedClass = useMemo(() => {
    if (selectedClass === 'ALL') return false;
    return visibleEntries.some(({ row }) => {
      const scopes = parseClassScope(row.class_scope);
      return scopes.includes('All Classes') || scopes.length > 1;
    });
  }, [selectedClass, visibleEntries]);

  const handleAddRow = () => {
    const code = generateUniqueCode(rows, selectedClass);
    const defaultScope = selectedClass === 'ALL' ? 'All Classes' : selectedClass;
    setRows((prev) => [
      ...prev,
      {
        code,
        name: '',
        name_bn: '',
        class_scope: defaultScope,
        full_marks_t1: 50,
        full_marks_t2: 50,
        full_marks_annual: 100,
        sort_order: prev.length + 1,
      },
    ]);
    setHasChanges(true);
    setTimeout(() => {
      tableEndRef.current?.focus();
      tableEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 30);
  };

  const handleChange = (originalIdx: number, field: keyof Subject, value: string | number) => {
    setRows((prev) =>
      prev.map((row, idx) => (idx === originalIdx ? { ...row, [field]: value } : row))
    );
    setHasChanges(true);
  };

  const handleToggleClassInScope = (originalIdx: number, cls: string) => {
    setRows((prev) =>
      prev.map((row, idx) => {
        if (idx !== originalIdx) return row;
        if (cls === 'All Classes') {
          return { ...row, class_scope: 'All Classes' };
        }
        const current = parseClassScope(row.class_scope);
        let nextList: string[];
        if (current.includes('All Classes')) {
          nextList = [cls];
        } else if (current.includes(cls)) {
          nextList = current.filter((c) => c !== cls);
          if (nextList.length === 0) nextList = [cls];
        } else {
          nextList = [...current, cls];
        }
        if (nextList.length === CLASS_LIST.length) {
          return { ...row, class_scope: 'All Classes' };
        }
        const ordered = CLASS_LIST.filter((c) => nextList.includes(c));
        return { ...row, class_scope: ordered.join(', ') };
      })
    );
    setHasChanges(true);
  };

  const handleCustomizeRowForSelectedClass = (originalIdx: number) => {
    if (selectedClass === 'ALL') return;
    setRows((prev) => {
      const target = prev[originalIdx];
      if (!target) return prev;
      const newCode = generateUniqueCode(prev, selectedClass);
      const remainingScope = removeClassFromScope(target.class_scope, selectedClass);
      const dedicatedCopy: Subject = {
        code: newCode,
        name: target.name,
        name_bn: target.name_bn,
        class_scope: selectedClass,
        full_marks_t1: target.full_marks_t1,
        full_marks_t2: target.full_marks_t2,
        full_marks_annual: target.full_marks_annual,
        sort_order: prev.length + 1,
      };
      const updated = prev
        .map((row, idx) => {
          if (idx !== originalIdx) return row;
          if (!remainingScope) return null;
          return { ...row, class_scope: remainingScope };
        })
        .filter((r): r is Subject => r !== null);
      return [...updated, dedicatedCopy];
    });
    setHasChanges(true);
    setMessage({
      type: 'success',
      text: t(
        lang,
        `${selectedClass}-এর জন্য আলাদা কপি তৈরি হয়েছে। এখন নম্বর বা নাম এডিট করে "সেভ অল সাবজেক্ট" চাপুন।`,
        `Created a dedicated copy for ${selectedClass}. Edit marks/name and click Save All Subjects.`
      ),
    });
  };

  const handleCustomizeAllForSelectedClass = () => {
    if (selectedClass === 'ALL') return;
    setRows((prev) => {
      const nextRows: Subject[] = [];
      const tempForCodes = [...prev];

      for (const row of prev) {
        const scopes = parseClassScope(row.class_scope);
        const isSharedWithClass =
          (scopes.includes('All Classes') || scopes.length > 1) &&
          subjectMatchesClass(row, selectedClass);

        if (!isSharedWithClass) {
          nextRows.push(row);
          continue;
        }

        const remainingScope = removeClassFromScope(row.class_scope, selectedClass);
        if (remainingScope) {
          nextRows.push({ ...row, class_scope: remainingScope });
        }

        const newCode = generateUniqueCode(tempForCodes, selectedClass);
        const copy: Subject = {
          code: newCode,
          name: row.name,
          name_bn: row.name_bn,
          class_scope: selectedClass,
          full_marks_t1: row.full_marks_t1,
          full_marks_t2: row.full_marks_t2,
          full_marks_annual: row.full_marks_annual,
          sort_order: tempForCodes.length + 1,
        };
        tempForCodes.push(copy);
        nextRows.push(copy);
      }
      return nextRows;
    });
    setHasChanges(true);
    setMessage({
      type: 'success',
      text: t(
        lang,
        `${selectedClass}-এর জন্য আলাদা সাবজেক্ট তালিকা তৈরি হয়েছে। এখন বাদ বা যোগ করে "সেভ অল সাবজেক্ট" দিন।`,
        `Separated subjects exclusively for ${selectedClass}. Customize and click Save All Subjects.`
      ),
    });
  };

  const handleDuplicateRow = (originalIdx: number) => {
    setRows((prev) => {
      const source = prev[originalIdx];
      if (!source) return prev;
      const targetScope = selectedClass === 'ALL' ? source.class_scope : selectedClass;
      const newCode = generateUniqueCode(prev, selectedClass);
      const clone: Subject = {
        code: newCode,
        name: source.name,
        name_bn: source.name_bn,
        class_scope: targetScope,
        full_marks_t1: source.full_marks_t1,
        full_marks_t2: source.full_marks_t2,
        full_marks_annual: source.full_marks_annual,
        sort_order: prev.length + 1,
      };
      return [...prev, clone];
    });
    setHasChanges(true);
  };

  const handleDeleteOrDetachRow = (originalIdx: number) => {
    setRows((prev) => {
      const row = prev[originalIdx];
      if (!row) return prev;

      if (selectedClass !== 'ALL') {
        const scopes = parseClassScope(row.class_scope);
        const isShared = scopes.includes('All Classes') || scopes.length > 1;
        if (isShared) {
          const remainingScope = removeClassFromScope(row.class_scope, selectedClass);
          if (remainingScope) {
            return prev.map((r, idx) =>
              idx === originalIdx ? { ...r, class_scope: remainingScope } : r
            );
          }
        }
      }
      return prev.filter((_, idx) => idx !== originalIdx);
    });
    setOpenScopeRowIdx(null);
    setHasChanges(true);
  };

  const handleSaveAll = async () => {
    const validRows = rows.filter((r) => r.name.trim().length > 0);
    if (validRows.length === 0) {
      setMessage({
        type: 'error',
        text: t(lang, 'অন্তত একটি সাবজেক্ট রাখুন।', 'Please enter at least one subject.'),
      });
      return;
    }
    setSaving(true);
    setMessage(null);
    try {
      await apiFetch<Subject[]>('/api/subjects/batch', {
        method: 'PUT',
        body: JSON.stringify({ subjects: validRows }),
      });
      await onRefreshSubjects();
      setHasChanges(false);
      setMessage({
        type: 'success',
        text: t(
          lang,
          `সকল (${validRows.length} টি) সাবজেক্ট ক্লাস অনুযায়ী সফলভাবে সেভ হয়েছে!`,
          `Saved all ${validRows.length} class-wise subjects successfully!`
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
      {/* Header Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-[#0D3440]/10 flex items-center justify-center text-[#0D3440]">
            <BookOpen className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-950">
              {t(lang, 'ক্লাস অনুযায়ী সাবজেক্ট ম্যানেজার', 'Class-Wise Subject Manager')}
            </h2>
            <p className="text-xs text-slate-500">
              {t(
                lang,
                `মোট ${rows.length} টি সাবজেক্ট। ক্লাস বেছে নিয়ে আলাদা সাবজেক্ট ও পূর্ণমান সেট করুন।`,
                `${rows.length} total subjects configured. Select a class to customize its subjects & marks.`
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleAddRow}
            className="px-3.5 py-2 text-xs font-medium border border-slate-200 bg-white text-slate-800 rounded-lg hover:bg-slate-50 flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>
              {selectedClass === 'ALL'
                ? t(lang, 'নতুন সাবজেক্ট', 'Add Subject')
                : t(lang, `${selectedClass}-এ নতুন সাবজেক্ট`, `Add to ${selectedClass}`)}
            </span>
          </button>
          <button
            type="button"
            onClick={handleSaveAll}
            disabled={saving}
            className={`px-4 py-2 text-xs font-semibold rounded-lg disabled:opacity-50 flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
              hasChanges
                ? 'bg-[#0D3440] text-white hover:bg-[#092730] ring-2 ring-[#0D3440]/20'
                : 'bg-[#0D3440] text-white hover:bg-[#092730]'
            }`}
          >
            <Save className="w-3.5 h-3.5" />
            <span>
              {saving
                ? t(lang, 'সেভ হচ্ছে...', 'Saving...')
                : hasChanges
                ? t(lang, 'পরিবর্তন সেভ করুন *', 'Save Changes *')
                : t(lang, 'সেভ অল সাবজেক্ট', 'Save All Subjects')}
            </span>
          </button>
        </div>
      </div>

      {/* Class Selector Tabs */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-700">
            {t(lang, 'ক্লাস নির্বাচন করুন:', 'Filter by Class:')}
          </span>
          {selectedClass !== 'ALL' && hasSharedInSelectedClass && (
            <button
              type="button"
              onClick={handleCustomizeAllForSelectedClass}
              className="px-3 py-1.5 text-[11px] font-semibold border border-[#0D3440]/25 bg-[#0D3440]/5 text-[#0D3440] rounded-lg hover:bg-[#0D3440]/10 flex items-center gap-1.5"
            >
              <Copy className="w-3 h-3" />
              <span>
                {t(
                  lang,
                  `শুধু ${selectedClass}-এর জন্য আলাদা তালিকা তৈরি করুন`,
                  `Detach Shared Subjects Only for ${selectedClass}`
                )}
              </span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => {
              setSelectedClass('ALL');
              setOpenScopeRowIdx(null);
            }}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
              selectedClass === 'ALL'
                ? 'bg-[#0D3440] text-white border-[#0D3440]'
                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            {t(lang, 'সকল ক্লাস', 'All')} ({classCounts.ALL})
          </button>

          {CLASS_LIST.map((cls) => (
            <button
              key={cls}
              type="button"
              onClick={() => {
                setSelectedClass(cls);
                setOpenScopeRowIdx(null);
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                selectedClass === cls
                  ? 'bg-[#0D3440] text-white border-[#0D3440] font-semibold'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {cls} ({classCounts[cls] ?? 0})
            </button>
          ))}
        </div>

        {selectedClass !== 'ALL' && (
          <p className="text-[11px] text-slate-500 pt-1 border-t border-slate-100">
            {t(
              lang,
              `${selectedClass}-এ বর্তমানে ${visibleEntries.length} টি সাবজেক্ট সক্রিয় আছে। মার্কস এন্ট্রি, মার্কশিট, রুটিন ও অ্যাডমিট কার্ডে শুধুমাত্র এই সাবজেক্টগুলো দেখাবে।`,
              `${visibleEntries.length} subjects are active for ${selectedClass}. Marks Entry, Marksheet, Routine, and Admit Card will show only these subjects.`
            )}
          </p>
        )}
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

      {/* Subjects Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-visible">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-600">
                <th className="py-3 px-3 font-semibold w-10">#</th>
                <th className="py-3 px-3 font-semibold w-24">{t(lang, 'কোড', 'Code')}</th>
                <th className="py-3 px-3 font-semibold min-w-[150px]">
                  {t(lang, 'সাবজেক্ট (English)', 'Subject (English)')}
                </th>
                <th className="py-3 px-3 font-semibold min-w-[140px]">
                  {t(lang, 'সাবজেক্ট (বাংলা)', 'Subject (Bengali)')}
                </th>
                <th className="py-3 px-3 font-semibold w-44">{t(lang, 'ক্লাস', 'Class Scope')}</th>
                <th className="py-3 px-3 font-semibold w-24 text-center">
                  {t(lang, '১ম টার্ম', '1st Term')}
                </th>
                <th className="py-3 px-3 font-semibold w-24 text-center">
                  {t(lang, '২য় টার্ম', '2nd Term')}
                </th>
                <th className="py-3 px-3 font-semibold w-24 text-center">
                  {t(lang, 'অ্যানুয়াল', 'Annual')}
                </th>
                <th className="py-3 px-3 font-semibold w-24 text-right">
                  {t(lang, 'অ্যাকশন', 'Actions')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleEntries.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 px-4 text-center text-slate-500">
                    {t(
                      lang,
                      `${selectedClass}-এর জন্য এখনো কোনো সাবজেক্ট নেই। "+ ${selectedClass}-এ নতুন সাবজেক্ট" বাটনে ক্লিক করে যোগ করুন।`,
                      `No subjects configured for ${selectedClass}. Click "Add to ${selectedClass}" above to add subjects.`
                    )}
                  </td>
                </tr>
              ) : (
                visibleEntries.map(({ row, originalIdx }, displayIdx) => {
                  const scopes = parseClassScope(row.class_scope);
                  const isShared = scopes.includes('All Classes') || scopes.length > 1;
                  const isLastVisible = displayIdx === visibleEntries.length - 1;

                  return (
                    <tr key={row.id ?? `new-${originalIdx}`} className="hover:bg-slate-50/60">
                      <td className="py-2.5 px-3 font-mono text-slate-500 tabular-nums">
                        {displayIdx + 1}
                      </td>
                      <td className="py-2.5 px-3">
                        <input
                          type="text"
                          value={row.code}
                          onChange={(e) => handleChange(originalIdx, 'code', e.target.value)}
                          className="w-full px-2 py-1.5 border border-slate-200 rounded text-xs font-mono"
                        />
                      </td>
                      <td className="py-2.5 px-3">
                        <input
                          ref={isLastVisible ? tableEndRef : undefined}
                          type="text"
                          value={row.name}
                          onChange={(e) => handleChange(originalIdx, 'name', e.target.value)}
                          placeholder="Subject Name"
                          className="w-full px-2.5 py-1.5 border border-slate-200 rounded text-xs font-medium"
                        />
                      </td>
                      <td className="py-2.5 px-3">
                        <input
                          type="text"
                          value={row.name_bn}
                          onChange={(e) => handleChange(originalIdx, 'name_bn', e.target.value)}
                          placeholder="বাংলা নাম"
                          className="w-full px-2.5 py-1.5 border border-slate-200 rounded text-xs"
                        />
                      </td>
                      <td className="py-2.5 px-3 relative">
                        <div
                          ref={openScopeRowIdx === originalIdx ? scopeDropdownRef : undefined}
                          className="relative"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setOpenScopeRowIdx((prev) =>
                                prev === originalIdx ? null : originalIdx
                              )
                            }
                            className={`w-full px-2.5 py-1.5 border rounded text-xs flex items-center justify-between gap-1.5 text-left ${
                              scopes.includes('All Classes')
                                ? 'border-slate-200 bg-slate-50 text-slate-700'
                                : 'border-[#0D3440]/30 bg-[#0D3440]/5 text-[#0D3440] font-medium'
                            }`}
                          >
                            <span className="truncate">{formatScopeLabel(row.class_scope, lang)}</span>
                            <ChevronDown className="w-3.5 h-3.5 shrink-0 opacity-70" />
                          </button>

                          {openScopeRowIdx === originalIdx && (
                            <div className="absolute left-0 top-full mt-1 z-30 w-56 bg-white border border-slate-200 rounded-xl shadow-lg p-2 space-y-1">
                              <button
                                type="button"
                                onClick={() => handleToggleClassInScope(originalIdx, 'All Classes')}
                                className={`w-full px-2.5 py-1.5 rounded-lg text-xs flex items-center justify-between ${
                                  scopes.includes('All Classes')
                                    ? 'bg-[#0D3440] text-white font-semibold'
                                    : 'hover:bg-slate-50 text-slate-700'
                                }`}
                              >
                                <span>{t(lang, 'সকল ক্লাস (All Classes)', 'All Classes')}</span>
                                {scopes.includes('All Classes') && <Check className="w-3.5 h-3.5" />}
                              </button>

                              {selectedClass !== 'ALL' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    handleChange(originalIdx, 'class_scope', selectedClass);
                                    setOpenScopeRowIdx(null);
                                  }}
                                  className="w-full px-2.5 py-1.5 rounded-lg text-xs text-left font-medium bg-slate-100 hover:bg-slate-200 text-slate-800"
                                >
                                  {t(lang, `শুধু ${selectedClass}`, `Only ${selectedClass}`)}
                                </button>
                              )}

                              <div className="border-t border-slate-100 my-1 pt-1 max-h-48 overflow-y-auto space-y-0.5">
                                {CLASS_LIST.map((cls) => {
                                  const checked =
                                    !scopes.includes('All Classes') && scopes.includes(cls);
                                  return (
                                    <button
                                      key={cls}
                                      type="button"
                                      onClick={() => handleToggleClassInScope(originalIdx, cls)}
                                      className={`w-full px-2.5 py-1.5 rounded-lg text-xs flex items-center justify-between ${
                                        checked
                                          ? 'bg-[#0D3440]/10 text-[#0D3440] font-semibold'
                                          : 'hover:bg-slate-50 text-slate-700'
                                      }`}
                                    >
                                      <span>{cls}</span>
                                      {checked && <Check className="w-3.5 h-3.5" />}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <input
                          type="number"
                          min={1}
                          max={200}
                          value={row.full_marks_t1}
                          onChange={(e) =>
                            handleChange(originalIdx, 'full_marks_t1', Number(e.target.value) || 50)
                          }
                          className="w-full px-2 py-1.5 border border-slate-200 rounded text-xs font-mono text-center tabular-nums"
                        />
                      </td>
                      <td className="py-2.5 px-3">
                        <input
                          type="number"
                          min={1}
                          max={200}
                          value={row.full_marks_t2}
                          onChange={(e) =>
                            handleChange(originalIdx, 'full_marks_t2', Number(e.target.value) || 50)
                          }
                          className="w-full px-2 py-1.5 border border-slate-200 rounded text-xs font-mono text-center tabular-nums"
                        />
                      </td>
                      <td className="py-2.5 px-3">
                        <input
                          type="number"
                          min={1}
                          max={200}
                          value={row.full_marks_annual}
                          onChange={(e) =>
                            handleChange(
                              originalIdx,
                              'full_marks_annual',
                              Number(e.target.value) || 100
                            )
                          }
                          className="w-full px-2 py-1.5 border border-slate-200 rounded text-xs font-mono text-center tabular-nums"
                        />
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          {selectedClass !== 'ALL' && isShared ? (
                            <button
                              type="button"
                              onClick={() => handleCustomizeRowForSelectedClass(originalIdx)}
                              title={t(
                                lang,
                                `শুধু ${selectedClass}-এর জন্য আলাদা করুন`,
                                `Make separate copy for ${selectedClass}`
                              )}
                              className="p-1.5 rounded border border-slate-200 text-slate-700 hover:bg-slate-100"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleDuplicateRow(originalIdx)}
                              title={t(lang, 'ডুপ্লিকেট করুন', 'Duplicate row')}
                              className="p-1.5 rounded border border-slate-200 text-slate-700 hover:bg-slate-100"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => handleDeleteOrDetachRow(originalIdx)}
                            title={
                              selectedClass !== 'ALL' && isShared
                                ? t(
                                    lang,
                                    `${selectedClass} থেকে বাদ দিন`,
                                    `Remove from ${selectedClass}`
                                  )
                                : t(lang, 'ডিলিট করুন', 'Delete subject')
                            }
                            className="p-1.5 rounded border border-red-200 text-red-600 hover:bg-red-50"
                          >
                            {selectedClass !== 'ALL' && isShared ? (
                              <MinusCircle className="w-3.5 h-3.5" />
                            ) : (
                              <Trash2 className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
