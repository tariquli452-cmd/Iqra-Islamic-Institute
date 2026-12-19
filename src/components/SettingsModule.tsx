import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  Copy,
  Database,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Mail,
  MessageCircle,
  PenLine,
  Plus,
  QrCode,
  RefreshCw,
  Save,
  School,
  Search,
  Server,
  Trash2,
  Upload,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import { apiFetch, compressImageFile, compressSignatureFile } from '../lib/api';
import { buildWhatsAppUrl } from '../lib/whatsapp';
import { t } from '../i18n';
import PWAInstallButton from './PWAInstallButton';
import type { AdminAccountInfo, AdminEmailEntry, Language, SchoolSettings, Teacher } from '../types';

interface SettingsModuleProps {
  settings: SchoolSettings;
  teachers: Teacher[];
  lang: Language;
  onUpdateSettings: (updated: SchoolSettings) => void;
  onRefreshAll: () => Promise<void>;
  onRefreshTeachers: () => Promise<void>;
}

export default function SettingsModule({
  settings,
  teachers,
  lang,
  onUpdateSettings,
  onRefreshAll,
  onRefreshTeachers,
}: SettingsModuleProps) {
  const backupInputRef = useRef<HTMLInputElement>(null);
  const [form, setForm] = useState<SchoolSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [tablesSummary, setTablesSummary] = useState<Array<{ table: string; count: number }>>([]);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [adminUsername, setAdminUsername] = useState('admin');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminDisplayName, setAdminDisplayName] = useState('School Administrator');
  const [adminNewPassword, setAdminNewPassword] = useState('');
  const [extraEmails, setExtraEmails] = useState<AdminEmailEntry[]>([]);
  const [newExtraEmail, setNewExtraEmail] = useState('');
  const [newExtraLabel, setNewExtraLabel] = useState('');
  const [savingAdmin, setSavingAdmin] = useState(false);
  const [copiedPingUrl, setCopiedPingUrl] = useState(false);
  const [pingTestMsg, setPingTestMsg] = useState<string | null>(null);
  const [upiPreviewQr, setUpiPreviewQr] = useState<string>('');

  // Teacher ID & Password Management state
  const [newTeacherName, setNewTeacherName] = useState('');
  const [newTeacherCode, setNewTeacherCode] = useState('');
  const [newTeacherEmail, setNewTeacherEmail] = useState('');
  const [newTeacherPhone, setNewTeacherPhone] = useState('');
  const [newTeacherDesignation, setNewTeacherDesignation] = useState('Assistant Teacher');
  const [newTeacherPassword, setNewTeacherPassword] = useState('');
  const [showNewTeacherPassword, setShowNewTeacherPassword] = useState(false);
  const [creatingTeacherCreds, setCreatingTeacherCreds] = useState(false);

  const [teacherSearch, setTeacherSearch] = useState('');
  const [editingTeacherId, setEditingTeacherId] = useState<number | null>(null);
  const [editTeacherCode, setEditTeacherCode] = useState('');
  const [editTeacherEmail, setEditTeacherEmail] = useState('');
  const [editTeacherPassword, setEditTeacherPassword] = useState('');
  const [showEditTeacherPassword, setShowEditTeacherPassword] = useState(false);
  const [savingTeacherCreds, setSavingTeacherCreds] = useState(false);

  const [lastIssuedCreds, setLastIssuedCreds] = useState<{
    name: string;
    teacher_code: string;
    email: string;
    phone: string;
    password: string;
  } | null>(null);
  const [copiedCreds, setCopiedCreds] = useState(false);

  const originUrl = typeof window !== 'undefined' ? window.location.origin : '';
  const sharedOriginUrl = originUrl.includes('://ais-dev-')
    ? originUrl.replace('://ais-dev-', '://ais-pre-')
    : originUrl;
  const pingUrl = `${sharedOriginUrl}/ping`;
  const keepAliveScriptUrl = `/api/download/keepalive-script?origin=${encodeURIComponent(sharedOriginUrl)}`;

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  useEffect(() => {
    const upi = (form.upi_id || '').trim();
    if (!upi) {
      setUpiPreviewQr('');
      return;
    }
    const pn = encodeURIComponent((form.upi_payee_name || form.school_name || 'School').trim());
    const uri = `upi://pay?pa=${encodeURIComponent(upi)}&pn=${pn}&cu=INR`;
    QRCode.toDataURL(uri, { width: 220, margin: 1 })
      .then((url) => setUpiPreviewQr(url))
      .catch(() => setUpiPreviewQr(''));
  }, [form.upi_id, form.upi_payee_name, form.school_name]);

  const loadDbSummary = () => {
    apiFetch<{ tables: Array<{ table: string; count: number }> }>('/api/database/summary')
      .then((res) => setTablesSummary(res.tables))
      .catch(() => {});
  };

  const loadAdminAccount = () => {
    apiFetch<AdminAccountInfo>('/api/admin/account')
      .then((res) => {
        setAdminUsername(res.username || 'admin');
        setAdminEmail(res.email || '');
        setAdminDisplayName(res.display_name || 'School Administrator');
        setExtraEmails(res.extraEmails || []);
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadDbSummary();
    loadAdminAccount();
  }, []);

  const handleLogoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file, 360);
      setForm({ ...form, logo_url: dataUrl });
    } catch {
      setMessage({ type: 'error', text: t(lang, 'লোগো আপলোড ব্যর্থ হয়েছে।', 'Logo upload failed.') });
    }
  };

  const handlePaymentQrUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file, 480);
      setForm({ ...form, payment_qr_url: dataUrl });
    } catch {
      setMessage({ type: 'error', text: t(lang, 'QR ছবি আপলোড ব্যর্থ হয়েছে।', 'QR image upload failed.') });
    }
  };

  const handleSignatureUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressSignatureFile(file, 480, 180);
      setForm({ ...form, headmaster_signature_url: dataUrl });
    } catch {
      setMessage({
        type: 'error',
        text: t(lang, 'সিগনেচার আপলোড ব্যর্থ হয়েছে।', 'Signature upload failed.'),
      });
    }
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      const updated = await apiFetch<SchoolSettings>('/api/settings', {
        method: 'PUT',
        body: JSON.stringify(form),
      });
      onUpdateSettings(updated);
      setMessage({
        type: 'success',
        text: t(
          lang,
          'স্কুল সেটিংস সেভ হয়েছে! এডমিশন ফর্ম, মার্কশিট, আই কার্ড ও পোর্টালে অটো আপডেট হয়ে গেছে।',
          'School settings saved and auto-synced across portal, forms, marksheets, and ID cards!'
        ),
      });
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof Error ? err.message : 'Save failed' });
    } finally {
      setSaving(false);
    }
  };

  const handleExportDatabase = async () => {
    try {
      const snapshot = await apiFetch<Record<string, unknown>>('/api/database/export');
      const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `school_database_backup_${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof Error ? err.message : 'Backup export failed' });
    }
  };

  const handleImportDatabase = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      await apiFetch('/api/database/import', {
        method: 'POST',
        body: JSON.stringify(parsed),
      });
      await onRefreshAll();
      loadDbSummary();
      setMessage({
        type: 'success',
        text: t(lang, 'ডাটাবেজ ব্যাকআপ রিস্টোর সম্পন্ন হয়েছে।', 'Database backup restored successfully.'),
      });
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof Error ? err.message : 'Restore failed' });
    } finally {
      if (backupInputRef.current) backupInputRef.current.value = '';
    }
  };

  const handleSaveAdminAccount = async (e: FormEvent) => {
    e.preventDefault();
    setSavingAdmin(true);
    setMessage(null);
    try {
      await apiFetch('/api/admin/account', {
        method: 'PUT',
        body: JSON.stringify({
          username: adminUsername.trim() || 'admin',
          email: adminEmail.trim(),
          display_name: adminDisplayName.trim() || 'School Administrator',
          new_password: adminNewPassword,
        }),
      });
      setAdminNewPassword('');
      loadAdminAccount();
      setMessage({
        type: 'success',
        text: t(
          lang,
          'এডমিন অ্যাকাউন্ট ও প্রাইমারি ইমেইল আপডেট হয়েছে।',
          'Admin account and primary email updated successfully.'
        ),
      });
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof Error ? err.message : 'Failed to update admin account' });
    } finally {
      setSavingAdmin(false);
    }
  };

  const handleAddAdminEmail = async (e: FormEvent) => {
    e.preventDefault();
    if (!newExtraEmail.trim()) return;
    setMessage(null);
    try {
      const created = await apiFetch<AdminEmailEntry>('/api/admin/emails', {
        method: 'POST',
        body: JSON.stringify({
          email: newExtraEmail.trim(),
          label: newExtraLabel.trim() || 'Admin Access',
        }),
      });
      setExtraEmails((prev) => [...prev, created]);
      setNewExtraEmail('');
      setNewExtraLabel('');
      setMessage({
        type: 'success',
        text: t(
          lang,
          `${created.email} এডমিন অ্যাক্সেসের জন্য যুক্ত হয়েছে!`,
          `${created.email} added for admin access!`
        ),
      });
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof Error ? err.message : 'Failed to add email' });
    }
  };

  const handleRemoveAdminEmail = async (id: number) => {
    setMessage(null);
    try {
      await apiFetch(`/api/admin/emails/${id}`, { method: 'DELETE' });
      setExtraEmails((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof Error ? err.message : 'Failed to remove email' });
    }
  };

  const generateStrongPinOrPassword = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
    const arr = new Uint32Array(8);
    window.crypto.getRandomValues(arr);
    let out = '';
    for (let i = 0; i < arr.length; i += 1) {
      out += chars[arr[i] % chars.length];
    }
    return out;
  };

  const handleCreateTeacherCreds = async (e: FormEvent) => {
    e.preventDefault();
    if (!newTeacherName.trim() || newTeacherPassword.trim().length < 6) {
      setMessage({
        type: 'error',
        text: t(
          lang,
          'টিচারের নাম এবং কমপক্ষে ৬ অক্ষরের পাসওয়ার্ড দিন।',
          'Please enter teacher name and at least a 6-character password.'
        ),
      });
      return;
    }
    setCreatingTeacherCreds(true);
    setMessage(null);
    try {
      const issuedPassword = newTeacherPassword.trim();
      const created = await apiFetch<Teacher>('/api/teachers/credentials', {
        method: 'POST',
        body: JSON.stringify({
          name: newTeacherName.trim(),
          teacher_code: newTeacherCode.trim(),
          email: newTeacherEmail.trim(),
          phone: newTeacherPhone.trim(),
          designation: newTeacherDesignation.trim() || 'Assistant Teacher',
          password: issuedPassword,
        }),
      });
      setLastIssuedCreds({
        name: created.name,
        teacher_code: created.teacher_code,
        email: created.email || '',
        phone: created.phone && created.phone !== 'N/A' ? created.phone : newTeacherPhone.trim(),
        password: issuedPassword,
      });
      setCopiedCreds(false);
      setNewTeacherName('');
      setNewTeacherCode('');
      setNewTeacherEmail('');
      setNewTeacherPhone('');
      setNewTeacherDesignation('Assistant Teacher');
      setNewTeacherPassword('');
      await onRefreshTeachers();
      loadDbSummary();
      setMessage({
        type: 'success',
        text: t(
          lang,
          `টিচার "${created.name}"-এর লগইন আইডি (${created.teacher_code}) ও পাসওয়ার্ড তৈরি হয়েছে!`,
          `Login ID (${created.teacher_code}) and password created for ${created.name}!`
        ),
      });
    } catch (err) {
      setMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to create teacher login',
      });
    } finally {
      setCreatingTeacherCreds(false);
    }
  };

  const startEditingTeacherCreds = (tc: Teacher) => {
    setEditingTeacherId(tc.id);
    setEditTeacherCode(tc.teacher_code);
    setEditTeacherEmail(tc.email || '');
    setEditTeacherPassword('');
    setShowEditTeacherPassword(false);
  };

  const handleUpdateTeacherCreds = async (e: FormEvent, teacher: Teacher) => {
    e.preventDefault();
    if (!editTeacherCode.trim()) {
      setMessage({
        type: 'error',
        text: t(lang, 'টিচার আইডি খালি রাখা যাবে না।', 'Teacher ID cannot be empty.'),
      });
      return;
    }
    if (editTeacherPassword.trim() && editTeacherPassword.trim().length < 6) {
      setMessage({
        type: 'error',
        text: t(lang, 'নতুন পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।', 'New password must be at least 6 characters.'),
      });
      return;
    }
    setSavingTeacherCreds(true);
    setMessage(null);
    try {
      const issuedPassword = editTeacherPassword.trim();
      const updated = await apiFetch<Teacher>(`/api/teachers/${teacher.id}/credentials`, {
        method: 'PUT',
        body: JSON.stringify({
          teacher_code: editTeacherCode.trim(),
          email: editTeacherEmail.trim(),
          password: issuedPassword,
        }),
      });
      if (issuedPassword) {
        setLastIssuedCreds({
          name: updated.name,
          teacher_code: updated.teacher_code,
          email: updated.email || '',
          phone: updated.phone && updated.phone !== 'N/A' ? updated.phone : '',
          password: issuedPassword,
        });
        setCopiedCreds(false);
      }
      setEditingTeacherId(null);
      setEditTeacherPassword('');
      await onRefreshTeachers();
      setMessage({
        type: 'success',
        text: t(
          lang,
          `${updated.name}-এর লগইন আইডি ও পাসওয়ার্ড আপডেট হয়েছে।`,
          `Updated login ID & password for ${updated.name}.`
        ),
      });
    } catch (err) {
      setMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update teacher credentials',
      });
    } finally {
      setSavingTeacherCreds(false);
    }
  };

  const filteredTeachers = teachers.filter((tc) => {
    const q = teacherSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      tc.name.toLowerCase().includes(q) ||
      tc.teacher_code.toLowerCase().includes(q) ||
      (tc.email || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6 max-w-5xl">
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

      {/* School Profile Settings */}
      <form onSubmit={handleSaveSettings} className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <School className="w-5 h-5 text-[#0D3440]" />
            <div>
              <h2 className="text-base font-bold text-slate-950">
                {t(lang, 'স্কুল সেটিংস ও অটো-সিঙ্ক প্রোফাইল', 'School Profile & Auto-Sync Settings')}
              </h2>
              <p className="text-xs text-slate-500">
                {t(
                  lang,
                  'এখানে স্কুলের নাম, লোগো, ঠিকানা, ফোন ও ইমেইল পরিবর্তন করলে সব ফর্ম, মার্কশিট, আই কার্ড ও পোর্টালে অটোমেটিক চলে যাবে।',
                  'Changes here automatically update the portal, admission forms, appointment letters, fee receipts, marksheets, and ID cards.'
                )}
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-5 p-4 rounded-lg border border-slate-200 bg-slate-50">
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-5">
            <div className="w-20 h-20 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-sm flex items-center justify-center overflow-hidden shrink-0">
              {form.logo_url ? (
                <img
                  src={form.logo_url}
                  alt={form.school_name}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain"
                />
              ) : (
                <School className="w-8 h-8 text-slate-400" />
              )}
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-800">
                {t(lang, 'স্কুলের লোগো পরিবর্তন করুন (অ্যাপ আইকন ও পোর্টাল)', 'Upload School Logo (App Icon & Portal)')}
              </label>
              <input
                type="file"
                accept="image/*"
                onChange={handleLogoUpload}
                className="text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border file:border-slate-200 file:bg-white file:text-xs file:font-medium hover:file:bg-slate-50"
              />
              <p className="text-[11px] text-slate-600">
                {t(
                  lang,
                  'এই লোগোটি ডেস্কটপ/মোবাইল অ্যাপ আইকন, ব্রাউজার ট্যাব, ফর্ম ও আই কার্ডে স্বয়ংক্রিয়ভাবে ব্যবহৃত হয়।',
                  'This logo is automatically used as your Desktop/Mobile App icon, browser icon, forms, and ID cards.'
                )}
              </p>
            </div>
          </div>
          <div className="shrink-0">
            <PWAInstallButton
              lang={lang}
              schoolName={form.school_name}
              logoUrl={form.logo_url}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {t(lang, 'স্কুলের নাম *', 'School Name *')}
            </label>
            <input
              type="text"
              value={form.school_name}
              onChange={(e) => setForm({ ...form, school_name: e.target.value })}
              required
              className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {t(lang, 'স্কুল এড্রেস (ঠিকানা) *', 'School Address *')}
            </label>
            <input
              type="text"
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              required
              className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {t(lang, 'ফোন নাম্বার *', 'Phone Number *')}
            </label>
            <input
              type="text"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              required
              className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {t(lang, 'ইমেইল আইডি *', 'Email ID *')}
            </label>
            <input
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              required
              className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {t(lang, 'একাডেমিক সেশন', 'Academic Session')}
            </label>
            <input
              type="text"
              value={form.academic_session}
              onChange={(e) => setForm({ ...form, academic_session: e.target.value })}
              className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {t(lang, 'হেডমাস্টার / প্রধান শিক্ষকের নাম', 'Headmaster Name')}
            </label>
            <input
              type="text"
              value={form.principal_name}
              onChange={(e) => setForm({ ...form, principal_name: e.target.value })}
              className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {t(lang, 'স্কুল রেজিস্ট্রেশন নাম্বার (সব ফর্ম, এডমিট, মার্কশিট ও TC-তে দেখাবে)', 'School Registration Number (Shown on Forms, Admit, Marksheet & TC)')}
            </label>
            <input
              type="text"
              value={form.registration_no || ''}
              onChange={(e) => setForm({ ...form, registration_no: e.target.value })}
              placeholder={t(lang, 'যেমন: WB-REG-2026-0145 বা DISE Code', 'e.g. WB-REG-2026-0145 or DISE Code')}
              className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg font-mono"
            />
          </div>

          {/* Headmaster Signature Upload */}
          <div className="md:col-span-2 bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="space-y-1.5 flex-1">
              <div className="flex items-center gap-2">
                <PenLine className="w-4 h-4 text-[#0D3440]" />
                <label className="text-xs font-bold text-slate-900">
                  {t(
                    lang,
                    'হেডমাস্টারের সিগনেচার আপলোড (এডমিশন ফর্ম, এডমিট, মার্কশিট ও আই কার্ড)',
                    'Headmaster Signature (Auto-placed on Admission Form, Admit Card, Marksheet & ID Card)'
                  )}
                </label>
              </div>
              <p className="text-[11px] text-slate-500">
                {t(
                  lang,
                  'সাদা কাগজে স্বাক্ষর করে বা ট্রান্সপারেন্ট PNG ছবি আপলোড করুন—সব ডকুমেন্টের সিগনেচার লাইনের ওপর সঠিকভাবে বসে যাবে।',
                  'Upload a clear signature on white paper or a transparent PNG—it automatically blends and fits above the Headmaster signature line.'
                )}
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleSignatureUpload}
                  className="text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border file:border-slate-200 file:bg-white file:text-xs file:font-medium hover:file:bg-slate-100"
                />
                {form.headmaster_signature_url && (
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, headmaster_signature_url: '' })}
                    className="px-2.5 py-1 text-[11px] font-medium text-red-600 border border-red-200 bg-white rounded hover:bg-red-50"
                  >
                    {t(lang, 'সিগনেচার মুছুন', 'Remove Signature')}
                  </button>
                )}
              </div>
            </div>

            <div className="w-full sm:w-48 bg-white border border-slate-200 rounded-lg p-2.5 flex flex-col items-center justify-end shrink-0">
              <div className="h-12 w-full flex items-end justify-center pb-1">
                {form.headmaster_signature_url ? (
                  <img
                    src={form.headmaster_signature_url}
                    alt="Headmaster Signature Preview"
                    className="max-h-11 max-w-full object-contain mix-blend-multiply"
                  />
                ) : (
                  <span className="text-[11px] text-slate-400">
                    {t(lang, 'সিগনেচার প্রিভিউ', 'Signature Preview')}
                  </span>
                )}
              </div>
              <div className="w-full border-t border-slate-400 pt-1 text-center text-[10px] font-semibold text-slate-700 truncate">
                Headmaster ({form.principal_name || 'Head'})
              </div>
            </div>
          </div>
        </div>

        {/* QR / UPI Payment Collection Settings */}
        <div className="border-t border-slate-100 pt-5 space-y-4">
          <div className="flex items-center gap-2">
            <QrCode className="w-4 h-4 text-[#0D3440]" />
            <div>
              <h3 className="text-sm font-bold text-slate-950">
                {t(lang, 'QR পেমেন্ট সেটিংস (UPI / Merchant QR)', 'QR Payment Settings (UPI / Merchant QR)')}
              </h3>
              <p className="text-[11px] text-slate-500">
                {t(
                  lang,
                  'স্কুলের UPI ID দিলে প্রতিটি ছাত্রের নির্ধারিত টাকার অটোমেটিক ডাইনামিক QR তৈরি হবে (GPay, PhonePe, Paytm সাপোর্টেড)। চাইলে নিজের ব্যাংকের QR ছবিও আপলোড করতে পারেন।',
                  'Enter your school UPI ID to generate dynamic amount-filled QR codes (GPay, PhonePe, Paytm), or optionally upload your static merchant QR image.'
                )}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start bg-slate-50 border border-slate-200 rounded-xl p-4">
            <div className="md:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {t(lang, 'স্কুল UPI ID (VPA)', 'School UPI ID (VPA)')}
                </label>
                <input
                  type="text"
                  value={form.upi_id || ''}
                  onChange={(e) => setForm({ ...form, upi_id: e.target.value })}
                  placeholder="e.g. schoolname@sbi or 9830012345@ybl"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {t(lang, 'ব্যাংক / অ্যাকাউন্টের নাম (Payee Name)', 'Account / Payee Name')}
                </label>
                <input
                  type="text"
                  value={form.upi_payee_name || ''}
                  onChange={(e) => setForm({ ...form, upi_payee_name: e.target.value })}
                  placeholder={form.school_name}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-emerald-900 mb-1">
                  {t(lang, 'অনলাইন এডমিশন ফি (₹) — ০ হলে ফ্রি', 'Online Admission Fee (₹) — 0 for Free')}
                </label>
                <input
                  type="number"
                  min={0}
                  step="1"
                  value={form.admission_fee_amount ?? 0}
                  onChange={(e) =>
                    setForm({ ...form, admission_fee_amount: Math.max(0, Number(e.target.value) || 0) })
                  }
                  placeholder="e.g. 500"
                  className="w-full px-3 py-2 text-sm border border-emerald-300 rounded-lg bg-white font-mono font-bold text-emerald-950"
                />
                <p className="mt-1 text-[11px] text-emerald-800">
                  {t(
                    lang,
                    '০-এর বেশি ফি সেট করলে পেমেন্ট ও UTR নাম্বার না দেওয়া পর্যন্ত কেউ অনলাইন ফর্ম সাবমিট করতে পারবে না।',
                    'When set above ₹0, applicants cannot submit the online form until they pay and enter a valid UTR reference.'
                  )}
                </p>
              </div>
              <div>
                <label className="block text-xs font-semibold text-emerald-900 mb-1">
                  {t(lang, 'এডমিশন ফি নির্দেশনা / নোট', 'Admission Fee Note / Instructions')}
                </label>
                <input
                  type="text"
                  value={form.admission_fee_note || ''}
                  onChange={(e) => setForm({ ...form, admission_fee_note: e.target.value })}
                  placeholder={t(
                    lang,
                    'যেমন: QR স্ক্যান করে পেমেন্ট করে UTR নাম্বার দিন',
                    'e.g. Scan QR to pay & enter UTR reference number'
                  )}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                />
              </div>

              <div className="sm:col-span-2 pt-1 space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  {t(lang, 'অথবা কাস্টম ব্যাংক/PhonePe/GPay QR ছবি আপলোড করুন (ঐচ্ছিক)', 'Or Upload Custom Bank/Merchant QR Image (Optional)')}
                </label>
                <div className="flex flex-wrap items-center gap-3">
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handlePaymentQrUpload}
                    className="text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border file:border-slate-200 file:bg-white file:text-xs file:font-medium hover:file:bg-slate-100"
                  />
                  {form.payment_qr_url && (
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, payment_qr_url: '' })}
                      className="px-2.5 py-1 text-[11px] font-medium text-red-600 border border-red-200 bg-white rounded hover:bg-red-50"
                    >
                      {t(lang, 'QR ছবি মুছুন', 'Remove QR Image')}
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="md:col-span-4 flex flex-col items-center justify-center bg-white border border-slate-200 rounded-lg p-3">
              {upiPreviewQr || form.payment_qr_url ? (
                <>
                  <img
                    src={upiPreviewQr || form.payment_qr_url}
                    alt="Payment QR Preview"
                    className="w-28 h-28 object-contain"
                  />
                  <span className="mt-1.5 text-[10px] font-mono text-slate-500 text-center">
                    {upiPreviewQr
                      ? t(lang, 'লাইভ ডাইনামিক UPI QR প্রিভিউ', 'Live Dynamic UPI QR')
                      : t(lang, 'আপলোড করা QR ছবি', 'Uploaded Merchant QR')}
                  </span>
                </>
              ) : (
                <div className="py-6 text-center text-[11px] text-slate-400">
                  {t(lang, 'UPI ID দিন বা QR ছবি আপলোড করুন', 'Add UPI ID or upload QR')}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 bg-[#0D3440] text-white text-xs font-semibold rounded-lg hover:bg-[#092730] disabled:opacity-50 flex items-center gap-2"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? t(lang, 'সেভ হচ্ছে...', 'Saving...') : t(lang, 'সেটিংস সেভ ও সিঙ্ক করুন', 'Save & Sync Settings')}</span>
          </button>
        </div>
      </form>

      {/* Admin Multi-Email & Account Access */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3">
          <KeyRound className="w-5 h-5 text-slate-700" />
          <div>
            <h3 className="text-base font-bold text-slate-950">
              {t(lang, 'এডমিন ইমেইল ও অ্যাকাউন্ট অ্যাক্সেস', 'Admin Multi-Email & Account Access')}
            </h3>
            <p className="text-xs text-slate-500">
              {t(
                lang,
                'এডমিন লগইনের জন্য যেকোনো ইমেইল (Gmail, অফিস মেল ইত্যাদি) যুক্ত করুন ও পাসওয়ার্ড পরিবর্তন করুন। তালিকাভুক্ত যেকোনো ইমেইল দিয়ে লগইন করা যাবে।',
                'Configure primary admin email and add any number of extra email addresses (Gmail, office mail, etc.) for admin portal sign-in.'
              )}
            </p>
          </div>
        </div>

        <form onSubmit={handleSaveAdminAccount} className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {t(lang, 'এডমিন ইউজারনেম', 'Admin Username')}
            </label>
            <input
              type="text"
              value={adminUsername}
              onChange={(e) => setAdminUsername(e.target.value)}
              required
              className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {t(lang, 'প্রাইমারি এডমিন ইমেইল (যেকোনো মেল)', 'Primary Admin Email (Any Mail)')}
            </label>
            <input
              type="email"
              value={adminEmail}
              onChange={(e) => setAdminEmail(e.target.value)}
              placeholder="yourmail@gmail.com"
              className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {t(lang, 'এডমিনের প্রদর্শিত নাম', 'Admin Display Name')}
            </label>
            <input
              type="text"
              value={adminDisplayName}
              onChange={(e) => setAdminDisplayName(e.target.value)}
              required
              className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {t(lang, 'নতুন পাসওয়ার্ড (পরিবর্তন করতে চাইলে)', 'New Password (Optional)')}
            </label>
            <input
              type="password"
              value={adminNewPassword}
              onChange={(e) => setAdminNewPassword(e.target.value)}
              minLength={6}
              placeholder="••••••"
              className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>

          <div className="md:col-span-2 flex justify-end">
            <button
              type="submit"
              disabled={savingAdmin}
              className="px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 disabled:opacity-50 flex items-center gap-1.5"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{savingAdmin ? t(lang, 'সেভ হচ্ছে...', 'Saving...') : t(lang, 'এডমিন তথ্য সেভ করুন', 'Save Admin Account')}</span>
            </button>
          </div>
        </form>

        <div className="pt-4 border-t border-slate-100 space-y-3">
          <div className="flex items-center gap-2">
            <Mail className="w-4 h-4 text-slate-600" />
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
              {t(lang, 'অতিরিক্ত অনুমোদিত এডমিন ইমেইলসমূহ', 'Additional Allowed Admin Emails')}
            </h4>
          </div>

          <form onSubmit={handleAddAdminEmail} className="flex flex-col sm:flex-row gap-2">
            <input
              type="email"
              value={newExtraEmail}
              onChange={(e) => setNewExtraEmail(e.target.value)}
              required
              placeholder={t(lang, 'যেকোনো ইমেইল দিন (যেমন: name@gmail.com)', 'Enter any email (e.g. name@gmail.com)')}
              className="flex-1 px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <input
              type="text"
              value={newExtraLabel}
              onChange={(e) => setNewExtraLabel(e.target.value)}
              placeholder={t(lang, 'লেবেল (ঐচ্ছিক)', 'Label (optional)')}
              className="sm:w-44 px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <button
              type="submit"
              className="px-4 py-2 bg-[#0D3440] text-white text-xs font-semibold rounded-lg hover:bg-[#092630] flex items-center justify-center gap-1.5 shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t(lang, 'ইমেইল যোগ করুন', 'Add Email')}</span>
            </button>
          </form>

          {extraEmails.length > 0 ? (
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
              {extraEmails.map((entry) => (
                <div key={entry.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <span className="font-mono font-semibold text-slate-900">{entry.email}</span>
                    {entry.label && (
                      <span className="ml-2 px-2 py-0.5 bg-slate-100 text-slate-600 rounded text-[10px]">
                        {entry.label}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveAdminEmail(entry.id)}
                    className="p-1.5 text-red-600 hover:bg-red-50 rounded"
                    title={t(lang, 'মুছে ফেলুন', 'Remove')}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-400">
              {t(
                lang,
                'এখনো কোনো অতিরিক্ত ইমেইল যুক্ত হয়নি। উপরের স্কুল ইমেইল ও প্রাইমারি ইমেইল দিয়েও লগইন করা যাবে।',
                'No extra emails added yet. School email and primary admin email also work for login.'
              )}
            </p>
          )}
        </div>
      </div>

      {/* Teacher ID & Password Management */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <UserCheck className="w-5 h-5 text-[#0D3440]" />
            <div>
              <h3 className="text-base font-bold text-slate-950">
                {t(lang, 'টিচারদের লগইন আইডি ও পাসওয়ার্ড তৈরি', 'Teacher ID & Password Management')}
              </h3>
              <p className="text-xs text-slate-500">
                {t(
                  lang,
                  'নতুন টিচারের লগইন আইডি/ইমেইল ও পাসওয়ার্ড তৈরি করুন অথবা বিদ্যমান টিচারদের আইডি ও পাসওয়ার্ড সেট/পরিবর্তন করুন।',
                  'Create login IDs and passwords for new teachers, or set and reset credentials for existing faculty members.'
                )}
              </p>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-md bg-slate-100 text-slate-700 font-mono text-[11px] font-semibold">
            {t(lang, `মোট টিচার: ${teachers.length}`, `Teachers: ${teachers.length}`)}
          </span>
        </div>

        {/* Create New Teacher Login Account */}
        <form
          onSubmit={handleCreateTeacherCreds}
          className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3"
        >
          <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
            <UserPlus className="w-4 h-4 text-[#0D3440]" />
            <span>{t(lang, 'নতুন টিচারের আইডি ও পাসওয়ার্ড তৈরি করুন', 'Create New Teacher ID & Password')}</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                {t(lang, 'টিচারের নাম *', 'Teacher Name *')}
              </label>
              <input
                type="text"
                value={newTeacherName}
                onChange={(e) => setNewTeacherName(e.target.value)}
                required
                placeholder={t(lang, 'যেমন: মো. করিম উদ্দিন', 'e.g. Md. Karim Uddin')}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                {t(lang, 'টিচার লগইন আইডি (ঐচ্ছিক)', 'Teacher Login ID (Optional)')}
              </label>
              <input
                type="text"
                value={newTeacherCode}
                onChange={(e) => setNewTeacherCode(e.target.value)}
                placeholder={t(lang, 'খালি রাখলে অটো (TCH-...)', 'Auto-generated if blank')}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white font-mono"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                {t(lang, 'টিচার ইমেইল (ঐচ্ছিক)', 'Teacher Email (Optional)')}
              </label>
              <input
                type="email"
                value={newTeacherEmail}
                onChange={(e) => setNewTeacherEmail(e.target.value)}
                placeholder="teacher@school.com"
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                {t(lang, 'ফোন নাম্বার (ঐচ্ছিক)', 'Phone (Optional)')}
              </label>
              <input
                type="text"
                value={newTeacherPhone}
                onChange={(e) => setNewTeacherPhone(e.target.value)}
                placeholder="+91 98..."
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white font-mono"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                {t(lang, 'পদবী', 'Designation')}
              </label>
              <input
                type="text"
                value={newTeacherDesignation}
                onChange={(e) => setNewTeacherDesignation(e.target.value)}
                placeholder="Assistant Teacher"
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                {t(lang, 'পাসওয়ার্ড * (কমপক্ষে ৬ অক্ষর)', 'Password * (Min 6 chars)')}
              </label>
              <div className="flex items-center gap-1.5">
                <div className="relative flex-1">
                  <input
                    type={showNewTeacherPassword ? 'text' : 'password'}
                    value={newTeacherPassword}
                    onChange={(e) => setNewTeacherPassword(e.target.value)}
                    required
                    minLength={6}
                    placeholder="••••••"
                    className="w-full pl-3 pr-8 py-2 text-xs border border-slate-200 rounded-lg bg-white font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewTeacherPassword((v) => !v)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                    title={t(lang, 'দেখুন/লুকান', 'Show/Hide')}
                  >
                    {showNewTeacherPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setNewTeacherPassword(generateStrongPinOrPassword());
                    setShowNewTeacherPassword(true);
                  }}
                  className="px-2.5 py-2 text-[11px] font-semibold border border-slate-200 bg-white rounded-lg hover:bg-slate-100 flex items-center gap-1 shrink-0"
                  title={t(lang, 'অটো পাসওয়ার্ড তৈরি', 'Generate Password')}
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>{t(lang, 'অটো', 'Gen')}</span>
                </button>
              </div>
            </div>
          </div>

          <div className="flex justify-end pt-1">
            <button
              type="submit"
              disabled={creatingTeacherCreds}
              className="px-4 py-2 bg-[#0D3440] text-white text-xs font-semibold rounded-lg hover:bg-[#092730] disabled:opacity-50 flex items-center gap-1.5"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>
                {creatingTeacherCreds
                  ? t(lang, 'তৈরি হচ্ছে...', 'Creating...')
                  : t(lang, 'টিচার আইডি ও পাসওয়ার্ড তৈরি করুন', 'Create Teacher ID & Password')}
              </span>
            </button>
          </div>
        </form>

        {/* Newly Created / Updated Credential Copy Card */}
        {lastIssuedCreds && (
          <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-emerald-950 space-y-0.5">
              <p className="font-bold">
                {t(lang, `টিচার লগইন তথ্য প্রস্তুত — ${lastIssuedCreds.name}`, `Teacher Credentials Ready — ${lastIssuedCreds.name}`)}
              </p>
              <p className="font-mono text-[11px]">
                {t(lang, 'লগইন আইডি:', 'Login ID:')} <span className="font-bold">{lastIssuedCreds.teacher_code}</span>
                {lastIssuedCreds.email ? ` | Email: ${lastIssuedCreds.email}` : ''} |{' '}
                {t(lang, 'পাসওয়ার্ড:', 'Password:')} <span className="font-bold">{lastIssuedCreds.password}</span>
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {lastIssuedCreds.phone && (
                <a
                  href={buildWhatsAppUrl(
                    lastIssuedCreds.phone,
                    [
                      `Assalamu Alaikum ${lastIssuedCreds.name},`,
                      `Your Teacher Portal login for ${settings.school_name}:`,
                      `Login ID: ${lastIssuedCreds.teacher_code}`,
                      lastIssuedCreds.email ? `Email: ${lastIssuedCreds.email}` : '',
                      `Password: ${lastIssuedCreds.password}`,
                    ]
                      .filter(Boolean)
                      .join('\n')
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 text-[11px] font-bold bg-[#16A34A] text-white rounded-lg hover:bg-[#15803D] flex items-center gap-1"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>{t(lang, 'হোয়াটসঅ্যাপে পাঠান', 'Send on WhatsApp')}</span>
                </a>
              )}
              <button
                type="button"
                onClick={() => {
                  const text = [
                    `Teacher Login (${settings.school_name})`,
                    `Name: ${lastIssuedCreds.name}`,
                    `Login ID: ${lastIssuedCreds.teacher_code}`,
                    lastIssuedCreds.email ? `Email: ${lastIssuedCreds.email}` : '',
                    `Password: ${lastIssuedCreds.password}`,
                  ]
                    .filter(Boolean)
                    .join('\n');
                  navigator.clipboard?.writeText(text).then(() => {
                    setCopiedCreds(true);
                    window.setTimeout(() => setCopiedCreds(false), 2500);
                  }).catch(() => {});
                }}
                className="px-3 py-1.5 text-[11px] font-semibold bg-white border border-emerald-300 text-emerald-900 rounded-lg hover:bg-emerald-100 flex items-center gap-1"
              >
                {copiedCreds ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedCreds ? t(lang, 'কপি হয়েছে', 'Copied') : t(lang, 'কপি করুন', 'Copy')}</span>
              </button>
              <button
                type="button"
                onClick={() => setLastIssuedCreds(null)}
                className="px-2.5 py-1.5 text-[11px] text-emerald-800 hover:underline"
              >
                {t(lang, 'বন্ধ', 'Dismiss')}
              </button>
            </div>
          </div>
        )}

        {/* Existing Teachers Credential List */}
        <div className="space-y-3 pt-1">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
              {t(lang, 'বিদ্যমান টিচারদের আইডি ও পাসওয়ার্ড তালিকা', 'Existing Teachers ID & Password Setup')}
            </h4>
            {teachers.length > 0 && (
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={teacherSearch}
                  onChange={(e) => setTeacherSearch(e.target.value)}
                  placeholder={t(lang, 'নাম, আইডি বা ইমেইল খুঁজুন...', 'Search name, ID or email...')}
                  className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg"
                />
              </div>
            )}
          </div>

          {filteredTeachers.length > 0 ? (
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
              {filteredTeachers.map((tc) => {
                const isEditing = editingTeacherId === tc.id;
                return (
                  <div key={tc.id} className="p-3.5 bg-white space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold text-slate-950">{tc.name}</span>
                          <span className="px-2 py-0.5 text-[10px] font-mono font-semibold bg-slate-100 text-slate-800 rounded">
                            {tc.teacher_code}
                          </span>
                          <span
                            className={`px-2 py-0.5 text-[10px] font-semibold rounded ${
                              tc.has_password
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-amber-50 text-amber-700 border border-amber-200'
                            }`}
                          >
                            {tc.has_password
                              ? t(lang, 'পাসওয়ার্ড সেট আছে', 'Password Set')
                              : t(lang, 'পাসওয়ার্ড নেই', 'No Password')}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {tc.designation}
                          {tc.email ? ` · ${tc.email}` : ''}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          isEditing ? setEditingTeacherId(null) : startEditingTeacherCreds(tc)
                        }
                        className="px-3 py-1.5 text-[11px] font-semibold border border-slate-200 rounded-lg text-slate-800 hover:bg-slate-50 shrink-0"
                      >
                        {isEditing
                          ? t(lang, 'বাতিল', 'Cancel')
                          : t(lang, 'আইডি / পাসওয়ার্ড সেট করুন', 'Set ID & Password')}
                      </button>
                    </div>

                    {isEditing && (
                      <form
                        onSubmit={(e) => handleUpdateTeacherCreds(e, tc)}
                        className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 bg-slate-50 border border-slate-200 rounded-lg p-3 items-end"
                      >
                        <div className="sm:col-span-3">
                          <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                            {t(lang, 'লগইন আইডি *', 'Login ID *')}
                          </label>
                          <input
                            type="text"
                            value={editTeacherCode}
                            onChange={(e) => setEditTeacherCode(e.target.value)}
                            required
                            className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded bg-white font-mono"
                          />
                        </div>
                        <div className="sm:col-span-3">
                          <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                            {t(lang, 'ইমেইল (ঐচ্ছিক)', 'Email (Optional)')}
                          </label>
                          <input
                            type="email"
                            value={editTeacherEmail}
                            onChange={(e) => setEditTeacherEmail(e.target.value)}
                            placeholder="teacher@school.com"
                            className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded bg-white"
                          />
                        </div>
                        <div className="sm:col-span-4">
                          <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                            {t(lang, 'নতুন পাসওয়ার্ড (পরিবর্তন না করলে খালি রাখুন)', 'New Password (blank to keep current)')}
                          </label>
                          <div className="flex items-center gap-1">
                            <div className="relative flex-1">
                              <input
                                type={showEditTeacherPassword ? 'text' : 'password'}
                                value={editTeacherPassword}
                                onChange={(e) => setEditTeacherPassword(e.target.value)}
                                minLength={6}
                                placeholder="••••••"
                                className="w-full pl-2.5 pr-7 py-1.5 text-xs border border-slate-200 rounded bg-white font-mono"
                              />
                              <button
                                type="button"
                                onClick={() => setShowEditTeacherPassword((v) => !v)}
                                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                              >
                                {showEditTeacherPassword ? (
                                  <EyeOff className="w-3.5 h-3.5" />
                                ) : (
                                  <Eye className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setEditTeacherPassword(generateStrongPinOrPassword());
                                setShowEditTeacherPassword(true);
                              }}
                              className="px-2 py-1.5 text-[10px] font-semibold border border-slate-200 bg-white rounded hover:bg-slate-100 shrink-0"
                            >
                              {t(lang, 'অটো', 'Gen')}
                            </button>
                          </div>
                        </div>
                        <div className="sm:col-span-2 flex justify-end">
                          <button
                            type="submit"
                            disabled={savingTeacherCreds}
                            className="w-full px-3 py-1.5 bg-slate-900 text-white text-xs font-semibold rounded hover:bg-slate-800 disabled:opacity-50"
                          >
                            {savingTeacherCreds ? t(lang, 'সেভ...', 'Saving...') : t(lang, 'সেভ করুন', 'Save')}
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-xs text-slate-400">
              {t(
                lang,
                'কোনো টিচার পাওয়া যায়নি। উপরের ফর্ম থেকে নতুন টিচার আইডি ও পাসওয়ার্ড তৈরি করুন।',
                'No teachers found. Create a new teacher login ID and password above.'
              )}
            </p>
          )}
        </div>
      </div>

      {/* Easy Database Management Panel */}
      <div className="bg-[#c5e6ed] border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <Database className="w-5 h-5 text-slate-700" />
            <div>
              <h3 className="text-sm font-bold text-slate-950">
                {t(lang, 'ডাটাবেজ ম্যানেজমেন্ট ও ব্যাকআপ', 'Database Management & Backup')}
              </h3>
              <p className="text-xs text-slate-500">
                {t(
                  lang,
                  'SQLite ডাটাবেজের সকল টেবিলের তথ্য দেখুন এবং এক ক্লিকে JSON ব্যাকআপ এক্সপোর্ট/রিস্টোর করুন।',
                  'Inspect live SQLite table counts and export or restore portable JSON database backups.'
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <input
              ref={backupInputRef}
              type="file"
              accept=".json"
              onChange={handleImportDatabase}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => backupInputRef.current?.click()}
              className="px-3.5 py-2 text-xs font-medium border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 flex items-center gap-1.5"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{t(lang, 'ব্যাকআপ রিস্টোর', 'Restore JSON')}</span>
            </button>
            <button
              type="button"
              onClick={handleExportDatabase}
              className="px-3.5 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{t(lang, 'ডাটাবেজ এক্সপোর্ট (.json)', 'Export DB Backup')}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
          {tablesSummary.map((item) => (
            <div key={item.table} className="border border-slate-200 rounded-lg p-3 bg-slate-50/50">
              <p className="text-[11px] font-mono text-slate-500 truncate">{item.table}</p>
              <p className="text-lg font-bold font-mono text-slate-950 tabular-nums mt-1">{item.count}</p>
            </div>
          ))}
        </div>
      </div>

      {/* 24/7 Always-Active Keep-Alive Setup */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <Server className="w-5 h-5 text-[#0D3440]" />
            <div>
              <h3 className="text-sm font-bold text-slate-950">
                {t(lang, '২৪/৭ পোর্টাল সবসময় সক্রিয় রাখার সেটআপ', '24/7 Always-Active Server Setup')}
              </h3>
              <p className="text-xs text-slate-500">
                {t(
                  lang,
                  'কেউ লগইন না থাকলেও এবং সব ব্রাউজার বন্ধ থাকলেও সার্ভার কখনো ঘুমাবে না — নিচের যেকোনো ১টি উপায় ব্যবহার করুন।',
                  'Keep the cloud server awake 24/7 even when nobody is logged in and all browsers are closed.'
                )}
              </p>
            </div>
          </div>

          <a
            href={keepAliveScriptUrl}
            download="Iqra_School_24x7_KeepAlive.bat"
            className="px-3.5 py-2 text-xs font-semibold bg-[#0D3440] text-white rounded-lg hover:bg-[#09242d] flex items-center gap-1.5 shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{t(lang, 'অফিস PC Keep-Alive ডাউনলোড', 'Download PC Keep-Alive (.bat)')}</span>
          </a>
        </div>

        <div className="space-y-2">
          <label className="block text-xs font-semibold text-slate-700">
            {t(lang, 'ফ্রি ২৪/৭ আপটাইম মনিটর পিং লিংক (UptimeRobot / Cron-job.org):', 'Free 24/7 Uptime Monitor URL (UptimeRobot / Cron-job.org):')}
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              readOnly
              value={pingUrl}
              className="flex-1 px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-800"
            />
            <button
              type="button"
              onClick={() => {
                const start = performance.now();
                fetch('/ping', { cache: 'no-store' })
                  .then((r) => {
                    const ms = Math.round(performance.now() - start);
                    setPingTestMsg(
                      r.ok
                        ? t(lang, `সার্ভার সক্রিয় (${ms}ms)`, `Server Active (${ms}ms)`)
                        : t(lang, 'সার্ভার সাড়া দিচ্ছে না', 'No response')
                    );
                  })
                  .catch(() => setPingTestMsg(t(lang, 'সংযোগ ব্যর্থ', 'Connection failed')));
              }}
              className="px-3.5 py-2 text-xs font-semibold border border-slate-300 bg-white rounded-lg hover:bg-slate-50 shrink-0"
            >
              {t(lang, 'পিং টেস্ট', 'Test Ping')}
            </button>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(pingUrl).then(() => {
                  setCopiedPingUrl(true);
                  window.setTimeout(() => setCopiedPingUrl(false), 2500);
                }).catch(() => {});
              }}
              className="px-4 py-2 text-xs font-semibold border border-slate-300 bg-white rounded-lg hover:bg-slate-50 flex items-center justify-center gap-1.5 shrink-0"
            >
              {copiedPingUrl ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedPingUrl ? t(lang, 'কপি হয়েছে', 'Copied') : t(lang, 'লিংক কপি করুন', 'Copy URL')}</span>
            </button>
          </div>
          {pingTestMsg && (
            <p className="text-xs font-semibold text-emerald-700">{pingTestMsg}</p>
          )}
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-600 leading-relaxed space-y-1">
            <p className="font-semibold text-slate-800">
              {t(lang, 'কেন প্রিভিউ ঘুমিয়ে যায় ও ২৪/৭ সচল রাখার উপায়:', 'Why dev preview sleeps & how to keep the Shared App awake 24/7:')}
            </p>
            <p>
              {t(
                lang,
                '১) AI Studio এডিটর (ais-dev লিংক) বন্ধ থাকলে বা দীর্ঘক্ষণ ব্যবহার না করলে গুগলের ডেভেলপমেন্ট কনটেইনার অটোমেটিক স্লিপ মোডে যায় — এটি এডিটরের প্রিভিউ নিয়ম। ২) স্কুলের নিয়মিত কাজের জন্য ডানদিকের উপরের "Share / Publish App" থেকে পাওয়া Shared App লিংক (ais-pre) ব্যবহার করুন। ৩) UptimeRobot.com বা Cron-job.org-এ উপরের /ping লিংকটি ৫ মিনিট পরপর সেট করে রাখলে অথবা অফিস পিসিতে Keep-Alive স্ক্রিপ্ট চালালে Shared App সবসময় জেগে থাকবে।',
                '1) The AI Studio dev preview (ais-dev) automatically suspends when the editor is closed or idle. 2) Use the published Shared App URL (ais-pre) for daily school work. 3) Set the /ping URL above on UptimeRobot.com / Cron-job.org (every 5 mins) or run the PC Keep-Alive script to keep the Shared App awake 24/7.'
              )}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
