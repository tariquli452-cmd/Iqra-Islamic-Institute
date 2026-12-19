import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Download,
  Edit3,
  FileText,
  MessageCircle,
  Printer,
  Save,
  Trash2,
  Upload,
  User,
  UserPlus,
  X,
} from 'lucide-react';
import { apiFetch, compressImageFile } from '../lib/api';
import { exportRowsToExcel, readRowsFromExcel } from '../lib/excel';
import { handleSmartPrint } from '../lib/printPdf';
import { t } from '../i18n';
import type { Language, SchoolSettings, Teacher } from '../types';
import SchoolHeaderBlock from './SchoolHeaderBlock';
import WhatsAppModal, { type WhatsAppRecipient } from './WhatsAppModal';

interface TeacherModuleProps {
  settings: SchoolSettings;
  teachers: Teacher[];
  lang: Language;
  onRefreshTeachers: () => Promise<void>;
}

export default function TeacherModule({
  settings,
  teachers,
  lang,
  onRefreshTeachers,
}: TeacherModuleProps) {
  const excelInputRef = useRef<HTMLInputElement>(null);
  const letterSheetRef = useRef<HTMLDivElement>(null);
  const [subView, setSubView] = useState<'list' | 'appoint' | 'letter'>('list');

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [qualification, setQualification] = useState('');
  const [studiedSubject, setStudiedSubject] = useState('');
  const [highestEducation, setHighestEducation] = useState('');
  const [experience, setExperience] = useState('');
  const [designation, setDesignation] = useState('Assistant Teacher');
  const [joiningDate, setJoiningDate] = useState(new Date().toISOString().slice(0, 10));
  const [salary, setSalary] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [password, setPassword] = useState('');

  const [selectedTeacher, setSelectedTeacher] = useState<Teacher | null>(teachers[0] || null);
  const [editing, setEditing] = useState<Teacher | null>(null);
  const [editPassword, setEditPassword] = useState('');
  const [waRecipient, setWaRecipient] = useState<WhatsAppRecipient | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const handlePhotoUpload = async (e: ChangeEvent<HTMLInputElement>, forEdit = false) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file, 360);
      if (forEdit && editing) {
        setEditing({ ...editing, photo_url: dataUrl });
      } else {
        setPhotoUrl(dataUrl);
      }
    } catch {
      setMessage({ type: 'error', text: t(lang, 'ছবি আপলোড ব্যর্থ হয়েছে।', 'Photo upload failed.') });
    }
  };

  const handleAppointSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      const created = await apiFetch<Teacher>('/api/teachers', {
        method: 'POST',
        body: JSON.stringify({
          name,
          phone,
          email,
          address,
          qualification,
          studied_subject: studiedSubject,
          highest_education: highestEducation,
          experience,
          designation,
          joining_date: joiningDate,
          salary,
          photo_url: photoUrl,
          password,
        }),
      });
      setSelectedTeacher(created);
      setSubView('letter');
      setMessage({
        type: 'success',
        text: t(
          lang,
          `টিচার নিয়োগ সম্পন্ন হয়েছে! আইডি: ${created.teacher_code}`,
          `Teacher appointed! Teacher ID: ${created.teacher_code}`
        ),
      });
      await onRefreshTeachers();
      setName('');
      setPhone('');
      setEmail('');
      setAddress('');
      setQualification('');
      setStudiedSubject('');
      setHighestEducation('');
      setExperience('');
      setSalary('');
      setPhotoUrl('');
      setPassword('');
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof Error ? err.message : 'Failed to appoint teacher' });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    try {
      await apiFetch(`/api/teachers/${editing.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          ...editing,
          password: editPassword,
        }),
      });
      setEditing(null);
      setEditPassword('');
      setMessage({ type: 'success', text: t(lang, 'টিচারের তথ্য আপডেট হয়েছে।', 'Teacher updated successfully.') });
      await onRefreshTeachers();
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof Error ? err.message : 'Update failed' });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (teacher: Teacher) => {
    try {
      await apiFetch(`/api/teachers/${teacher.id}`, { method: 'DELETE' });
      setMessage({ type: 'success', text: t(lang, `${teacher.name} ডিলিট করা হয়েছে।`, `Deleted ${teacher.name}.`) });
      await onRefreshTeachers();
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof Error ? err.message : 'Delete failed' });
    }
  };

  const handleExportExcel = () => {
    const rows = teachers.map((tc) => ({
      'Teacher ID': tc.teacher_code,
      'Teacher Name': tc.name,
      Designation: tc.designation,
      Phone: tc.phone,
      Email: tc.email,
      Qualification: tc.qualification,
      'Studied Subject': tc.studied_subject,
      'Highest Education': tc.highest_education,
      Experience: tc.experience,
      'Joining Date': tc.joining_date,
      Salary: tc.salary,
      Address: tc.address,
    }));
    exportRowsToExcel(rows, `teachers_list_${new Date().toISOString().slice(0, 10)}.xlsx`, 'Teachers');
  };

  const handleImportExcel = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const rows = await readRowsFromExcel(file);
      const res = await apiFetch<{ imported: number }>('/api/teachers/import', {
        method: 'POST',
        body: JSON.stringify({ rows }),
      });
      setMessage({
        type: 'success',
        text: t(lang, `${res.imported} জন টিচারের তথ্য ইমপোর্ট হয়েছে।`, `Imported ${res.imported} teachers.`),
      });
      await onRefreshTeachers();
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof Error ? err.message : 'Import failed' });
    } finally {
      if (excelInputRef.current) excelInputRef.current.value = '';
    }
  };

  const letterTeacher = selectedTeacher || teachers[0] || null;

  return (
    <div className="space-y-5">
      {/* Sub-navigation & Excel Toolbar */}
      <div className="no-print bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setSubView('list')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subView === 'list' ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t(lang, 'টিচার লিস্ট ও এডিট', 'Teacher List')}
          </button>
          <button
            type="button"
            onClick={() => setSubView('appoint')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subView === 'appoint' ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t(lang, '+ টিচার নিয়োগ ফর্ম', '+ Appoint Teacher')}
          </button>
          <button
            type="button"
            onClick={() => setSubView('letter')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subView === 'letter' ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t(lang, 'অ্যাপয়েন্টমেন্ট লেটার প্রিন্ট', 'Appointment Letter')}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative inline-flex">
            <button
              type="button"
              className="px-3.5 py-2 text-xs font-medium border border-slate-200 bg-white text-slate-700 rounded-lg hover:bg-slate-50 flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{t(lang, 'ইমপোর্ট এক্সেল', 'Import Excel')}</span>
            </button>
            <input
              ref={excelInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleImportExcel}
              title={t(lang, 'এক্সেল ফাইল বেছে নিন', 'Choose Excel file')}
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
            />
          </div>
          <button
            type="button"
            onClick={handleExportExcel}
            className="px-3.5 py-2 text-xs font-medium border border-slate-200 bg-white text-slate-700 rounded-lg hover:bg-slate-50 flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{t(lang, 'এক্সেলে সেভ', 'Export Excel')}</span>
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

      {/* Teacher Directory Table */}
      {subView === 'list' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-600">
                  <th className="py-3 px-4 font-semibold">{t(lang, 'শিক্ষক', 'Teacher')}</th>
                  <th className="py-3 px-4 font-semibold">{t(lang, 'যোগ্যতা ও শিক্ষাগত স্তর', 'Qualification & Level')}</th>
                  <th className="py-3 px-4 font-semibold">{t(lang, 'পঠিত বিষয়', 'Studied Subject')}</th>
                  <th className="py-3 px-4 font-semibold">{t(lang, 'অভিজ্ঞতা', 'Experience')}</th>
                  <th className="py-3 px-4 font-semibold">{t(lang, 'যোগাযোগ', 'Contact')}</th>
                  <th className="py-3 px-4 font-semibold text-right">{t(lang, 'অ্যাকশন', 'Actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {teachers.length > 0 ? (
                  teachers.map((tc) => (
                    <tr key={tc.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-lg border border-slate-200 bg-slate-100 overflow-hidden flex items-center justify-center shrink-0">
                            {tc.photo_url ? (
                              <img
                                src={tc.photo_url}
                                alt={tc.name}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <User className="w-4 h-4 text-slate-400" />
                            )}
                          </div>
                          <div>
                            <p className="font-semibold text-slate-950">{tc.name}</p>
                            <p className="font-mono text-[11px] text-slate-500 tabular-nums">
                              {tc.teacher_code} · {tc.designation}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-medium text-slate-900">{tc.qualification}</p>
                        <p className="text-slate-500">{tc.highest_education}</p>
                      </td>
                      <td className="py-3 px-4 text-slate-800">{tc.studied_subject}</td>
                      <td className="py-3 px-4 text-slate-700">{tc.experience}</td>
                      <td className="py-3 px-4 tabular-nums">
                        <p className="font-mono text-slate-900">{tc.phone}</p>
                        <p className="text-slate-500 font-sans text-[11px]">{tc.email || '—'}</p>
                        <p className="text-[10px] font-mono text-slate-400">
                          {tc.has_password ? t(lang, 'পাসওয়ার্ড সেট আছে', 'Password Set') : t(lang, 'পাসওয়ার্ড নেই', 'No Password')}
                        </p>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            title={t(lang, 'এডিট করুন', 'Edit')}
                            onClick={() => {
                              setEditing(tc);
                              setEditPassword('');
                            }}
                            className="p-1.5 rounded-md border border-slate-200 text-slate-700 hover:bg-slate-100"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            title={t(lang, 'অ্যাপয়েন্টমেন্ট লেটার', 'Appointment Letter')}
                            onClick={() => {
                              setSelectedTeacher(tc);
                              setSubView('letter');
                            }}
                            className="p-1.5 rounded-md border border-slate-200 text-slate-700 hover:bg-slate-100"
                          >
                            <FileText className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            title={t(lang, 'হোয়াটসঅ্যাপে বার্তা / সমস্যা পাঠান', 'Send WhatsApp Message / Issue')}
                            onClick={() =>
                              setWaRecipient({
                                type: 'teacher',
                                name: tc.name,
                                phone: tc.phone || '',
                                subtitle: `${tc.designation} · ${tc.teacher_code}`,
                                schoolName: settings.school_name,
                                code: tc.teacher_code,
                              })
                            }
                            className="p-1.5 rounded-md border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            title={t(lang, 'ডিলিট', 'Delete')}
                            onClick={() => handleDelete(tc)}
                            className="p-1.5 rounded-md border border-red-200 text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-slate-400">
                      {t(lang, 'কোনো শিক্ষক নিবন্ধিত নেই।', 'No teachers added yet.')}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Teacher Appointment Form */}
      {subView === 'appoint' && (
        <form
          onSubmit={handleAppointSubmit}
          className="bg-white border border-slate-200 rounded-xl p-6 max-w-4xl space-y-5"
        >
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <UserPlus className="w-4 h-4 text-slate-700" />
            <h3 className="text-sm font-bold text-slate-950">
              {t(lang, 'নতুন টিচার নিয়োগ ও অ্যাপয়েন্টমেন্ট তথ্য', 'New Teacher Recruitment & Appointment')}
            </h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t(lang, 'টিচারের পূর্ণ নাম *', 'Teacher Full Name *')}
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t(lang, 'পদবী (Designation)', 'Designation')}
              </label>
              <input
                type="text"
                value={designation}
                onChange={(e) => setDesignation(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t(lang, 'ফোন নাম্বার *', 'Phone Number *')}
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t(lang, 'টিচারের যোগ্যতা (Qualification) *', 'Qualification *')}
              </label>
              <input
                type="text"
                value={qualification}
                onChange={(e) => setQualification(e.target.value)}
                required
                placeholder="e.g. M.A., B.Ed."
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t(lang, 'কোন সাবজেক্ট নিয়ে পড়াশোনা করেছে *', 'Studied Subject *')}
              </label>
              <input
                type="text"
                value={studiedSubject}
                onChange={(e) => setStudiedSubject(e.target.value)}
                required
                placeholder="e.g. Mathematics & Physics"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t(lang, 'কত দূর পড়েছে (সর্বোচ্চ শিক্ষা) *', 'Highest Education *')}
              </label>
              <input
                type="text"
                value={highestEducation}
                onChange={(e) => setHighestEducation(e.target.value)}
                required
                placeholder="e.g. Post Graduate (M.Sc.)"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t(lang, 'অভিজ্ঞতা (Experience) *', 'Teaching Experience *')}
              </label>
              <input
                type="text"
                value={experience}
                onChange={(e) => setExperience(e.target.value)}
                required
                placeholder="e.g. 5 Years in Secondary School"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t(lang, 'যোগদানের তারিখ', 'Joining Date')}
              </label>
              <input
                type="date"
                value={joiningDate}
                onChange={(e) => setJoiningDate(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t(lang, 'মাসিক বেতন', 'Monthly Salary')}
              </label>
              <input
                type="text"
                value={salary}
                onChange={(e) => setSalary(e.target.value)}
                placeholder="₹25,000"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t(lang, 'লগইন ইমেইল আইডি', 'Login Email ID')}
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="teacher@school.com"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t(lang, 'টিচার ফটো আপলোড', 'Upload Teacher Photo')}
              </label>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => handlePhotoUpload(e, false)}
                className="w-full text-xs text-slate-600 file:mr-2 file:py-1.5 file:px-3 file:rounded-md file:border file:border-slate-200 file:bg-slate-50"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t(lang, 'টিচার পোর্টাল পাসওয়ার্ড', 'Teacher Login Password')}
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={t(lang, 'টিচার লগইনের জন্য', 'For Teacher portal login')}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {t(lang, 'ঠিকানা', 'Address')}
            </label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 disabled:opacity-50 flex items-center gap-2"
            >
              <Save className="w-4 h-4" />
              <span>
                {saving
                  ? t(lang, 'সেভ হচ্ছে...', 'Saving...')
                  : t(lang, 'নিয়োগ সম্পন্ন ও অ্যাপয়েন্টমেন্ট লেটার তৈরি', 'Save & Generate Appointment Letter')}
              </span>
            </button>
          </div>
        </form>
      )}

      {/* Printable A4 Teacher Appointment Letter */}
      {subView === 'letter' && (
        <div className="space-y-4">
          <div className="no-print bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <label className="text-xs font-semibold text-slate-700">
                {t(lang, 'টিচার নির্বাচন করুন:', 'Select Teacher:')}
              </label>
              <select
                value={letterTeacher?.id || ''}
                onChange={(e) => {
                  const found = teachers.find((x) => x.id === Number(e.target.value));
                  if (found) setSelectedTeacher(found);
                }}
                className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                {teachers.map((tc) => (
                  <option key={tc.id} value={tc.id}>
                    {tc.teacher_code} · {tc.name}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={async () => {
                const mode = await handleSmartPrint(
                  letterSheetRef.current,
                  `appointment_letter_${letterTeacher?.teacher_code || 'teacher'}.pdf`
                );
                if (mode === 'downloaded') {
                  setMessage({
                    type: 'success',
                    text: t(lang, 'অ্যাপয়েন্টমেন্ট লেটার PDF হিসেবে ডাউনলোড হয়েছে।', 'Appointment letter saved as PDF.'),
                  });
                }
              }}
              className="px-4 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 flex items-center gap-1.5"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{t(lang, 'প্রিন্ট / সেভ অ্যাপয়েন্টমেন্ট লেটার', 'Print Appointment Letter')}</span>
            </button>
          </div>

          {letterTeacher ? (
            <div className="overflow-x-auto">
              <div ref={letterSheetRef} className="a4-sheet border border-slate-200 mx-auto p-10">
                <SchoolHeaderBlock
                  settings={settings}
                  documentTitle={t(lang, 'নিয়োগপত্র (TEACHER APPOINTMENT LETTER)', 'LETTER OF APPOINTMENT')}
                />

                <div className="flex items-start justify-between gap-6 mb-6 text-xs text-slate-700">
                  <div className="space-y-1">
                    <p>
                      <span className="font-semibold text-slate-900">Ref. No:</span>{' '}
                      <span className="font-mono">{letterTeacher.teacher_code}</span>
                    </p>
                    <p>
                      <span className="font-semibold text-slate-900">Date of Issue:</span>{' '}
                      <span className="font-mono tabular-nums">{letterTeacher.joining_date}</span>
                    </p>
                  </div>

                  <div className="w-24 h-28 border border-slate-300 rounded bg-slate-50 flex items-center justify-center overflow-hidden shrink-0">
                    {letterTeacher.photo_url ? (
                      <img
                        src={letterTeacher.photo_url}
                        alt={letterTeacher.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <User className="w-8 h-8 text-slate-400" />
                    )}
                  </div>
                </div>

                <div className="space-y-4 text-xs sm:text-sm text-slate-800 leading-relaxed">
                  <div>
                    <p className="font-semibold text-slate-950">To,</p>
                    <p className="font-bold text-slate-950 text-base">{letterTeacher.name}</p>
                    <p className="text-slate-600">{letterTeacher.address || 'Faculty Residence'}</p>
                    <p className="text-slate-600 font-mono text-xs tabular-nums">
                      Phone: {letterTeacher.phone} {letterTeacher.email ? `· ${letterTeacher.email}` : ''}
                    </p>
                  </div>

                  <p className="font-semibold text-slate-950">
                    Subject: Appointment to the post of {letterTeacher.designation} at {settings.school_name}
                  </p>

                  <p>
                    Dear {letterTeacher.name},<br />
                    With reference to your credentials and interview assessment, the Management Committee of{' '}
                    <span className="font-semibold">{settings.school_name}</span> is pleased to appoint you as{' '}
                    <span className="font-semibold">{letterTeacher.designation}</span> effective from{' '}
                    <span className="font-mono tabular-nums">{letterTeacher.joining_date}</span>.
                  </p>

                  <table className="w-full border-collapse border border-slate-300 text-xs my-4">
                    <tbody>
                      <tr>
                        <td className="border border-slate-300 px-3 py-2 font-semibold bg-slate-50 w-1/3">
                          Teacher ID & Designation
                        </td>
                        <td className="border border-slate-300 px-3 py-2">
                          {letterTeacher.teacher_code} · {letterTeacher.designation}
                        </td>
                      </tr>
                      <tr>
                        <td className="border border-slate-300 px-3 py-2 font-semibold bg-slate-50">
                          Qualification / যোগ্যতা
                        </td>
                        <td className="border border-slate-300 px-3 py-2">{letterTeacher.qualification}</td>
                      </tr>
                      <tr>
                        <td className="border border-slate-300 px-3 py-2 font-semibold bg-slate-50">
                          Studied Subject / পঠিত বিষয়
                        </td>
                        <td className="border border-slate-300 px-3 py-2">{letterTeacher.studied_subject}</td>
                      </tr>
                      <tr>
                        <td className="border border-slate-300 px-3 py-2 font-semibold bg-slate-50">
                          Highest Education / সর্বোচ্চ শিক্ষা
                        </td>
                        <td className="border border-slate-300 px-3 py-2">{letterTeacher.highest_education}</td>
                      </tr>
                      <tr>
                        <td className="border border-slate-300 px-3 py-2 font-semibold bg-slate-50">
                          Experience / অভিজ্ঞতা
                        </td>
                        <td className="border border-slate-300 px-3 py-2">{letterTeacher.experience}</td>
                      </tr>
                      <tr>
                        <td className="border border-slate-300 px-3 py-2 font-semibold bg-slate-50">
                          Monthly Remuneration / বেতন
                        </td>
                        <td className="border border-slate-300 px-3 py-2 font-semibold">
                          {letterTeacher.salary || 'As per school pay scale'}
                        </td>
                      </tr>
                    </tbody>
                  </table>

                  <p className="text-xs text-slate-700">
                    You are expected to conduct classes, evaluate examinations fairly, submit subject marks on schedule,
                    and uphold the academic standards of the institution.
                  </p>
                </div>

                <div className="mt-10 pt-4 grid grid-cols-2 gap-12 text-xs text-slate-700">
                  <div>
                    <div className="h-12 flex items-end justify-start pb-1" />
                    <div className="border-t border-slate-400 pt-2">
                      <p className="font-semibold text-slate-900">Acceptance Signature of Teacher</p>
                      <p className="text-slate-500 mt-0.5">{letterTeacher.name}</p>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="h-12 flex items-end justify-end pb-1">
                      {settings.headmaster_signature_url && (
                        <img
                          src={settings.headmaster_signature_url}
                          alt="Headmaster Signature"
                          className="max-h-11 max-w-[140px] object-contain mix-blend-multiply"
                        />
                      )}
                    </div>
                    <div className="border-t border-slate-400 pt-2">
                      <p className="font-semibold text-slate-900">Headmaster / Administrator</p>
                      <p className="text-slate-500 mt-0.5">{settings.principal_name}</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">
              {t(lang, 'কোনো শিক্ষক নির্বাচন করা হয়নি।', 'No teacher available to print appointment letter.')}
            </div>
          )}
        </div>
      )}

      {/* Edit Teacher Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl p-6 my-8">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-4">
              <div>
                <h3 className="text-base font-bold text-slate-950">
                  {t(lang, 'টিচারের তথ্য এডিট করুন', 'Edit Teacher Profile')}
                </h3>
                <p className="text-xs text-slate-500 font-mono">{editing.teacher_code}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t(lang, 'নাম', 'Name')}
                  </label>
                  <input
                    type="text"
                    value={editing.name}
                    onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                    required
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t(lang, 'পদবী', 'Designation')}
                  </label>
                  <input
                    type="text"
                    value={editing.designation}
                    onChange={(e) => setEditing({ ...editing, designation: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t(lang, 'যোগ্যতা', 'Qualification')}
                  </label>
                  <input
                    type="text"
                    value={editing.qualification}
                    onChange={(e) => setEditing({ ...editing, qualification: e.target.value })}
                    required
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t(lang, 'পঠিত বিষয়', 'Studied Subject')}
                  </label>
                  <input
                    type="text"
                    value={editing.studied_subject}
                    onChange={(e) => setEditing({ ...editing, studied_subject: e.target.value })}
                    required
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t(lang, 'সর্বোচ্চ শিক্ষা', 'Highest Education')}
                  </label>
                  <input
                    type="text"
                    value={editing.highest_education}
                    onChange={(e) => setEditing({ ...editing, highest_education: e.target.value })}
                    required
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t(lang, 'অভিজ্ঞতা', 'Experience')}
                  </label>
                  <input
                    type="text"
                    value={editing.experience}
                    onChange={(e) => setEditing({ ...editing, experience: e.target.value })}
                    required
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t(lang, 'ফোন', 'Phone')}
                  </label>
                  <input
                    type="text"
                    value={editing.phone}
                    onChange={(e) => setEditing({ ...editing, phone: e.target.value })}
                    required
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t(lang, 'লগইন ইমেইল আইডি', 'Login Email ID')}
                  </label>
                  <input
                    type="email"
                    value={editing.email}
                    onChange={(e) => setEditing({ ...editing, email: e.target.value })}
                    placeholder="teacher@school.com"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t(lang, 'বেতন', 'Salary')}
                  </label>
                  <input
                    type="text"
                    value={editing.salary}
                    onChange={(e) => setEditing({ ...editing, salary: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t(lang, 'ঠিকানা', 'Address')}
                </label>
                <input
                  type="text"
                  value={editing.address}
                  onChange={(e) => setEditing({ ...editing, address: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t(lang, 'ছবি আপডেট', 'Update Photo')}
                  </label>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => handlePhotoUpload(e, true)}
                    className="w-full text-xs text-slate-600 file:mr-2 file:py-1.5 file:px-3 file:rounded-md file:border file:border-slate-200 file:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t(lang, 'পোর্টাল পাসওয়ার্ড সেট/পরিবর্তন', 'Set / Reset Login Password')}
                  </label>
                  <input
                    type="password"
                    value={editPassword}
                    onChange={(e) => setEditPassword(e.target.value)}
                    placeholder={t(lang, 'খালি রাখলে পরিবর্তন হবে না', 'Leave blank to keep unchanged')}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="px-4 py-2 text-xs font-medium border border-slate-200 rounded-lg text-slate-700"
                >
                  {t(lang, 'বাতিল', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-50"
                >
                  {saving ? t(lang, 'আপডেট হচ্ছে...', 'Saving...') : t(lang, 'সেভ করুন', 'Save Changes')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <WhatsAppModal
        recipient={waRecipient}
        lang={lang}
        onClose={() => setWaRecipient(null)}
      />
    </div>
  );
}
