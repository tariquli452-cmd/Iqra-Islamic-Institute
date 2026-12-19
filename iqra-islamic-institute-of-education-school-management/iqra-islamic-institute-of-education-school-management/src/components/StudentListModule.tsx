import { useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  ArrowUpRight,
  ClipboardCheck,
  Download,
  Edit3,
  FileText,
  GraduationCap,
  IdCard,
  MessageCircle,
  Search,
  Trash2,
  Upload,
  User,
  UserPlus,
  X,
} from 'lucide-react';
import { apiFetch, compressImageFile, downloadAuthenticatedFile } from '../lib/api';
import { readRowsFromExcel } from '../lib/excel';
import { BLOOD_GROUPS, CLASS_LABELS_BN, CLASS_LIST, t } from '../i18n';
import WhatsAppModal, { type WhatsAppRecipient } from './WhatsAppModal';
import type { Language, Student, UserRole } from '../types';

interface StudentListModuleProps {
  students: Student[];
  role: UserRole;
  lang: Language;
  schoolName?: string;
  onRefreshStudents: () => Promise<void>;
  onOpenPrintForm: (student: Student) => void;
  onOpenMarksheet: (student: Student) => void;
  onOpenAdmitCard: (student: Student) => void;
  onOpenIdCard: (student: Student) => void;
}

export default function StudentListModule({
  students,
  role,
  lang,
  schoolName = 'School',
  onRefreshStudents,
  onOpenPrintForm,
  onOpenMarksheet,
  onOpenAdmitCard,
  onOpenIdCard,
}: StudentListModuleProps) {
  const excelInputRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('All');
  const [editing, setEditing] = useState<Student | null>(null);
  const [editPassword, setEditPassword] = useState('');
  const [waRecipient, setWaRecipient] = useState<WhatsAppRecipient | null>(null);
  const [adding, setAdding] = useState(false);
  const [newStudent, setNewStudent] = useState({
    roll_no: '',
    class_name: 'Nursery',
    blood_group: 'O+',
    name: '',
    dob: '',
    father_name: '',
    mother_name: '',
    father_occupation: '',
    phone: '',
    email: '',
    aadhaar_no: '',
    address: '',
    photo_url: '',
    password: '',
    fee_due: '0',
    fee_due_note: '',
  });
  const [saving, setSaving] = useState(false);
  const [promoting, setPromoting] = useState(false);
  const [promoteFromClass, setPromoteFromClass] = useState<string>(CLASS_LIST[0] || 'Nursery');
  const [promoteToClass, setPromoteToClass] = useState<string>(CLASS_LIST[1] || 'LKG');
  const [selectedPromoteIds, setSelectedPromoteIds] = useState<number[]>([]);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const getNextClass = (current: string) => {
    const idx = (CLASS_LIST as readonly string[]).indexOf(current);
    if (idx >= 0 && idx + 1 < CLASS_LIST.length) {
      return CLASS_LIST[idx + 1];
    }
    return CLASS_LIST[CLASS_LIST.length - 1] || current;
  };

  const openPromoteModal = () => {
    const initialFrom = classFilter !== 'All' ? classFilter : (CLASS_LIST[0] || 'Nursery');
    const initialTo = getNextClass(initialFrom);
    setPromoteFromClass(initialFrom);
    setPromoteToClass(initialTo);
    setSelectedPromoteIds(students.filter((s) => s.class_name === initialFrom).map((s) => s.id));
    setPromoting(true);
  };

  const handlePromoteFromChange = (cls: string) => {
    setPromoteFromClass(cls);
    setPromoteToClass(getNextClass(cls));
    setSelectedPromoteIds(students.filter((s) => s.class_name === cls).map((s) => s.id));
  };

  const togglePromoteStudent = (id: number) => {
    setSelectedPromoteIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handlePromoteSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (selectedPromoteIds.length === 0) {
      setFeedback({
        type: 'error',
        text: t(lang, 'প্রমোশনের জন্য অন্তত একজন শিক্ষার্থী নির্বাচন করুন।', 'Select at least one student to promote.'),
      });
      return;
    }
    if (promoteFromClass === promoteToClass) {
      setFeedback({
        type: 'error',
        text: t(lang, 'বর্তমান শ্রেণি ও পরবর্তী শ্রেণি আলাদা হতে হবে।', 'Target class must differ from current class.'),
      });
      return;
    }
    setSaving(true);
    try {
      const res = await apiFetch<{ promoted: number; to_class: string }>('/api/students/promote', {
        method: 'POST',
        body: JSON.stringify({
          from_class: promoteFromClass,
          to_class: promoteToClass,
          student_ids: selectedPromoteIds,
        }),
      });
      setPromoting(false);
      setFeedback({
        type: 'success',
        text: t(
          lang,
          `${res.promoted} জন শিক্ষার্থীকে ${CLASS_LABELS_BN[res.to_class] || res.to_class} শ্রেণিতে প্রমোশন দেওয়া হয়েছে।`,
          `Promoted ${res.promoted} students to ${res.to_class}.`
        ),
      });
      await onRefreshStudents();
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Promotion failed' });
    } finally {
      setSaving(false);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((s) => {
      if (classFilter !== 'All' && s.class_name !== classFilter) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.student_code.toLowerCase().includes(q) ||
        s.roll_no.toLowerCase().includes(q) ||
        s.father_name.toLowerCase().includes(q) ||
        s.phone.toLowerCase().includes(q) ||
        (s.email || '').toLowerCase().includes(q)
      );
    });
  }, [students, search, classFilter]);

  const handleExportExcel = async () => {
    try {
      const filename = await downloadAuthenticatedFile(
        '/api/admissions/master-excel',
        'school_admissions_master.xlsx'
      );
      setFeedback({
        type: 'success',
        text: t(
          lang,
          `সব শিক্ষার্থীর তথ্য একটিই মাস্টার এক্সেল ফাইলে (${filename}) ডাউনলোড হয়েছে।`,
          `All student admission records saved in one master Excel file (${filename}).`
        ),
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Excel download failed',
      });
    }
  };

  const handleImportExcel = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const rows = await readRowsFromExcel(file);
      const res = await apiFetch<{ imported: number }>('/api/students/import', {
        method: 'POST',
        body: JSON.stringify({ rows }),
      });
      setFeedback({
        type: 'success',
        text: t(lang, `${res.imported} জন শিক্ষার্থীর তথ্য ইমপোর্ট হয়েছে।`, `Imported ${res.imported} students.`),
      });
      await onRefreshStudents();
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Import failed' });
    } finally {
      if (excelInputRef.current) excelInputRef.current.value = '';
    }
  };

  const handleEditPhoto = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !editing) return;
    try {
      const dataUrl = await compressImageFile(file, 360);
      setEditing({ ...editing, photo_url: dataUrl });
    } catch {
      setFeedback({ type: 'error', text: t(lang, 'ছবি আপলোড করা যায়নি।', 'Could not read image.') });
    }
  };

  const handleAddPhoto = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file, 360);
      setNewStudent((prev) => ({ ...prev, photo_url: dataUrl }));
    } catch {
      setFeedback({ type: 'error', text: t(lang, 'ছবি আপলোড করা যায়নি।', 'Could not read image.') });
    }
  };

  const handleCreateStudent = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const created = await apiFetch<Student>('/api/students', {
        method: 'POST',
        body: JSON.stringify({
          ...newStudent,
          fee_due: Math.max(0, Number(newStudent.fee_due) || 0),
          admission_date: new Date().toISOString().slice(0, 10),
        }),
      });
      setAdding(false);
      setNewStudent({
        roll_no: '',
        class_name: 'Nursery',
        blood_group: 'O+',
        name: '',
        dob: '',
        father_name: '',
        mother_name: '',
        father_occupation: '',
        phone: '',
        email: '',
        aadhaar_no: '',
        address: '',
        photo_url: '',
        password: '',
        fee_due: '0',
        fee_due_note: '',
      });
      setFeedback({
        type: 'success',
        text: t(
          lang,
          `${created.name} তালিকাভুক্ত হয়েছেন! আইডি: ${created.student_code}`,
          `Added ${created.name} (ID: ${created.student_code}).`
        ),
      });
      await onRefreshStudents();
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Failed to add student' });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    try {
      await apiFetch(`/api/students/${editing.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          ...editing,
          password: editPassword,
        }),
      });
      setEditing(null);
      setEditPassword('');
      setFeedback({
        type: 'success',
        text: t(lang, 'শিক্ষার্থীর তথ্য সফলভাবে আপডেট হয়েছে।', 'Student record updated successfully.'),
      });
      await onRefreshStudents();
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Update failed' });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (stu: Student) => {
    try {
      await apiFetch(`/api/students/${stu.id}`, { method: 'DELETE' });
      setFeedback({
        type: 'success',
        text: t(lang, `${stu.name} এর তথ্য মুছে ফেলা হয়েছে।`, `Deleted ${stu.name}.`),
      });
      await onRefreshStudents();
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Delete failed' });
    }
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t(lang, 'নাম, রোল, আইডি বা ফোন খুঁজুন...', 'Search by name, roll, ID, phone...')}
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-slate-900"
            />
          </div>

          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-slate-900"
          >
            <option value="All">{t(lang, 'সকল শ্রেণি', 'All Classes')}</option>
            {CLASS_LIST.map((cls) => (
              <option key={cls} value={cls}>
                {lang === 'bn' ? CLASS_LABELS_BN[cls] || cls : cls}
              </option>
            ))}
          </select>

          <span className="text-xs text-slate-500 tabular-nums">
            {filtered.length} {t(lang, 'জন শিক্ষার্থী', 'students')}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {role === 'admin' && (
            <button
              type="button"
              onClick={() => setAdding(true)}
              className="px-3.5 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>{t(lang, '+ নতুন শিক্ষার্থী যোগ', '+ Add Student')}</span>
            </button>
          )}
          {role === 'admin' && (
            <button
              type="button"
              onClick={openPromoteModal}
              className="px-3.5 py-2 text-xs font-semibold border border-emerald-300 bg-emerald-50 text-emerald-800 rounded-lg hover:bg-emerald-100 flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <ArrowUpRight className="w-3.5 h-3.5" />
              <span>{t(lang, 'ক্লাস প্রমোশন', 'Promote Class')}</span>
            </button>
          )}
          {role === 'admin' && (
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
          )}
          <button
            type="button"
            onClick={handleExportExcel}
            className="px-3.5 py-2 text-xs font-medium border border-slate-200 bg-white text-slate-700 rounded-lg hover:bg-slate-50 flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{t(lang, 'এক্সপোর্ট এক্সেল', 'Export Excel')}</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`px-4 py-3 rounded-lg border text-xs font-medium ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Data Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-600">
                <th className="py-3 px-4 font-semibold">{t(lang, 'শিক্ষার্থী', 'Student')}</th>
                <th className="py-3 px-4 font-semibold">{t(lang, 'শ্রেণি ও রোল', 'Class & Roll')}</th>
                <th className="py-3 px-4 font-semibold">{t(lang, 'পিতার নাম ও পেশা', 'Guardian & Occupation')}</th>
                <th className="py-3 px-4 font-semibold">{t(lang, 'যোগাযোগ ও ইমেইল', 'Contact & Email')}</th>
                <th className="py-3 px-4 font-semibold">{t(lang, 'বকেয়া বেতন', 'Fee Due')}</th>
                <th className="py-3 px-4 font-semibold text-right">{t(lang, 'অ্যাকশন', 'Actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length > 0 ? (
                filtered.map((stu) => (
                  <tr key={stu.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-lg border border-slate-200 bg-slate-100 overflow-hidden flex items-center justify-center shrink-0">
                          {stu.photo_url ? (
                            <img
                              src={stu.photo_url}
                              alt={stu.name}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <User className="w-4 h-4 text-slate-400" />
                          )}
                        </div>
                        <div>
                          <p className="font-semibold text-slate-950">{stu.name}</p>
                          <p className="font-mono text-[11px] text-slate-500 tabular-nums">
                            {stu.student_code} · DOB: {stu.dob}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-900">{stu.class_name}</p>
                      <p className="font-mono text-slate-500 tabular-nums">Roll: {stu.roll_no}</p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="text-slate-900">{stu.father_name}</p>
                      <p className="text-slate-500">{stu.father_occupation || '—'}</p>
                    </td>
                    <td className="py-3 px-4 tabular-nums">
                      <p className="font-mono text-slate-900">{stu.phone}</p>
                      <p className="text-[11px] text-slate-600">{stu.email || '—'}</p>
                      <p className="text-[10px] font-mono text-slate-400">
                        {stu.has_password ? t(lang, 'পাসওয়ার্ড সেট আছে', 'Password Set') : t(lang, 'পাসওয়ার্ড নেই', 'No Password')}
                      </p>
                    </td>
                    <td className="py-3 px-4">
                      {(stu.fee_due || 0) > 0 ? (
                        <span className="inline-block px-2 py-0.5 text-[11px] font-mono font-bold bg-red-50 text-red-700 border border-red-200 rounded">
                          Due: ₹{(stu.fee_due || 0).toLocaleString('en-IN')}
                        </span>
                      ) : (
                        <span className="inline-block px-2 py-0.5 text-[11px] font-mono font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 rounded">
                          {t(lang, 'পরিশোধিত', 'Cleared')}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center justify-end gap-1.5">
                        {role === 'admin' && (
                          <button
                            type="button"
                            title={t(lang, 'এডিট করুন', 'Edit')}
                            onClick={() => {
                              setEditing(stu);
                              setEditPassword('');
                            }}
                            className="p-1.5 rounded-md border border-slate-200 text-slate-700 hover:bg-slate-100"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {role === 'admin' && (
                          <button
                            type="button"
                            title={t(lang, 'ভর্তি ফর্ম প্রিন্ট', 'Admission Form')}
                            onClick={() => onOpenPrintForm(stu)}
                            className="p-1.5 rounded-md border border-slate-200 text-slate-700 hover:bg-slate-100"
                          >
                            <FileText className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          title={t(lang, 'মার্কশিট', 'Marksheet')}
                          onClick={() => onOpenMarksheet(stu)}
                          className="p-1.5 rounded-md border border-slate-200 text-slate-700 hover:bg-slate-100"
                        >
                          <GraduationCap className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          title={t(lang, 'অ্যাডমিট কার্ড', 'Admit Card')}
                          onClick={() => onOpenAdmitCard(stu)}
                          className="p-1.5 rounded-md border border-slate-200 text-slate-700 hover:bg-slate-100"
                        >
                          <ClipboardCheck className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          title={t(lang, 'আই কার্ড', 'ID Card')}
                          onClick={() => onOpenIdCard(stu)}
                          className="p-1.5 rounded-md border border-slate-200 text-slate-700 hover:bg-slate-100"
                        >
                          <IdCard className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          title={t(lang, 'হোয়াটসঅ্যাপে বার্তা / সমস্যা পাঠান', 'Send WhatsApp Message / Issue')}
                          onClick={() =>
                            setWaRecipient({
                              type: 'student',
                              name: stu.name,
                              phone: stu.phone || '',
                              subtitle: `${stu.class_name} · Roll ${stu.roll_no}`,
                              schoolName,
                              feeDue: stu.fee_due || 0,
                              code: stu.student_code,
                            })
                          }
                          className="p-1.5 rounded-md border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                        </button>
                        {role === 'admin' && (
                          <button
                            type="button"
                            title={t(lang, 'ডিলিট', 'Delete')}
                            onClick={() => handleDelete(stu)}
                            className="p-1.5 rounded-md border border-red-200 text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400">
                    {t(lang, 'কোনো শিক্ষার্থী পাওয়া যায়নি।', 'No matching students found.')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Edit Student Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl p-6 my-8">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-4">
              <div>
                <h3 className="text-base font-bold text-slate-950">
                  {t(lang, 'শিক্ষার্থীর তথ্য এডিট করুন', 'Edit Student Profile')}
                </h3>
                <p className="text-xs text-slate-500 font-mono">{editing.student_code}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t(lang, 'রোল নাম্বার', 'Roll No')}
                  </label>
                  <input
                    type="text"
                    value={editing.roll_no}
                    onChange={(e) => setEditing({ ...editing, roll_no: e.target.value })}
                    required
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t(lang, 'শ্রেণি', 'Class')}
                  </label>
                  <select
                    value={editing.class_name}
                    onChange={(e) => setEditing({ ...editing, class_name: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    {CLASS_LIST.map((cls) => (
                      <option key={cls} value={cls}>
                        {cls}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t(lang, 'ব্লাড গ্রুপ', 'Blood Group')}
                  </label>
                  <select
                    value={editing.blood_group}
                    onChange={(e) => setEditing({ ...editing, blood_group: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    {BLOOD_GROUPS.map((bg) => (
                      <option key={bg} value={bg}>
                        {bg}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t(lang, 'নাম', 'Student Name')}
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
                    {t(lang, 'জন্মতারিখ', 'Date of Birth')}
                  </label>
                  <input
                    type="date"
                    value={editing.dob}
                    onChange={(e) => setEditing({ ...editing, dob: e.target.value })}
                    required
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t(lang, 'বাবার নাম', "Father's Name")}
                  </label>
                  <input
                    type="text"
                    value={editing.father_name}
                    onChange={(e) => setEditing({ ...editing, father_name: e.target.value })}
                    required
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t(lang, 'মায়ের নাম', "Mother's Name")}
                  </label>
                  <input
                    type="text"
                    value={editing.mother_name}
                    onChange={(e) => setEditing({ ...editing, mother_name: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t(lang, 'পেশা', 'Occupation')}
                  </label>
                  <input
                    type="text"
                    value={editing.father_occupation}
                    onChange={(e) => setEditing({ ...editing, father_occupation: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t(lang, 'ফোন নাম্বার', 'Phone')}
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
                    {t(lang, 'আধার নাম্বার', 'Aadhaar No')}
                  </label>
                  <input
                    type="text"
                    value={editing.aadhaar_no}
                    onChange={(e) => setEditing({ ...editing, aadhaar_no: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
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
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t(lang, 'লগইন ইমেইল আইডি', 'Login Email ID')}
                  </label>
                  <input
                    type="email"
                    value={editing.email || ''}
                    onChange={(e) => setEditing({ ...editing, email: e.target.value })}
                    placeholder="student@school.com"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t(lang, 'পোর্টাল পাসওয়ার্ড সেট/পরিবর্তন', 'Set / Reset Portal Password')}
                  </label>
                  <input
                    type="password"
                    value={editPassword}
                    onChange={(e) => setEditPassword(e.target.value)}
                    placeholder={t(lang, 'খালি রাখলে আগেরটি থাকবে', 'Leave blank to keep unchanged')}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t(lang, 'বকেয়া বেতন (₹)', 'Pending Fee Due (₹)')}
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={editing.fee_due ?? 0}
                    onChange={(e) => setEditing({ ...editing, fee_due: Math.max(0, Number(e.target.value) || 0) })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t(lang, 'বকেয়ার বিবরণ', 'Fee Due Note')}
                  </label>
                  <input
                    type="text"
                    value={editing.fee_due_note || ''}
                    onChange={(e) => setEditing({ ...editing, fee_due_note: e.target.value })}
                    placeholder={t(lang, 'যেমন: মার্চ ও এপ্রিল মাসের বেতন', 'e.g. March & April Tuition')}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t(lang, 'নতুন ছবি আপলোড', 'Update Photo')}
                </label>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleEditPhoto}
                  className="w-full text-xs text-slate-600 file:mr-2 file:py-1.5 file:px-3 file:rounded-md file:border file:border-slate-200 file:text-xs file:bg-slate-50"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="px-4 py-2 text-xs font-medium border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50"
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
      {/* Add Student Modal */}
      {adding && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl p-6 my-8">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-4">
              <div>
                <h3 className="text-base font-bold text-slate-950">
                  {t(lang, 'তালিকায় নতুন শিক্ষার্থী যোগ করুন', 'Add New Student to List')}
                </h3>
                <p className="text-xs text-slate-500">
                  {t(lang, 'আইডি নম্বর স্বয়ংক্রিয়ভাবে তৈরি হবে', 'Student ID will be generated automatically')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAdding(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateStudent} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t(lang, 'রোল নাম্বার *', 'Roll No *')}
                  </label>
                  <input
                    type="text"
                    value={newStudent.roll_no}
                    onChange={(e) => setNewStudent({ ...newStudent, roll_no: e.target.value })}
                    required
                    placeholder="01"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t(lang, 'শ্রেণি *', 'Class *')}
                  </label>
                  <select
                    value={newStudent.class_name}
                    onChange={(e) => setNewStudent({ ...newStudent, class_name: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    {CLASS_LIST.map((cls) => (
                      <option key={cls} value={cls}>
                        {lang === 'bn' ? CLASS_LABELS_BN[cls] || cls : cls}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t(lang, 'ব্লাড গ্রুপ', 'Blood Group')}
                  </label>
                  <select
                    value={newStudent.blood_group}
                    onChange={(e) => setNewStudent({ ...newStudent, blood_group: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    {BLOOD_GROUPS.map((bg) => (
                      <option key={bg} value={bg}>
                        {bg}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t(lang, 'শিক্ষার্থীর নাম *', 'Student Name *')}
                  </label>
                  <input
                    type="text"
                    value={newStudent.name}
                    onChange={(e) => setNewStudent({ ...newStudent, name: e.target.value })}
                    required
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t(lang, 'জন্মতারিখ *', 'Date of Birth *')}
                  </label>
                  <input
                    type="date"
                    value={newStudent.dob}
                    onChange={(e) => setNewStudent({ ...newStudent, dob: e.target.value })}
                    required
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t(lang, 'বাবার নাম *', "Father's Name *")}
                  </label>
                  <input
                    type="text"
                    value={newStudent.father_name}
                    onChange={(e) => setNewStudent({ ...newStudent, father_name: e.target.value })}
                    required
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t(lang, 'মায়ের নাম', "Mother's Name")}
                  </label>
                  <input
                    type="text"
                    value={newStudent.mother_name}
                    onChange={(e) => setNewStudent({ ...newStudent, mother_name: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t(lang, 'বাবার পেশা', 'Occupation')}
                  </label>
                  <input
                    type="text"
                    value={newStudent.father_occupation}
                    onChange={(e) => setNewStudent({ ...newStudent, father_occupation: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t(lang, 'ফোন নাম্বার *', 'Phone *')}
                  </label>
                  <input
                    type="text"
                    value={newStudent.phone}
                    onChange={(e) => setNewStudent({ ...newStudent, phone: e.target.value })}
                    required
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t(lang, 'আধার নাম্বার', 'Aadhaar No')}
                  </label>
                  <input
                    type="text"
                    value={newStudent.aadhaar_no}
                    onChange={(e) => setNewStudent({ ...newStudent, aadhaar_no: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t(lang, 'ঠিকানা *', 'Address *')}
                </label>
                <input
                  type="text"
                  value={newStudent.address}
                  onChange={(e) => setNewStudent({ ...newStudent, address: e.target.value })}
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t(lang, 'লগইন ইমেইল আইডি', 'Login Email ID')}
                  </label>
                  <input
                    type="email"
                    value={newStudent.email}
                    onChange={(e) => setNewStudent({ ...newStudent, email: e.target.value })}
                    placeholder="student@school.com"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t(lang, 'পোর্টাল পাসওয়ার্ড', 'Portal Password')}
                  </label>
                  <input
                    type="password"
                    value={newStudent.password}
                    onChange={(e) => setNewStudent({ ...newStudent, password: e.target.value })}
                    placeholder={t(lang, 'স্টুডেন্ট লগইনের জন্য', 'For student login')}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t(lang, 'বকেয়া বেতন (₹)', 'Initial Fee Due (₹)')}
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={newStudent.fee_due}
                    onChange={(e) => setNewStudent({ ...newStudent, fee_due: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t(lang, 'বকেয়ার বিবরণ', 'Due Note')}
                  </label>
                  <input
                    type="text"
                    value={newStudent.fee_due_note}
                    onChange={(e) => setNewStudent({ ...newStudent, fee_due_note: e.target.value })}
                    placeholder={t(lang, 'ঐচ্ছিক', 'Optional')}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t(lang, 'ছবি আপলোড', 'Upload Photo')}
                  </label>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleAddPhoto}
                    className="w-full text-xs text-slate-600 file:mr-2 file:py-1.5 file:px-3 file:rounded-md file:border file:border-slate-200 file:text-xs file:bg-slate-50"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setAdding(false)}
                  className="px-4 py-2 text-xs font-medium border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50"
                >
                  {t(lang, 'বাতিল', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-50"
                >
                  {saving ? t(lang, 'যোগ হচ্ছে...', 'Saving...') : t(lang, 'তালিকায় যোগ করুন', 'Add Student')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Bulk Class Promotion Modal */}
      {promoting && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl p-6 my-8">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-4">
              <div>
                <h3 className="text-base font-bold text-slate-950">
                  {t(lang, 'এক-ক্লিকে ক্লাস প্রমোশন', 'Bulk Class Promotion')}
                </h3>
                <p className="text-xs text-slate-500">
                  {t(
                    lang,
                    'পাস করা শিক্ষার্থীদের একসাথে পরবর্তী শ্রেণিতে উন্নীত করুন',
                    'Promote selected students to the next academic class'
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPromoting(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handlePromoteSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t(lang, 'বর্তমান শ্রেণি (From)', 'Current Class (From)')}
                  </label>
                  <select
                    value={promoteFromClass}
                    onChange={(e) => handlePromoteFromChange(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    {CLASS_LIST.map((cls) => (
                      <option key={cls} value={cls}>
                        {lang === 'bn' ? CLASS_LABELS_BN[cls] || cls : cls}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t(lang, 'পরবর্তী শ্রেণি (To)', 'Promote To Class (To)')}
                  </label>
                  <select
                    value={promoteToClass}
                    onChange={(e) => setPromoteToClass(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    {CLASS_LIST.map((cls) => (
                      <option key={cls} value={cls}>
                        {lang === 'bn' ? CLASS_LABELS_BN[cls] || cls : cls}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {(() => {
                const classStudents = students.filter((s) => s.class_name === promoteFromClass);
                const allSelected =
                  classStudents.length > 0 &&
                  classStudents.every((s) => selectedPromoteIds.includes(s.id));
                return (
                  <div className="border border-slate-200 rounded-lg overflow-hidden">
                    <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-700">
                        {t(lang, 'শিক্ষার্থী নির্বাচন', 'Select Students')} ({selectedPromoteIds.length}/{classStudents.length})
                      </span>
                      {classStudents.length > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedPromoteIds(
                              allSelected ? [] : classStudents.map((s) => s.id)
                            )
                          }
                          className="text-emerald-700 font-semibold hover:underline"
                        >
                          {allSelected
                            ? t(lang, 'সব আনচেক করুন', 'Unselect All')
                            : t(lang, 'সবাইকে সিলেক্ট করুন', 'Select All')}
                        </button>
                      )}
                    </div>
                    <div className="max-h-60 overflow-y-auto divide-y divide-slate-100">
                      {classStudents.length > 0 ? (
                        classStudents.map((stu) => (
                          <label
                            key={stu.id}
                            className="flex items-center justify-between px-3.5 py-2 text-xs hover:bg-slate-50 cursor-pointer"
                          >
                            <div className="flex items-center gap-2.5">
                              <input
                                type="checkbox"
                                checked={selectedPromoteIds.includes(stu.id)}
                                onChange={() => togglePromoteStudent(stu.id)}
                                className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                              />
                              <span className="font-medium text-slate-900">{stu.name}</span>
                            </div>
                            <span className="font-mono text-[11px] text-slate-500">
                              Roll: {stu.roll_no} · {stu.student_code}
                            </span>
                          </label>
                        ))
                      ) : (
                        <div className="py-6 text-center text-xs text-slate-400">
                          {t(lang, 'এই শ্রেণিতে কোনো শিক্ষার্থী নেই।', 'No students in this class.')}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setPromoting(false)}
                  className="px-4 py-2 text-xs font-medium border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50"
                >
                  {t(lang, 'বাতিল', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={saving || selectedPromoteIds.length === 0}
                  className="px-5 py-2 text-xs font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 disabled:opacity-50"
                >
                  {saving
                    ? t(lang, 'প্রমোশন হচ্ছে...', 'Promoting...')
                    : t(lang, 'প্রমোশন সম্পন্ন করুন', 'Promote Selected')}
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
