import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Award,
  BookOpen,
  CalendarCheck,
  CalendarDays,
  ClipboardCheck,
  CreditCard,
  FileSpreadsheet,
  GraduationCap,
  IdCard,
  Megaphone,
  QrCode,
  Receipt,
  UserPlus,
  Users,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { CLASS_LABELS_BN, t } from '../i18n';
import type { AuthUser, Language, NavTab, SchoolNotice, SchoolSettings } from '../types';

interface DashboardStats {
  totalStudents: number;
  totalTeachers: number;
  totalSubjects: number;
  totalFees: number;
  myMarksCount?: number;
  classDistribution: Array<{ class_name: string; count: number }>;
  recentStudents?: Array<{
    id: number;
    student_code: string;
    roll_no: string;
    name: string;
    class_name: string;
    admission_date: string;
  }>;
  recentReceipts?: Array<{
    id: number;
    receipt_no: string;
    fee_month: string;
    total_amount: number;
    payment_date: string;
    student_name: string;
    class_name: string;
    roll_no: string;
  }>;
}

interface DashboardOverviewProps {
  user: AuthUser;
  settings: SchoolSettings;
  lang: Language;
  onNavigate: (tab: NavTab) => void;
}

export default function DashboardOverview({
  user,
  settings,
  lang,
  onNavigate,
}: DashboardOverviewProps) {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [notices, setNotices] = useState<SchoolNotice[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiFetch<DashboardStats>('/api/dashboard/stats').catch(() => null),
      apiFetch<SchoolNotice[]>('/api/notices').catch(() => []),
    ])
      .then(([statsData, noticeRows]) => {
        if (!active) return;
        if (statsData) setStats(statsData);
        if (Array.isArray(noticeRows)) setNotices(noticeRows.slice(0, 3));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const quickActions: Array<{
    tab: NavTab;
    titleBn: string;
    titleEn: string;
    descBn: string;
    descEn: string;
    icon: typeof UserPlus;
    roles: string[];
  }> = [
    {
      tab: 'admission',
      titleBn: 'নতুন ছাত্র ভর্তি ফর্ম',
      titleEn: 'New Student Admission',
      descBn: 'এ৪ ফর্ম প্রিন্ট ও এক্সেল ইমপোর্ট/এক্সপোর্ট',
      descEn: 'A4 watermarked form & Excel import/export',
      icon: UserPlus,
      roles: ['admin'],
    },
    {
      tab: 'students',
      titleBn: 'শিক্ষার্থী তালিকা ও প্রমোশন',
      titleEn: 'Student Directory & Promotion',
      descBn: 'শিক্ষার্থী যোগ, এডিট, সার্চ ও ক্লাস প্রমোশন',
      descEn: 'Add, edit, search students & bulk class promotion',
      icon: Users,
      roles: ['admin', 'teacher'],
    },
    {
      tab: 'attendance',
      titleBn: 'দৈনিক হাজিরা খাতা',
      titleEn: 'Daily Attendance Register',
      descBn: 'দৈনিক উপস্থিতি মার্কিং, মাসিক রিপোর্ট ও প্রিন্ট',
      descEn: 'Daily roll call, monthly percentage & A4 print',
      icon: CalendarCheck,
      roles: ['admin'],
    },
    {
      tab: 'marks',
      titleBn: 'পরীক্ষার মার্কস এন্ট্রি',
      titleEn: 'Exam Marks Entry',
      descBn: 'ফার্স্ট টার্ম (৫০), সেকেন্ড টার্ম (৫০), অ্যানুয়াল (১০০)',
      descEn: 'First Term (50), Second Term (50), Annual (100)',
      icon: FileSpreadsheet,
      roles: ['admin', 'teacher'],
    },
    {
      tab: 'fees',
      titleBn: 'ফি পেমেন্ট রিসিপ্ট',
      titleEn: 'Fee Payment Receipt',
      descBn: 'রোল অনুযায়ী অটো রিসিপ্ট ও বকেয়া ব্যবস্থাপনা',
      descEn: 'Roll-based fee receipts & due tracking',
      icon: Receipt,
      roles: ['admin', 'student'],
    },
    {
      tab: 'marksheet',
      titleBn: 'অটো মার্কশিট জেনারেট',
      titleEn: 'Auto Marksheet',
      descBn: 'প্রফেশনাল এ৪ মার্কশিট প্রিন্ট ও পিডিএফ',
      descEn: 'Professional A4 academic marksheet',
      icon: GraduationCap,
      roles: ['admin', 'teacher', 'student'],
    },
    {
      tab: 'admit',
      titleBn: 'অ্যাডমিট কার্ড ও হল টিকিট',
      titleEn: 'Admit Card & Hall Ticket',
      descBn: 'এ৪ অ্যাডমিট কার্ড ও ৩×২ ইঞ্চি কিউআর হল টিকিট প্রিন্ট',
      descEn: 'A4 official admit cards & 3×2 inch QR hall tickets',
      icon: ClipboardCheck,
      roles: ['admin', 'teacher', 'student'],
    },
    {
      tab: 'qrscanner',
      titleBn: 'কিউআর হল টিকিট স্ক্যানার',
      titleEn: 'QR Hall Ticket Scanner',
      descBn: 'ক্যামেরা ও ফটো দিয়ে হল টিকিট ও ভর্তি ফর্ম যাচাই',
      descEn: 'Verify student hall tickets & admission QR live',
      icon: QrCode,
      roles: ['admin', 'teacher'],
    },
    {
      tab: 'idcard',
      titleBn: 'কিউআর স্টুডেন্ট আই কার্ড',
      titleEn: 'QR Student ID Card',
      descBn: 'ঠিকানা ও ফোনসহ কিউআর কোড আইডি কার্ড',
      descEn: 'Auto-generated ID card with address QR code',
      icon: IdCard,
      roles: ['admin', 'teacher', 'student'],
    },
    {
      tab: 'certificates',
      titleBn: 'স্কুল সার্টিফিকেট (TC)',
      titleEn: 'School Certificates (TC)',
      descBn: 'ট্রান্সফার, বোনাফাইড ও চারিত্রিক সনদপত্র প্রিন্ট',
      descEn: 'Transfer, Bonafide & Character certificates with QR',
      icon: Award,
      roles: ['admin'],
    },
    {
      tab: 'notices',
      titleBn: 'স্কুল নোটিশ বোর্ড',
      titleEn: 'Notice Board & Circulars',
      descBn: 'অফিশিয়াল নোটিশ প্রকাশ ও এ৪ সার্কুলার প্রিন্ট',
      descEn: 'Publish school notices & print official A4 circulars',
      icon: Megaphone,
      roles: ['admin'],
    },
    {
      tab: 'routine',
      titleBn: 'ক্লাস রুটিন',
      titleEn: 'Class Routine',
      descBn: 'সাপ্তাহিক ক্লাস সময়সূচী ও শিক্ষক তালিকা',
      descEn: 'Weekly class timetable and faculty schedule',
      icon: CalendarDays,
      roles: ['admin', 'teacher', 'student'],
    },
    {
      tab: 'sheets',
      titleBn: 'গুগল শিটস সিঙ্ক',
      titleEn: 'Google Sheets Sync',
      descBn: 'Google Drive শিট তৈরি, ডেটা সিঙ্ক ও ইমপোর্ট',
      descEn: 'Create, inspect & sync school records with Google Sheets',
      icon: FileSpreadsheet,
      roles: ['admin', 'teacher'],
    },
  ];

  const allowedQuickActions = quickActions.filter((a) => a.roles.includes(user.role));

  return (
    <div className="space-y-6">
      {/* Institutional Banner */}
      <div className="bg-[#0D3440] text-white rounded-2xl p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6 border border-[#0D3440]">
        <div className="flex items-center gap-5 min-w-0">
          <div className="w-16 h-16 rounded-xl bg-white p-1.5 shrink-0 flex items-center justify-center overflow-hidden shadow-sm">
            {settings.logo_url && (
              <img
                src={settings.logo_url}
                alt={settings.school_name}
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain"
              />
            )}
          </div>
          <div className="min-w-0">
            <p className="text-xs text-teal-100/85 font-medium">
              {t(lang, 'স্বাগতম', 'Welcome')} · {user.name} · {user.code}
            </p>
            <h2 className="text-2xl sm:text-3xl font-bold text-white mt-1 leading-tight tracking-tight [text-wrap:balance]">
              {settings.school_name}
            </h2>
            <p className="text-xs text-teal-100/80 mt-1.5 tabular-nums truncate">
              {settings.address} · {settings.phone}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {user.role === 'admin' && (
            <button
              type="button"
              onClick={() => onNavigate('admission')}
              className="px-5 py-2.5 bg-white hover:bg-slate-100 text-[#0D3440] rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t(lang, '+ নতুন শিক্ষার্থী ভর্তি', '+ New Admission')}
            </button>
          )}
          {user.role === 'teacher' && (
            <button
              type="button"
              onClick={() => onNavigate('marks')}
              className="px-5 py-2.5 bg-white hover:bg-slate-100 text-[#0D3440] rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t(lang, 'মার্কস এন্ট্রি করুন', 'Enter Marks')}
            </button>
          )}
          {user.role === 'student' && (
            <button
              type="button"
              onClick={() => onNavigate('marksheet')}
              className="px-5 py-2.5 bg-white hover:bg-slate-100 text-[#0D3440] rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t(lang, 'আমার মার্কশিট', 'My Marksheet')}
            </button>
          )}
        </div>
      </div>

      {/* 4-Column Metric Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-600">
              {t(lang, 'মোট শিক্ষার্থী', 'Total Students')}
            </span>
            <div className="w-8 h-8 rounded-lg bg-[#0D3440]/8 text-[#0D3440] flex items-center justify-center">
              <Users className="w-4 h-4" />
            </div>
          </div>
          <p className="text-3xl font-bold text-slate-950 mt-3 tabular-nums">
            {loading ? '—' : stats?.totalStudents ?? 0}
          </p>
          <p className="text-xs text-slate-500 mt-1">{t(lang, 'নার্সারি থেকে অষ্টম শ্রেণি', 'Nursery to Class 8')}</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-600">
              {t(lang, 'মোট শিক্ষক', 'Total Teachers')}
            </span>
            <div className="w-8 h-8 rounded-lg bg-teal-50 text-teal-800 flex items-center justify-center">
              <GraduationCap className="w-4 h-4" />
            </div>
          </div>
          <p className="text-3xl font-bold text-slate-950 mt-3 tabular-nums">
            {loading ? '—' : stats?.totalTeachers ?? 0}
          </p>
          <p className="text-xs text-slate-500 mt-1">{t(lang, 'নিয়োগপ্রাপ্ত শিক্ষকমণ্ডলী', 'Appointed faculty staff')}</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-600">
              {t(lang, 'সাবজেক্ট সংখ্যা', 'Active Subjects')}
            </span>
            <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-800 flex items-center justify-center">
              <BookOpen className="w-4 h-4" />
            </div>
          </div>
          <p className="text-3xl font-bold text-slate-950 mt-3 tabular-nums">
            {loading ? '—' : stats?.totalSubjects ?? 0}
          </p>
          <p className="text-xs text-slate-500 mt-1">{t(lang, 'পরীক্ষা ও রুটিনে সংযুক্ত', 'Configured for exams & routine')}</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-600">
              {user.role === 'student'
                ? t(lang, 'পরিশোধিত ফি', 'Fees Paid')
                : t(lang, 'মোট ফি আদায়', 'Total Fees Collected')}
            </span>
            <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-800 flex items-center justify-center">
              <CreditCard className="w-4 h-4" />
            </div>
          </div>
          <p className="text-3xl font-bold text-slate-950 mt-3 tabular-nums">
            {loading ? '—' : `₹${(stats?.totalFees ?? 0).toLocaleString('en-IN')}`}
          </p>
          <p className="text-xs text-slate-500 mt-1">{t(lang, 'সকল রিসিপ্ট অনুযায়ী', 'Across recorded receipts')}</p>
        </div>
      </div>

      {/* Quick Module Shortcuts */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            {t(lang, 'সকল কার্যক্রম ও মডিউল', 'Quick Modules')}
          </h3>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {allowedQuickActions.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.tab}
                type="button"
                onClick={() => onNavigate(item.tab)}
                className="text-left bg-white border border-slate-200 rounded-xl p-5 hover:border-[#0D3440]/45 hover:shadow-sm transition-all group flex items-start justify-between gap-4 cursor-pointer"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-[#0D3440]/8 text-[#0D3440] flex items-center justify-center group-hover:bg-[#0D3440] group-hover:text-white transition-colors">
                    <Icon className="w-4 h-4" />
                  </div>
                  <h4 className="text-base font-bold text-slate-950 pt-1 truncate">
                    {lang === 'bn' ? item.titleBn : item.titleEn}
                  </h4>
                  <p className="text-xs text-slate-500 leading-relaxed">
                    {lang === 'bn' ? item.descBn : item.descEn}
                  </p>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-300 group-hover:text-[#0D3440] shrink-0 mt-1 transition-colors" />
              </button>
            );
          })}
        </div>
      </div>

      {/* Latest Notices Preview (Admin) */}
      {user.role === 'admin' && notices.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Megaphone className="w-4 h-4 text-[#0D3440]" />
              <h3 className="text-sm font-bold text-slate-950">
                {t(lang, 'সাম্প্রতিক স্কুল নোটিশ', 'Latest School Notices')}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('notices')}
              className="text-xs font-semibold text-[#0D3440] hover:underline whitespace-nowrap"
            >
              {t(lang, 'নোটিশ বোর্ড খুলুন', 'Open Notice Board')}
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {notices.map((n) => (
              <div key={n.id} className="px-5 py-3 flex items-center justify-between gap-4 text-xs">
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900 truncate">{n.title}</p>
                  <p className="text-slate-500 truncate mt-0.5">{n.body}</p>
                </div>
                <span className="font-mono text-[11px] text-slate-500 shrink-0 tabular-nums">
                  {n.notice_date}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Data Tables Row (Admin / Teacher) */}
      {user.role !== 'student' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-950">
                {t(lang, 'সাম্প্রতিক ভর্তি তালিকা', 'Recent Admissions')}
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('students')}
                className="text-xs font-semibold text-[#0D3440] hover:underline whitespace-nowrap"
              >
                {t(lang, 'সব দেখুন', 'View all')}
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <th className="py-2.5 px-4 font-semibold">{t(lang, 'আইডি', 'ID')}</th>
                    <th className="py-2.5 px-4 font-semibold">{t(lang, 'নাম', 'Student')}</th>
                    <th className="py-2.5 px-4 font-semibold">{t(lang, 'শ্রেণি', 'Class')}</th>
                    <th className="py-2.5 px-4 font-semibold text-right">{t(lang, 'রোল', 'Roll')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {stats?.recentStudents && stats.recentStudents.length > 0 ? (
                    stats.recentStudents.map((stu) => (
                      <tr key={stu.id} className="hover:bg-slate-50/80">
                        <td className="py-2.5 px-4 font-mono text-[#0D3440] tabular-nums">{stu.student_code}</td>
                        <td className="py-2.5 px-4 font-semibold text-slate-900">{stu.name}</td>
                        <td className="py-2.5 px-4 text-slate-600">
                          {lang === 'bn' ? CLASS_LABELS_BN[stu.class_name] || stu.class_name : stu.class_name}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-900">{stu.roll_no}</td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-slate-400">
                        {t(lang, 'কোনো শিক্ষার্থী নেই', 'No students recorded yet')}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-950">
                {t(lang, 'সাম্প্রতিক ফি রিসিপ্ট', 'Recent Fee Receipts')}
              </h3>
              {user.role === 'admin' && (
                <button
                  type="button"
                  onClick={() => onNavigate('fees')}
                  className="text-xs font-semibold text-[#0D3440] hover:underline whitespace-nowrap"
                >
                  {t(lang, 'ফি ম্যানেজার', 'Manage fees')}
                </button>
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <th className="py-2.5 px-4 font-semibold">{t(lang, 'রিসিপ্ট নং', 'Receipt No')}</th>
                    <th className="py-2.5 px-4 font-semibold">{t(lang, 'শিক্ষার্থী', 'Student')}</th>
                    <th className="py-2.5 px-4 font-semibold">{t(lang, 'মাস', 'Month')}</th>
                    <th className="py-2.5 px-4 font-semibold text-right">{t(lang, 'পরিমাণ', 'Amount')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {stats?.recentReceipts && stats.recentReceipts.length > 0 ? (
                    stats.recentReceipts.map((rcp) => (
                      <tr key={rcp.id} className="hover:bg-slate-50/80">
                        <td className="py-2.5 px-4 font-mono text-[#0D3440] tabular-nums">{rcp.receipt_no}</td>
                        <td className="py-2.5 px-4 font-semibold text-slate-900">{rcp.student_name}</td>
                        <td className="py-2.5 px-4 text-slate-600">{rcp.fee_month}</td>
                        <td className="py-2.5 px-4 text-right font-mono font-bold text-slate-950 tabular-nums">
                          ₹{rcp.total_amount.toLocaleString('en-IN')}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-slate-400">
                        {t(lang, 'এখনো কোনো ফি রিসিপ্ট কাটা হয়নি', 'No fee receipts issued yet')}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
