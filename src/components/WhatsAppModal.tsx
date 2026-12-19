import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, MessageCircle, Send, X } from 'lucide-react';
import { buildWhatsAppUrl, normalizeWhatsAppPhone } from '../lib/whatsapp';
import { t } from '../i18n';
import type { Language } from '../types';

export interface WhatsAppRecipient {
  type: 'student' | 'teacher';
  name: string;
  phone: string;
  subtitle: string;
  schoolName: string;
  feeDue?: number;
  code?: string;
}

interface WhatsAppModalProps {
  recipient: WhatsAppRecipient | null;
  lang: Language;
  onClose: () => void;
}

interface TemplateOption {
  id: string;
  labelBn: string;
  labelEn: string;
  buildText: (r: WhatsAppRecipient) => string;
}

const STUDENT_TEMPLATES: TemplateOption[] = [
  {
    id: 'issue',
    labelBn: 'সমস্যা / অভিযোগ',
    labelEn: 'Issue / Problem',
    buildText: (r) =>
      `Assalamu Alaikum / Hello,\n\nSchool: ${r.schoolName}\nStudent: ${r.name} (${r.subtitle})\n\nWe need to inform you about an important issue regarding your child:\n[Write issue details here]\n\nPlease contact the school office as soon as possible.\nThank you.`,
  },
  {
    id: 'fee_due',
    labelBn: 'বেতন বকেয়া',
    labelEn: 'Fee Due Reminder',
    buildText: (r) =>
      `Assalamu Alaikum / Hello,\n\nSchool: ${r.schoolName}\nStudent: ${r.name} (${r.subtitle})\n\nPending Fee Due: ₹${(r.feeDue || 0).toLocaleString('en-IN')}\n\nPlease clear the pending fees at the earliest to keep Admit Card and Marksheet active.\nThank you.`,
  },
  {
    id: 'absent',
    labelBn: 'অনুপস্থিতি বার্তা',
    labelEn: 'Absent Alert',
    buildText: (r) =>
      `Assalamu Alaikum / Hello,\n\nSchool: ${r.schoolName}\nStudent: ${r.name} (${r.subtitle})\n\nYour child was absent from school today. Please inform the class teacher about the reason.\nThank you.`,
  },
  {
    id: 'exam',
    labelBn: 'পরীক্ষা / অ্যাডমিট',
    labelEn: 'Exam / Admit Notice',
    buildText: (r) =>
      `Assalamu Alaikum / Hello,\n\nSchool: ${r.schoolName}\nStudent: ${r.name} (${r.subtitle})\n\nPlease note that the upcoming examination programme and Admit Card are ready. Contact the school office if needed.\nThank you.`,
  },
];

const TEACHER_TEMPLATES: TemplateOption[] = [
  {
    id: 'issue',
    labelBn: 'সমস্যা / জরুরি বার্তা',
    labelEn: 'Issue / Urgent Note',
    buildText: (r) =>
      `Assalamu Alaikum / Hello ${r.name},\n\nSchool: ${r.schoolName}\nTeacher ID: ${r.code || r.subtitle}\n\nImportant update / issue:\n[Write details here]\n\nPlease respond or meet at the office.\nThank you.`,
  },
  {
    id: 'class',
    labelBn: 'ক্লাস / রুটিন',
    labelEn: 'Class / Schedule',
    buildText: (r) =>
      `Assalamu Alaikum / Hello ${r.name},\n\nSchool: ${r.schoolName}\n\nPlease note there is an update regarding your class routine / exam duty. Kindly check the portal or contact the office.\nThank you.`,
  },
  {
    id: 'marks',
    labelBn: 'মার্কস এন্ট্রি',
    labelEn: 'Marks Entry Reminder',
    buildText: (r) =>
      `Assalamu Alaikum / Hello ${r.name},\n\nSchool: ${r.schoolName}\n\nReminder: Please complete and verify the exam marks entry for your assigned subjects on the school portal.\nThank you.`,
  },
  {
    id: 'meeting',
    labelBn: 'মিটিং নোটিশ',
    labelEn: 'Meeting Notice',
    buildText: (r) =>
      `Assalamu Alaikum / Hello ${r.name},\n\nSchool: ${r.schoolName}\n\nThere will be a faculty meeting at the school office. Please attend on time.\nThank you.`,
  },
];

export default function WhatsAppModal({ recipient, lang, onClose }: WhatsAppModalProps) {
  const [phone, setPhone] = useState('');
  const [message, setMessage] = useState('');
  const [activeTemplate, setActiveTemplate] = useState('issue');
  const [copied, setCopied] = useState(false);

  const templates = useMemo(() => {
    if (!recipient) return [];
    return recipient.type === 'teacher' ? TEACHER_TEMPLATES : STUDENT_TEMPLATES;
  }, [recipient]);

  useEffect(() => {
    if (!recipient) return;
    setPhone(recipient.phone || '');
    const list = recipient.type === 'teacher' ? TEACHER_TEMPLATES : STUDENT_TEMPLATES;
    setActiveTemplate(list[0].id);
    setMessage(list[0].buildText(recipient));
    setCopied(false);
  }, [recipient]);

  if (!recipient) return null;

  const normalizedPhone = normalizeWhatsAppPhone(phone);
  const waUrl = buildWhatsAppUrl(phone, message);
  const canSend = Boolean(waUrl && message.trim());

  return (
    <div className="no-print fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-[1px] flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-lg shadow-xl overflow-hidden">
        <div className="px-5 py-3.5 bg-[#075E54] text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <MessageCircle className="w-5 h-5 shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm font-bold truncate">
                {t(lang, 'হোয়াটসঅ্যাপে বার্তা পাঠান', 'Send Message on WhatsApp')}
              </h3>
              <p className="text-[11px] text-emerald-100 truncate">
                {recipient.name} · {recipient.subtitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/10 shrink-0"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {t(lang, 'হোয়াটসঅ্যাপ মোবাইল নাম্বার', 'WhatsApp Mobile Number')}
            </label>
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 9830012345"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
            />
            {phone && normalizedPhone && (
              <p className="mt-1 text-[10px] font-mono text-slate-500">
                WhatsApp ID: +{normalizedPhone}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700">
              {t(lang, 'কুইক টেমপ্লেট বেছে নিন', 'Quick Message Templates')}
            </label>
            <div className="flex flex-wrap gap-1.5">
              {templates.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => {
                    setActiveTemplate(tpl.id);
                    setMessage(tpl.buildText(recipient));
                  }}
                  className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border transition-colors ${
                    activeTemplate === tpl.id
                      ? 'bg-emerald-50 border-emerald-400 text-emerald-900'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {lang === 'bn' ? tpl.labelBn : tpl.labelEn}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {t(lang, 'বার্তা / সমস্যার বিবরণ লিখুন', 'Message / Issue Details')}
            </label>
            <textarea
              rows={6}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={t(
                lang,
                'এখানে আপনার বার্তা বা সমস্যার বিবরণ লিখুন...',
                'Type your message or issue details here...'
              )}
              className="w-full px-3 py-2 text-xs leading-relaxed border border-slate-200 rounded-lg"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => {
                navigator.clipboard
                  ?.writeText(message)
                  .then(() => {
                    setCopied(true);
                    window.setTimeout(() => setCopied(false), 2000);
                  })
                  .catch(() => {});
              }}
              className="px-3.5 py-2 text-xs font-semibold border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 flex items-center gap-1.5"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? t(lang, 'কপি হয়েছে', 'Copied') : t(lang, 'কপি করুন', 'Copy Text')}</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 text-xs font-medium border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50"
              >
                {t(lang, 'বন্ধ করুন', 'Close')}
              </button>

              {canSend ? (
                <a
                  href={waUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2 text-xs font-bold bg-[#16A34A] text-white rounded-lg hover:bg-[#15803D] flex items-center gap-1.5"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{t(lang, 'হোয়াটসঅ্যাপে পাঠান', 'Send on WhatsApp')}</span>
                </a>
              ) : (
                <span className="px-4 py-2 text-xs font-bold bg-slate-200 text-slate-500 rounded-lg flex items-center gap-1.5 cursor-not-allowed">
                  <Send className="w-3.5 h-3.5" />
                  <span>{t(lang, 'নাম্বার দিন', 'Enter Phone')}</span>
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
