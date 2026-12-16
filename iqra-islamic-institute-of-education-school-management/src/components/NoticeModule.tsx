import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Bell, Megaphone, Plus, Printer, Trash2 } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { handleSmartPrint } from '../lib/printPdf';
import { t } from '../i18n';
import type { Language, NoticeAudience, NoticeCategory, SchoolNotice, SchoolSettings } from '../types';
import SchoolHeaderBlock from './SchoolHeaderBlock';

interface NoticeModuleProps {
  settings: SchoolSettings;
  lang: Language;
}

const CATEGORY_BADGES: Record<NoticeCategory, { bn: string; en: string; cls: string }> = {
  general: { bn: 'সাধারণ নোটিশ', en: 'General', cls: 'bg-slate-100 text-slate-700 border-slate-200' },
  exam: { bn: 'পরীক্ষা সংক্রান্ত', en: 'Exam', cls: 'bg-blue-50 text-blue-800 border-blue-200' },
  holiday: { bn: 'ছুটির বিজ্ঞপ্তি', en: 'Holiday', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  urgent: { bn: 'জরুরি বিজ্ঞপ্তি', en: 'Urgent', cls: 'bg-red-50 text-red-800 border-red-200' },
};

export default function NoticeModule({ settings, lang }: NoticeModuleProps) {
  const circularRef = useRef<HTMLDivElement>(null);
  const [notices, setNotices] = useState<SchoolNotice[]>([]);
  const [selectedNotice, setSelectedNotice] = useState<SchoolNotice | null>(null);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [category, setCategory] = useState<NoticeCategory>('general');
  const [audience, setAudience] = useState<NoticeAudience>('all');
  const [noticeDate, setNoticeDate] = useState(new Date().toISOString().slice(0, 10));
  const [saving, setSaving] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadNotices = () => {
    apiFetch<SchoolNotice[]>('/api/notices')
      .then((rows) => {
        setNotices(rows);
        if (rows.length > 0 && !selectedNotice) {
          setSelectedNotice(rows[0]);
        }
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadNotices();
  }, []);

  const handlePublish = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !body.trim()) return;
    setSaving(true);
    setMessage(null);
    try {
      const created = await apiFetch<SchoolNotice>('/api/notices', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          body: body.trim(),
          category,
          audience,
          notice_date: noticeDate,
        }),
      });
      setNotices((prev) => [created, ...prev]);
      setSelectedNotice(created);
      setTitle('');
      setBody('');
      setMessage({
        type: 'success',
        text: t(lang, 'নোটিশ প্রকাশিত হয়েছে! প্রিন্ট বা PDF করে শেয়ার করতে পারবেন।', 'Notice published! Ready to print or save as A4 circular.'),
      });
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof Error ? err.message : 'Failed to publish notice' });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await apiFetch(`/api/notices/${id}`, { method: 'DELETE' });
      setNotices((prev) => {
        const next = prev.filter((n) => n.id !== id);
        if (selectedNotice?.id === id) {
          setSelectedNotice(next[0] || null);
        }
        return next;
      });
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof Error ? err.message : 'Delete failed' });
    }
  };

  const activeCircular = selectedNotice || {
    id: 0,
    title: title || t(lang, 'স্কুলের জরুরি বিজ্ঞপ্তি / নোটিশ', 'Official School Notice & Circular'),
    body:
      body ||
      t(
        lang,
        'এতদ্বারা অত্র বিদ্যালয়ের সকল শিক্ষার্থী, অভিভাবক এবং শিক্ষকবৃন্দকে জানানো যাচ্ছে যে...',
        'All students, guardians, and faculty members of the institution are hereby informed that...'
      ),
    category,
    audience,
    notice_date: noticeDate,
    created_by: settings.principal_name || 'Headmaster',
    created_at: '',
  };

  return (
    <div className="space-y-6">
      <div className="no-print bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <Megaphone className="w-5 h-5 text-[#0D3440]" />
          <div>
            <h2 className="text-base font-bold text-slate-950">
              {t(lang, 'স্কুল নোটিশ বোর্ড ও সার্কুলার (A4)', 'School Notice Board & Official Circulars')}
            </h2>
            <p className="text-xs text-slate-500">
              {t(lang, 'যেকোনো ছুটি, পরীক্ষা বা অফিসিয়াল নোটিশ তৈরি করুন ও এ৪ পেজে প্রিন্ট/PDF করুন।', 'Publish school notices, holiday circulars, and print watermarked A4 notices.')}
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={printing}
          onClick={async () => {
            setPrinting(true);
            try {
              await handleSmartPrint(circularRef.current, `school_notice_${activeCircular.notice_date}.pdf`);
            } finally {
              setPrinting(false);
            }
          }}
          className="px-4 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-50 flex items-center gap-1.5"
        >
          <Printer className="w-3.5 h-3.5" />
          <span>{printing ? t(lang, 'তৈরি হচ্ছে...', 'Preparing...') : t(lang, 'নোটিশ প্রিন্ট / PDF', 'Print / Save A4')}</span>
        </button>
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
        <div className="no-print xl:col-span-5 space-y-5">
          <form onSubmit={handlePublish} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3.5">
            <h3 className="text-sm font-bold text-slate-950 border-b border-slate-100 pb-2.5 flex items-center gap-2">
              <Plus className="w-4 h-4 text-[#0D3440]" />
              <span>{t(lang, 'নতুন নোটিশ তৈরি করুন', 'Create New Notice')}</span>
            </h3>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {t(lang, 'নোটিশের শিরোনাম *', 'Notice Title *')}
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                placeholder={t(lang, 'যেমন: অ্যানুয়াল পরীক্ষার সময়সূচী ও ছুটির বিজ্ঞপ্তি', 'e.g. Annual Exam Notice / Holiday Circular')}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {t(lang, 'ধরন', 'Category')}
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as NoticeCategory)}
                  className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                >
                  <option value="general">{t(lang, 'সাধারণ', 'General')}</option>
                  <option value="exam">{t(lang, 'পরীক্ষা', 'Exam')}</option>
                  <option value="holiday">{t(lang, 'ছুটি', 'Holiday')}</option>
                  <option value="urgent">{t(lang, 'জরুরি', 'Urgent')}</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {t(lang, 'কাদের জন্য', 'Audience')}
                </label>
                <select
                  value={audience}
                  onChange={(e) => setAudience(e.target.value as NoticeAudience)}
                  className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                >
                  <option value="all">{t(lang, 'সকলের জন্য', 'All')}</option>
                  <option value="students">{t(lang, 'শিক্ষার্থী ও অভিভাবক', 'Students')}</option>
                  <option value="teachers">{t(lang, 'টিচার্স / স্টাফ', 'Teachers')}</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {t(lang, 'তারিখ', 'Date')}
                </label>
                <input
                  type="date"
                  value={noticeDate}
                  onChange={(e) => setNoticeDate(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {t(lang, 'বিস্তারিত বিবরণ *', 'Notice Details *')}
              </label>
              <textarea
                rows={5}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                required
                placeholder={t(lang, 'নোটিশের পূর্ণ বিবরণ লিখুন...', 'Write the full official notice text...')}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>

            <button
              type="submit"
              disabled={saving}
              className="w-full py-2.5 px-4 bg-[#0D3440] text-white text-xs font-semibold rounded-lg hover:bg-[#09242d] disabled:opacity-50"
            >
              {saving ? t(lang, 'প্রকাশ হচ্ছে...', 'Publishing...') : t(lang, 'নোটিশ প্রকাশ করুন', 'Publish Notice')}
            </button>
          </form>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <Bell className="w-4 h-4 text-[#0D3440]" />
                {t(lang, 'প্রকাশিত নোটিশসমূহ', 'Published Notices')} ({notices.length})
              </span>
            </div>
            <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
              {notices.map((n) => {
                const badge = CATEGORY_BADGES[n.category] || CATEGORY_BADGES.general;
                const active = selectedNotice?.id === n.id;
                return (
                  <div
                    key={n.id}
                    onClick={() => setSelectedNotice(n)}
                    className={`p-3.5 cursor-pointer flex items-start justify-between gap-3 transition-colors ${
                      active ? 'bg-slate-100/80' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2">
                        <span className={`px-2 py-0.5 text-[10px] font-semibold rounded border ${badge.cls}`}>
                          {lang === 'bn' ? badge.bn : badge.en}
                        </span>
                        <span className="text-[10px] font-mono text-slate-500">{n.notice_date}</span>
                      </div>
                      <p className="text-xs font-bold text-slate-900 truncate">{n.title}</p>
                      <p className="text-[11px] text-slate-600 line-clamp-2">{n.body}</p>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDelete(n.id);
                      }}
                      className="p-1.5 text-red-600 hover:bg-red-50 rounded shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
              {notices.length === 0 && (
                <p className="p-6 text-center text-xs text-slate-400">
                  {t(lang, 'এখনো কোনো নোটিশ প্রকাশ হয়নি।', 'No notices published yet.')}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Printable A4 Official Circular */}
        <div className="xl:col-span-7 overflow-x-auto">
          <div ref={circularRef} className="a4-sheet border border-slate-200 mx-auto p-10 bg-white relative flex flex-col justify-between min-h-[297mm]">
            {settings.logo_url && (
              <div aria-hidden="true" className="pointer-events-none select-none absolute inset-0 flex items-center justify-center">
                <img
                  src={settings.logo_url}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="w-72 h-72 object-contain opacity-[0.08]"
                />
              </div>
            )}

            <div className="relative z-10 space-y-8">
              <SchoolHeaderBlock
                settings={settings}
                documentTitle={t(lang, 'অফিসিয়াল বিজ্ঞপ্তি / নোটিশ (OFFICIAL NOTICE)', 'OFFICIAL SCHOOL NOTICE')}
              />

              <div className="flex items-center justify-between text-xs font-mono border-b border-slate-200 pb-3">
                <span>Ref: NTC/{activeCircular.notice_date.replace(/-/g, '')}/{activeCircular.id || '01'}</span>
                <span>Date: {activeCircular.notice_date}</span>
              </div>

              <div className="text-center py-2">
                <h3 className="text-xl font-bold text-slate-950 underline underline-offset-4">
                  {activeCircular.title}
                </h3>
              </div>

              <div className="text-sm leading-8 text-slate-800 whitespace-pre-wrap min-h-[240px]">
                {activeCircular.body}
              </div>
            </div>

            <div className="relative z-10 pt-6 flex items-end justify-between text-xs text-slate-700">
              <div>
                <p className="font-mono text-[11px] text-slate-500">{settings.address}</p>
                <p className="font-mono text-[11px] text-slate-500">{settings.phone} · {settings.email}</p>
              </div>
              <div className="text-center w-52">
                <div className="h-12 flex items-end justify-center pb-1">
                  {settings.headmaster_signature_url && (
                    <img
                      src={settings.headmaster_signature_url}
                      alt="Headmaster Signature"
                      className="max-h-11 max-w-[140px] object-contain mix-blend-multiply"
                    />
                  )}
                </div>
                <div className="border-t border-slate-500 pt-1.5 font-semibold text-slate-900">
                  {settings.principal_name || 'Headmaster'}
                </div>
                <p className="text-[11px] text-slate-500">{t(lang, 'হেডমাস্টার / প্রধান শিক্ষক', 'Headmaster / Head of Institution')}</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
