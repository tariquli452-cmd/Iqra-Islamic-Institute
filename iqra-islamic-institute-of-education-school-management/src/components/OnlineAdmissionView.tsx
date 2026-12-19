import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import QRCode from 'qrcode';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Copy,
  CreditCard,
  FileText,
  Lock,
  LogIn,
  LogOut,
  Printer,
  QrCode,
  RotateCcw,
  School,
  Send,
  ShieldCheck,
  Smartphone,
  Upload,
  User,
  UserPlus,
} from 'lucide-react';
import { compressImageFile } from '../lib/api';
import { handleSmartPrint } from '../lib/printPdf';
import { BLOOD_GROUPS, CLASS_LABELS_BN, CLASS_LIST, t } from '../i18n';
import SchoolHeaderBlock from './SchoolHeaderBlock';
import type {
  AdmissionConfig,
  Language,
  OnlineAdmission,
  PublicApplicant,
  SchoolSettings,
} from '../types';

interface OnlineAdmissionViewProps {
  settings: SchoolSettings;
  lang: Language;
  onToggleLang: () => void;
  onBackToLogin: () => void;
}

async function applicantApiFetch<T>(
  url: string,
  token: string | null,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body && typeof options.body === 'string') {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  const res = await fetch(url, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  }
  return data as T;
}

export default function OnlineAdmissionView({
  settings: publicSettings,
  lang,
  onToggleLang,
  onBackToLogin,
}: OnlineAdmissionViewProps) {
  const printSheetRef = useRef<HTMLDivElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);

  // Isolated applicant auth state kept strictly in memory
  const [applicantToken, setApplicantToken] = useState<string | null>(null);
  const [applicant, setApplicant] = useState<PublicApplicant | null>(null);
  const [authTab, setAuthTab] = useState<'login' | 'register'>('register');
  const [authName, setAuthName] = useState('');
  const [authPhone, setAuthPhone] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authIdentifier, setAuthIdentifier] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');

  // Authenticated applicant portal state
  const [activeTab, setActiveTab] = useState<'form' | 'my_apps'>('form');
  const [config, setConfig] = useState<AdmissionConfig | null>(null);
  const [myApps, setMyApps] = useState<OnlineAdmission[]>([]);
  const [selectedPrintApp, setSelectedPrintApp] = useState<OnlineAdmission | null>(null);

  // Admission form fields
  const [name, setName] = useState('');
  const [className, setClassName] = useState<string>('Nursery');
  const [dob, setDob] = useState('');
  const [fatherName, setFatherName] = useState('');
  const [motherName, setMotherName] = useState('');
  const [fatherOccupation, setFatherOccupation] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [aadhaarNo, setAadhaarNo] = useState('');
  const [bloodGroup, setBloodGroup] = useState('O+');
  const [previousSchool, setPreviousSchool] = useState('');
  const [address, setAddress] = useState('');
  const [password, setPassword] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');

  const proofInputRef = useRef<HTMLInputElement>(null);

  // Strict 2-step flow when admission fee > 0: 'details' -> 'payment' (blocks submission until paid)
  const [admissionStep, setAdmissionStep] = useState<'details' | 'payment'>('details');

  // Admission fee payment fields (only digital paid modes allowed online)
  const [paymentMode, setPaymentMode] = useState<'UPI / QR' | 'Bank Transfer'>('UPI / QR');
  const [transactionRef, setTransactionRef] = useState('');
  const [payerNote, setPayerNote] = useState('');
  const [paymentProofUrl, setPaymentProofUrl] = useState('');
  const [paymentConfirmed, setPaymentConfirmed] = useState(false);
  const [upiCopied, setUpiCopied] = useState(false);
  const [paymentQrDataUrl, setPaymentQrDataUrl] = useState('');

  // Print QR for auto-generated admission form
  const [formQrDataUrl, setFormQrDataUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [error, setError] = useState('');

  const effectiveSettings = config?.school?.school_name ? config.school : publicSettings;
  const requiredFee = Math.max(0, Number(effectiveSettings.admission_fee_amount) || 0);
  const predictedRollNo = config?.nextRollByClass?.[className] || '01';
  const predictedSerial = config?.nextAdmissionSerial || 1;
  const predictedStudentCode = config?.nextStudentCode || '';
  const cleanedTxnRef = transactionRef.replace(/\s+/g, '');
  const isTxnRefValid =
    /^[A-Za-z0-9_-]{8,64}$/.test(cleanedTxnRef) && !/^(.)\1+$/.test(cleanedTxnRef);
  const isPaymentReady = requiredFee <= 0 || (isTxnRefValid && paymentConfirmed);

  const upiDeepLink = useMemo(() => {
    const upi = (effectiveSettings.upi_id || '').trim();
    if (!upi || requiredFee <= 0) return '';
    const pn = encodeURIComponent((effectiveSettings.upi_payee_name || effectiveSettings.school_name || 'School').trim());
    const tn = encodeURIComponent(`Admission Fee #${predictedSerial} ${name || ''}`.trim());
    return `upi://pay?pa=${encodeURIComponent(upi)}&pn=${pn}&am=${requiredFee}&cu=INR&tn=${tn}`;
  }, [effectiveSettings.upi_id, effectiveSettings.upi_payee_name, effectiveSettings.school_name, requiredFee, predictedSerial, name]);

  useEffect(() => {
    let active = true;
    if (!upiDeepLink) {
      setPaymentQrDataUrl('');
      return;
    }
    QRCode.toDataURL(upiDeepLink, {
      width: 240,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setPaymentQrDataUrl(url);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [upiDeepLink]);

  const loadApplicantPortal = async (token: string) => {
    const [cfg, apps] = await Promise.all([
      applicantApiFetch<AdmissionConfig>('/api/public/admission-config', token),
      applicantApiFetch<OnlineAdmission[]>('/api/public/my-admissions', token),
    ]);
    setConfig(cfg);
    setMyApps(apps);
  };

  useEffect(() => {
    if (!selectedPrintApp) {
      setFormQrDataUrl('');
      return;
    }
    let active = true;
    const payload = [
      'ONLINE ADMISSION FORM',
      `School: ${effectiveSettings.school_name}`,
      ...(effectiveSettings.registration_no?.trim() ? [`Reg. No: ${effectiveSettings.registration_no.trim()}`] : []),
      `Session: ${effectiveSettings.academic_session}`,
      `Admission No: #${selectedPrintApp.admission_serial || '-'}`,
      `Form No: ${selectedPrintApp.application_no}`,
      `Student ID: ${selectedPrintApp.student_code || 'PENDING'}`,
      `Roll No: ${selectedPrintApp.assigned_roll_no || '-'}`,
      `Name: ${selectedPrintApp.name}`,
      `Class: ${selectedPrintApp.class_name}`,
      `DOB: ${selectedPrintApp.dob}`,
      `Father: ${selectedPrintApp.father_name}`,
      `Phone: ${selectedPrintApp.phone}`,
      `Admission Fee: ₹${Number(selectedPrintApp.payment_amount || 0)} (${(selectedPrintApp.payment_status || 'free').toUpperCase()})`,
      ...(selectedPrintApp.transaction_ref ? [`UTR/Ref: ${selectedPrintApp.transaction_ref}`] : []),
    ].join('\n');

    QRCode.toDataURL(payload, {
      width: 220,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setFormQrDataUrl(url);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [selectedPrintApp, effectiveSettings]);

  const handleApplicantRegister = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError('');
    if (authPassword.length < 6) {
      setAuthError(t(lang, 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।', 'Password must be at least 6 characters.'));
      return;
    }
    setAuthBusy(true);
    try {
      const data = await applicantApiFetch<{ token: string; applicant: PublicApplicant }>(
        '/api/public/auth/register',
        null,
        {
          method: 'POST',
          body: JSON.stringify({
            name: authName.trim(),
            phone: authPhone.trim(),
            email: authEmail.trim(),
            password: authPassword,
          }),
        }
      );
      setApplicantToken(data.token);
      setApplicant(data.applicant);
      setPhone(data.applicant.phone);
      setEmail(data.applicant.email);
      setAuthPassword('');
      await loadApplicantPortal(data.token);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Registration failed');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleApplicantLogin = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthBusy(true);
    try {
      const data = await applicantApiFetch<{ token: string; applicant: PublicApplicant }>(
        '/api/public/auth/login',
        null,
        {
          method: 'POST',
          body: JSON.stringify({
            identifier: authIdentifier.trim(),
            password: authPassword,
          }),
        }
      );
      setApplicantToken(data.token);
      setApplicant(data.applicant);
      setPhone(data.applicant.phone);
      setEmail(data.applicant.email);
      setAuthPassword('');
      await loadApplicantPortal(data.token);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleApplicantLogout = () => {
    setApplicantToken(null);
    setApplicant(null);
    setConfig(null);
    setMyApps([]);
    setSelectedPrintApp(null);
    setError('');
  };

  const handlePhotoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const compressed = await compressImageFile(file, 320);
      setPhotoUrl(compressed);
    } catch {
      setError(t(lang, 'ছবি আপলোড করতে সমস্যা হয়েছে। অন্য ছবি দিন।', 'Failed to process photo.'));
    } finally {
      if (photoInputRef.current) photoInputRef.current.value = '';
    }
  };

  const handlePaymentProofUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const compressed = await compressImageFile(file, 480);
      setPaymentProofUrl(compressed);
    } catch {
      setError(
        t(lang, 'পেমেন্ট স্ক্রিনশট আপলোড করতে সমস্যা হয়েছে। অন্য ছবি দিন।', 'Failed to process payment screenshot.')
      );
    } finally {
      if (proofInputRef.current) proofInputRef.current.value = '';
    }
  };

  const resetAdmissionInputs = () => {
    setName('');
    setDob('');
    setFatherName('');
    setMotherName('');
    setFatherOccupation('');
    setAadhaarNo('');
    setBloodGroup('O+');
    setPreviousSchool('');
    setAddress('');
    setPassword('');
    setPhotoUrl('');
    setTransactionRef('');
    setPayerNote('');
    setPaymentProofUrl('');
    setPaymentConfirmed(false);
    setAdmissionStep('details');
    setError('');
  };

  const validateDetailsStep = (): boolean => {
    if (!name.trim() || !dob || !className || !fatherName.trim() || !phone.trim() || !address.trim()) {
      setError(
        t(
          lang,
          'শিক্ষার্থীর নাম, জন্মতারিখ, শ্রেণি, পিতার নাম, মোবাইল এবং ঠিকানা পূরণ করা বাধ্যতামূলক।',
          'Student Name, Date of Birth, Class, Father Name, Mobile, and Address are required.'
        )
      );
      return false;
    }
    if (phone.replace(/\D/g, '').length < 8) {
      setError(t(lang, 'অনুগ্রহ করে সঠিক মোবাইল / হোয়াটসঅ্যাপ নাম্বার দিন।', 'Please enter a valid mobile number.'));
      return false;
    }
    if (password && password.length < 6) {
      setError(
        t(lang, 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে অথবা খালি রাখুন।', 'Password must be 6+ chars (or leave blank).')
      );
      return false;
    }
    return true;
  };

  const handleProceedToPayment = (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (!validateDetailsStep()) return;
    if (requiredFee > 0) {
      setAdmissionStep('payment');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    void submitFinalAdmission();
  };

  const submitFinalAdmission = async () => {
    if (!applicantToken) return;
    setError('');

    if (!validateDetailsStep()) {
      setAdmissionStep('details');
      return;
    }

    if (requiredFee > 0) {
      if (!isTxnRefValid) {
        setError(
          t(
            lang,
            `অনুগ্রহ করে ₹${requiredFee} এডমিশন ফি পেমেন্ট করে সঠিক ৮+ অক্ষরের UTR / Transaction Reference নাম্বার দিন।`,
            `Please pay ₹${requiredFee} admission fee and enter a valid UTR / Transaction Reference Number (8+ characters).`
          )
        );
        return;
      }
      if (!paymentConfirmed) {
        setError(
          t(
            lang,
            'ফর্ম সাবমিট করার আগে পেমেন্ট সম্পন্ন করার নিশ্চিতকরণ বক্সে টিক দিন।',
            'Please tick the confirmation box to verify you have completed the admission fee payment.'
          )
        );
        return;
      }
    }

    setSubmitting(true);
    try {
      const created = await applicantApiFetch<OnlineAdmission>(
        '/api/public/admissions',
        applicantToken,
        {
          method: 'POST',
          body: JSON.stringify({
            name: name.trim(),
            class_name: className,
            dob,
            father_name: fatherName.trim(),
            mother_name: motherName.trim(),
            father_occupation: fatherOccupation.trim(),
            phone: phone.trim(),
            email: email.trim(),
            aadhaar_no: aadhaarNo.trim(),
            blood_group: bloodGroup,
            previous_school: previousSchool.trim(),
            address: address.trim(),
            password: password.trim(),
            photo_url: photoUrl,
            payment_mode: requiredFee > 0 ? paymentMode : 'Free',
            transaction_ref: requiredFee > 0 ? cleanedTxnRef.toUpperCase() : '',
            payer_note: payerNote.trim(),
            payment_confirmed: requiredFee > 0 ? paymentConfirmed : true,
            payment_proof_url: requiredFee > 0 ? paymentProofUrl : '',
          }),
        }
      );
      setSelectedPrintApp(created);
      resetAdmissionInputs();
      await loadApplicantPortal(applicantToken);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Submission failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitAdmission = async (e: FormEvent) => {
    e.preventDefault();
    await submitFinalAdmission();
  };

  const watermarkLines = Array.from({ length: 14 }, (_, i) => i);

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 py-6 px-4 sm:px-6 lg:px-8">
      <div className="max-w-5xl mx-auto space-y-5">
        {/* Top School Header */}
        <header className="no-print bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4 shadow-sm">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-12 h-12 rounded-xl border border-slate-200 bg-slate-50 p-1 shrink-0 flex items-center justify-center overflow-hidden">
              {effectiveSettings.logo_url ? (
                <img
                  src={effectiveSettings.logo_url}
                  alt={effectiveSettings.school_name}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain"
                />
              ) : (
                <School className="w-6 h-6 text-[#0D3440]" />
              )}
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold text-slate-950 truncate">
                {effectiveSettings.school_name}
              </h1>
              <p className="text-xs text-slate-600 truncate">
                {t(
                  lang,
                  `অনলাইন এডমিশন পোর্টাল · শিক্ষাবর্ষ ${effectiveSettings.academic_session}`,
                  `Online Admission Portal · Session ${effectiveSettings.academic_session}`
                )}
                {effectiveSettings.registration_no?.trim() ? ` · Reg: ${effectiveSettings.registration_no.trim()}` : ''}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onToggleLang}
              className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-slate-200 text-slate-700 hover:border-slate-400 hover:text-slate-950 transition-colors cursor-pointer"
            >
              {lang === 'bn' ? 'English' : 'বাংলা'}
            </button>
            {applicant && (
              <button
                type="button"
                onClick={handleApplicantLogout}
                className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 flex items-center gap-1.5 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{t(lang, 'লগআউট', 'Sign Out')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onBackToLogin}
              className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-slate-100 text-slate-800 hover:bg-slate-200 flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{t(lang, 'স্কুল লগইন', 'Portal Login')}</span>
            </button>
          </div>
        </header>

        {/* STEP 1: PUBLIC LOGIN / REGISTER */}
        {!applicant || !applicantToken ? (
          <div className="max-w-lg mx-auto bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-sm space-y-5">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-md">
                <Lock className="w-3.5 h-3.5" />
                <span>
                  {t(lang, 'অভিভাবক / শিক্ষার্থী এডমিশন লগইন', 'Applicant Admission Login')}
                </span>
              </div>
              <h2 className="text-xl font-bold text-slate-950 pt-1">
                {authTab === 'register'
                  ? t(lang, 'নতুন অ্যাকাউন্ট তৈরি করে ভর্তি হন', 'Create Account to Apply Online')
                  : t(lang, 'এডমিশন অ্যাকাউন্টে লগইন করুন', 'Sign In to Your Admission Account')}
              </h2>
              <p className="text-xs text-slate-600">
                {t(
                  lang,
                  'লগইন করার পর সার্ভার থেকে অটো সিরিয়াল নাম্বারসহ এডমিশন ফর্ম তৈরি হবে এবং যেকোনো সময় প্রিন্ট করতে পারবেন।',
                  'After signing in, your admission form is auto-generated with the next sequential server admission number so you can pay & print anytime.'
                )}
              </p>
            </div>

            {requiredFee > 0 && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-2.5 flex items-center justify-between text-xs">
                <span className="font-semibold text-emerald-900">
                  {t(lang, 'অনলাইন এডমিশন ফি:', 'Online Admission Fee:')}
                </span>
                <span className="font-mono text-sm font-extrabold text-emerald-950">
                  ₹{requiredFee.toLocaleString('en-IN')}
                </span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                onClick={() => {
                  setAuthTab('register');
                  setAuthError('');
                }}
                className={`py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                  authTab === 'register' ? 'bg-[#0D3440] text-white shadow-sm' : 'text-slate-600'
                }`}
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>{t(lang, 'নতুন রেজিস্ট্রেশন', 'Create Account')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthTab('login');
                  setAuthError('');
                }}
                className={`py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                  authTab === 'login' ? 'bg-[#0D3440] text-white shadow-sm' : 'text-slate-600'
                }`}
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>{t(lang, 'লগইন করুন', 'Sign In')}</span>
              </button>
            </div>

            {authError && (
              <div className="px-4 py-2.5 rounded-xl border border-red-200 bg-red-50 text-xs font-medium text-red-700">
                {authError}
              </div>
            )}

            {authTab === 'register' ? (
              <form onSubmit={handleApplicantRegister} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t(lang, 'শিক্ষার্থী বা অভিভাবকের নাম *', 'Student / Guardian Name *')}
                  </label>
                  <input
                    type="text"
                    required
                    value={authName}
                    onChange={(e) => setAuthName(e.target.value)}
                    placeholder={t(lang, 'পূর্ণ নাম লিখুন', 'Enter full name')}
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t(lang, 'মোবাইল / হোয়াটসঅ্যাপ নাম্বার *', 'Mobile / WhatsApp Number *')}
                  </label>
                  <input
                    type="tel"
                    required
                    value={authPhone}
                    onChange={(e) => setAuthPhone(e.target.value)}
                    placeholder="e.g. 9830012345"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t(lang, 'ইমেইল আইডি (ঐচ্ছিক)', 'Email Address (Optional)')}
                  </label>
                  <input
                    type="email"
                    value={authEmail}
                    onChange={(e) => setAuthEmail(e.target.value)}
                    placeholder="name@gmail.com"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t(lang, 'পাসওয়ার্ড তৈরি করুন (কমপক্ষে ৬ অক্ষর) *', 'Create Password (6+ chars) *')}
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={authPassword}
                    onChange={(e) => setAuthPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white"
                  />
                </div>
                <button
                  type="submit"
                  disabled={authBusy}
                  className="w-full py-3 rounded-xl bg-[#0D3440] hover:bg-[#092630] text-white text-sm font-semibold disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>
                    {authBusy
                      ? t(lang, 'তৈরি হচ্ছে...', 'Creating Account...')
                      : t(lang, 'অ্যাকাউন্ট তৈরি করে এগিয়ে যান', 'Create Account & Continue')}
                  </span>
                </button>
              </form>
            ) : (
              <form onSubmit={handleApplicantLogin} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t(lang, 'মোবাইল নাম্বার অথবা ইমেইল *', 'Mobile Number or Email *')}
                  </label>
                  <input
                    type="text"
                    required
                    value={authIdentifier}
                    onChange={(e) => setAuthIdentifier(e.target.value)}
                    placeholder="e.g. 9830012345 or name@gmail.com"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t(lang, 'পাসওয়ার্ড *', 'Password *')}
                  </label>
                  <input
                    type="password"
                    required
                    value={authPassword}
                    onChange={(e) => setAuthPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white"
                  />
                </div>
                <button
                  type="submit"
                  disabled={authBusy}
                  className="w-full py-3 rounded-xl bg-[#0D3440] hover:bg-[#092630] text-white text-sm font-semibold disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
                >
                  <LogIn className="w-4 h-4" />
                  <span>
                    {authBusy ? t(lang, 'লগইন হচ্ছে...', 'Signing In...') : t(lang, 'লগইন করুন', 'Sign In')}
                  </span>
                </button>
              </form>
            )}
          </div>
        ) : selectedPrintApp ? (
          /* AUTO-GENERATED OFFICIAL PRINTABLE A4 ADMISSION FORM */
          <div className="space-y-4">
            <div className="no-print bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" />
                <div>
                  <p className="text-sm font-bold text-emerald-950">
                    {t(
                      lang,
                      `অটো-জেনারেটেড এডমিশন ফর্ম #${selectedPrintApp.admission_serial || ''} তৈরি হয়েছে!`,
                      `Auto-Generated Admission Form #${selectedPrintApp.admission_serial || ''} Ready!`
                    )}
                  </p>
                  <p className="text-xs text-emerald-800 font-mono">
                    {selectedPrintApp.application_no} · ID: {selectedPrintApp.student_code} · Roll:{' '}
                    {selectedPrintApp.assigned_roll_no || '—'} ·{' '}
                    {selectedPrintApp.status.toUpperCase()}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={printing}
                  onClick={async () => {
                    setPrinting(true);
                    try {
                      await handleSmartPrint(
                        printSheetRef.current,
                        `admission_form_${selectedPrintApp.student_code || selectedPrintApp.application_no}.pdf`
                      );
                    } finally {
                      setPrinting(false);
                    }
                  }}
                  className="px-4 py-2 text-xs font-semibold bg-[#0D3440] text-white rounded-lg hover:bg-[#092630] flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>{printing ? t(lang, 'তৈরি হচ্ছে...', 'Preparing...') : t(lang, 'ফর্ম প্রিন্ট / Save A4 PDF', 'Print / Save A4 Form')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedPrintApp(null);
                    setActiveTab('my_apps');
                  }}
                  className="px-3.5 py-2 text-xs font-semibold border border-slate-300 bg-white text-slate-800 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  {t(lang, 'আমার আবেদনসমূহ', 'My Applications')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedPrintApp(null);
                    setActiveTab('form');
                  }}
                  className="px-3.5 py-2 text-xs font-semibold border border-slate-300 bg-white text-slate-800 rounded-lg hover:bg-slate-50 flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{t(lang, 'নতুন ভর্তি ফর্ম', 'New Admission')}</span>
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <div
                ref={printSheetRef}
                className="a4-sheet border border-slate-300 mx-auto bg-white p-[12mm] print-container relative"
              >
                {/* Background Watermark */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none select-none absolute inset-0 overflow-hidden opacity-[0.04] flex flex-col justify-between py-4"
                >
                  {watermarkLines.map((i) => (
                    <div
                      key={i}
                      className="whitespace-nowrap text-xs font-bold tracking-[0.25em] uppercase text-slate-900 -rotate-12"
                    >
                      {`${effectiveSettings.school_name} · `.repeat(4)}
                    </div>
                  ))}
                </div>

                <div className="relative z-10 flex flex-col min-h-[270mm] justify-between">
                  <div className="space-y-4">
                    <SchoolHeaderBlock
                      settings={effectiveSettings}
                      documentTitle={`STUDENT ADMISSION FORM · #${selectedPrintApp.admission_serial || ''}`}
                    />

                    {/* Auto Serial Strip */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs border border-slate-400 bg-slate-50 p-2.5">
                      <div>
                        <span className="text-[10px] uppercase text-slate-500 block">Admission No.</span>
                        <span className="font-mono font-extrabold text-sm text-[#0D3440]">
                          #{selectedPrintApp.admission_serial || '—'}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] uppercase text-slate-500 block">Student ID</span>
                        <span className="font-mono font-bold text-slate-950">
                          {selectedPrintApp.student_code || selectedPrintApp.application_no}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] uppercase text-slate-500 block">Auto Roll No.</span>
                        <span className="font-mono font-bold text-slate-950">
                          {selectedPrintApp.assigned_roll_no || '—'}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] uppercase text-slate-500 block">Admission Date</span>
                        <span className="font-mono font-semibold text-slate-900">
                          {selectedPrintApp.created_at.slice(0, 10)}
                        </span>
                      </div>
                    </div>

                    {/* Details Table + Passport Photo */}
                    <div className="grid grid-cols-[1fr_118px] gap-4 items-start">
                      <table className="w-full text-xs border-collapse border border-slate-400">
                        <tbody>
                          <tr>
                            <td className="border border-slate-400 bg-slate-50 px-2.5 py-2 font-semibold text-slate-700 w-36">
                              Form / App. No.
                            </td>
                            <td className="border border-slate-400 px-2.5 py-2 font-mono font-bold text-slate-950">
                              {selectedPrintApp.application_no}
                            </td>
                          </tr>
                          <tr>
                            <td className="border border-slate-400 bg-slate-50 px-2.5 py-2 font-semibold text-slate-700">
                              Student Full Name
                            </td>
                            <td className="border border-slate-400 px-2.5 py-2 font-bold text-slate-950 text-sm">
                              {selectedPrintApp.name}
                            </td>
                          </tr>
                          <tr>
                            <td className="border border-slate-400 bg-slate-50 px-2.5 py-2 font-semibold text-slate-700">
                              Class
                            </td>
                            <td className="border border-slate-400 px-2.5 py-2 font-semibold text-slate-900">
                              {selectedPrintApp.class_name}
                            </td>
                          </tr>
                          <tr>
                            <td className="border border-slate-400 bg-slate-50 px-2.5 py-2 font-semibold text-slate-700">
                              Date of Birth
                            </td>
                            <td className="border border-slate-400 px-2.5 py-2 font-mono text-slate-900">
                              {selectedPrintApp.dob}
                            </td>
                          </tr>
                          <tr>
                            <td className="border border-slate-400 bg-slate-50 px-2.5 py-2 font-semibold text-slate-700">
                              Father&apos;s Name
                            </td>
                            <td className="border border-slate-400 px-2.5 py-2 text-slate-900">
                              {selectedPrintApp.father_name}
                            </td>
                          </tr>
                          <tr>
                            <td className="border border-slate-400 bg-slate-50 px-2.5 py-2 font-semibold text-slate-700">
                              Mother&apos;s Name
                            </td>
                            <td className="border border-slate-400 px-2.5 py-2 text-slate-900">
                              {selectedPrintApp.mother_name || '—'}
                            </td>
                          </tr>
                          <tr>
                            <td className="border border-slate-400 bg-slate-50 px-2.5 py-2 font-semibold text-slate-700">
                              Father&apos;s Occupation
                            </td>
                            <td className="border border-slate-400 px-2.5 py-2 text-slate-900">
                              {selectedPrintApp.father_occupation || '—'}
                            </td>
                          </tr>
                          <tr>
                            <td className="border border-slate-400 bg-slate-50 px-2.5 py-2 font-semibold text-slate-700">
                              Phone / WhatsApp
                            </td>
                            <td className="border border-slate-400 px-2.5 py-2 font-mono text-slate-900">
                              {selectedPrintApp.phone}
                            </td>
                          </tr>
                          <tr>
                            <td className="border border-slate-400 bg-slate-50 px-2.5 py-2 font-semibold text-slate-700">
                              Email / Blood Group
                            </td>
                            <td className="border border-slate-400 px-2.5 py-2 text-slate-900">
                              {selectedPrintApp.email || '—'} · Blood: <strong>{selectedPrintApp.blood_group || '—'}</strong>
                            </td>
                          </tr>
                          <tr>
                            <td className="border border-slate-400 bg-slate-50 px-2.5 py-2 font-semibold text-slate-700">
                              Aadhaar Number
                            </td>
                            <td className="border border-slate-400 px-2.5 py-2 font-mono text-slate-900">
                              {selectedPrintApp.aadhaar_no || '—'}
                            </td>
                          </tr>
                          <tr>
                            <td className="border border-slate-400 bg-slate-50 px-2.5 py-2 font-semibold text-slate-700">
                              Previous School
                            </td>
                            <td className="border border-slate-400 px-2.5 py-2 text-slate-900">
                              {selectedPrintApp.previous_school || '—'}
                            </td>
                          </tr>
                          <tr>
                            <td className="border border-slate-400 bg-slate-50 px-2.5 py-2 font-semibold text-slate-700">
                              Full Address
                            </td>
                            <td className="border border-slate-400 px-2.5 py-2 text-slate-900">
                              {selectedPrintApp.address}
                            </td>
                          </tr>
                        </tbody>
                      </table>

                      <div className="flex flex-col items-center gap-3">
                        <div className="w-[108px] h-[132px] border-2 border-slate-500 bg-slate-50 flex items-center justify-center overflow-hidden">
                          {selectedPrintApp.photo_url ? (
                            <img
                              src={selectedPrintApp.photo_url}
                              alt={selectedPrintApp.name}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="text-center text-slate-400">
                              <User className="w-8 h-8 mx-auto mb-1" />
                              <span className="text-[9px] font-semibold uppercase">Photo</span>
                            </div>
                          )}
                        </div>
                        {formQrDataUrl && (
                          <div className="border border-slate-400 bg-white p-1 flex flex-col items-center">
                            <img src={formQrDataUrl} alt="Form QR" className="w-24 h-24 object-contain" />
                            <span className="text-[8px] font-mono font-bold text-slate-600 mt-0.5">
                              SCAN TO VERIFY
                            </span>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Admission Fee Payment Box */}
                    <div className="border border-slate-400 bg-slate-50/80 p-3 text-xs grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div>
                        <span className="text-[10px] uppercase text-slate-500 block">Admission Fee</span>
                        <span className="font-mono font-bold text-slate-950">
                          {Number(selectedPrintApp.payment_amount || 0) > 0
                            ? `₹${Number(selectedPrintApp.payment_amount).toLocaleString('en-IN')}`
                            : 'Free'}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] uppercase text-slate-500 block">Payment Mode</span>
                        <span className="font-semibold text-slate-900">
                          {selectedPrintApp.payment_mode || 'Free'}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] uppercase text-slate-500 block">UTR / Ref No.</span>
                        <span className="font-mono font-semibold text-slate-900">
                          {selectedPrintApp.transaction_ref || '—'}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] uppercase text-slate-500 block">Payment / Form Status</span>
                        <span className="font-bold uppercase text-[#0D3440]">
                          {(selectedPrintApp.payment_status || 'free').replace('_', ' ')} · {selectedPrintApp.status}
                        </span>
                      </div>
                    </div>

                    <p className="text-[11px] text-slate-600 leading-relaxed pt-1">
                      Declaration: I hereby declare that the information provided above is true and correct. Please submit this printed form along with copies of Birth Certificate, Aadhaar Card, and Passport Photos at the school office.
                    </p>
                  </div>

                  {/* Signature Row */}
                  <div className="pt-8 grid grid-cols-3 gap-6 text-center text-xs text-slate-700 items-end">
                    <div>
                      <div className="h-12" />
                      <div className="border-t border-slate-500 pt-1.5 font-medium">
                        Student / Guardian Signature
                      </div>
                    </div>
                    <div>
                      <div className="h-12" />
                      <div className="border-t border-slate-500 pt-1.5 font-medium">
                        Admission Officer
                      </div>
                    </div>
                    <div>
                      <div className="h-12 flex items-end justify-center pb-1">
                        {effectiveSettings.headmaster_signature_url && (
                          <img
                            src={effectiveSettings.headmaster_signature_url}
                            alt="Headmaster Signature"
                            className="max-h-11 max-w-[140px] object-contain mix-blend-multiply"
                          />
                        )}
                      </div>
                      <div className="border-t border-slate-500 pt-1.5 font-medium">
                        Headmaster ({effectiveSettings.principal_name})
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        ) : (
          /* STEP 2: SIGNED-IN APPLICANT DASHBOARD (FORM + MY APPLICATIONS) */
          <div className="space-y-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 shadow-sm">
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setActiveTab('form')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                      activeTab === 'form' ? 'bg-[#0D3440] text-white shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    {t(lang, 'নতুন এডমিশন ফর্ম', 'New Admission Form')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('my_apps')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                      activeTab === 'my_apps' ? 'bg-[#0D3440] text-white shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    {t(lang, `আমার ফর্মসমূহ (${myApps.length})`, `My Applications (${myApps.length})`)}
                  </button>
                </div>
                <span className="text-xs text-slate-600">
                  {t(lang, 'স্বাগতম:', 'Signed in as:')} <strong className="text-slate-950">{applicant.name}</strong> ({applicant.phone})
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 font-mono font-bold text-[#0D3440]">
                  {t(lang, `পরবর্তী ফর্ম নং: #${predictedSerial}`, `Next Form No: #${predictedSerial}`)}
                </span>
                <span className="px-2.5 py-1 rounded-lg border border-emerald-200 bg-emerald-50 font-semibold text-emerald-900">
                  {requiredFee > 0
                    ? `${t(lang, 'এডমিশন ফি:', 'Fee:')} ₹${requiredFee.toLocaleString('en-IN')}`
                    : t(lang, 'এডমিশন ফি: ফ্রি', 'Fee: Free')}
                </span>
              </div>
            </div>

            {activeTab === 'my_apps' ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3 shadow-sm">
                <h2 className="text-base font-bold text-slate-950">
                  {t(lang, 'আপনার জমা দেওয়া এডমিশন ফর্মসমূহ', 'Your Submitted Admission Forms')}
                </h2>
                {myApps.length === 0 ? (
                  <p className="text-xs text-slate-500 py-8 text-center">
                    {t(
                      lang,
                      'এখনো কোনো ফর্ম জমা দেওয়া হয়নি। "নতুন এডমিশন ফর্ম" ট্যাব থেকে আবেদন করুন।',
                      'No admission forms submitted yet. Switch to "New Admission Form" to apply.'
                    )}
                  </p>
                ) : (
                  <div className="space-y-3">
                    {myApps.map((app) => (
                      <div
                        key={app.id}
                        className="border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 bg-slate-50/40"
                      >
                        <div className="space-y-1 text-xs">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-bold text-[#0D3440]">
                              #{app.admission_serial || '—'} · {app.application_no}
                            </span>
                            <span className="font-bold text-slate-950 text-sm">{app.name}</span>
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                app.status === 'approved'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : app.status === 'rejected'
                                  ? 'bg-red-100 text-red-700'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {app.status}
                            </span>
                          </div>
                          <p className="text-slate-600">
                            ID: <span className="font-mono font-semibold">{app.student_code}</span> · Roll:{' '}
                            <span className="font-mono font-semibold">{app.assigned_roll_no || '—'}</span> · Class:{' '}
                            <strong>{app.class_name}</strong> · Fee:{' '}
                            <strong>
                              {Number(app.payment_amount || 0) > 0
                                ? `₹${Number(app.payment_amount).toLocaleString('en-IN')} (${app.payment_status || 'submitted'})`
                                : 'Free'}
                            </strong>
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setSelectedPrintApp(app)}
                          className="px-3.5 py-2 text-xs font-semibold bg-[#0D3440] text-white rounded-lg hover:bg-[#092630] flex items-center gap-1.5 cursor-pointer"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>{t(lang, 'ফর্ম দেখুন ও প্রিন্ট করুন', 'View / Print Form')}</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6 shadow-sm">
                {/* Step Indicator */}
                {requiredFee > 0 && (
                  <div className="grid grid-cols-3 gap-2 text-xs">
                    <div
                      className={`rounded-xl border px-3 py-2 flex items-center gap-2 font-semibold ${
                        admissionStep === 'details'
                          ? 'border-[#0D3440] bg-[#0D3440] text-white'
                          : 'border-emerald-300 bg-emerald-50 text-emerald-900'
                      }`}
                    >
                      <span className="w-5 h-5 rounded-full bg-white/20 flex items-center justify-center text-[11px] font-bold">
                        {admissionStep === 'payment' ? '✓' : '1'}
                      </span>
                      <span className="truncate">{t(lang, '১. ফর্ম পূরণ', '1. Fill Details')}</span>
                    </div>
                    <div
                      className={`rounded-xl border px-3 py-2 flex items-center gap-2 font-semibold ${
                        admissionStep === 'payment'
                          ? 'border-emerald-700 bg-emerald-700 text-white'
                          : 'border-slate-200 bg-slate-50 text-slate-500'
                      }`}
                    >
                      <span className="w-5 h-5 rounded-full bg-white/20 flex items-center justify-center text-[11px] font-bold">
                        2
                      </span>
                      <span className="truncate">{t(lang, `২. পেমেন্ট (₹${requiredFee})`, `2. Pay Fee (₹${requiredFee})`)}</span>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-slate-50 text-slate-400 px-3 py-2 flex items-center gap-2 font-semibold">
                      <span className="w-5 h-5 rounded-full bg-slate-200 text-slate-500 flex items-center justify-center text-[11px] font-bold">
                        3
                      </span>
                      <span className="truncate">{t(lang, '৩. ফর্ম সাবমিট ও প্রিন্ট', '3. Submit & Print')}</span>
                    </div>
                  </div>
                )}

                {error && (
                  <div className="px-4 py-3 rounded-xl border border-red-200 bg-red-50 text-xs font-medium text-red-700">
                    {error}
                  </div>
                )}

                {requiredFee > 0 && admissionStep === 'payment' ? (
                  /* STEP 2: MANDATORY PAYMENT GATE — FORM CANNOT SUBMIT UNTIL PAID */
                  <form onSubmit={handleSubmitAdmission} className="space-y-5">
                    <div className="border border-amber-300 bg-amber-50 rounded-xl p-3.5 flex items-start gap-2.5 text-xs text-amber-950">
                      <Lock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                      <div>
                        <p className="font-bold">
                          {t(
                            lang,
                            'পেমেন্ট সম্পন্ন না করা পর্যন্ত এডমিশন ফর্ম সাবমিট হবে না।',
                            'Your admission form will NOT be submitted until the admission fee payment is completed.'
                          )}
                        </p>
                        <p className="text-amber-900 mt-0.5">
                          {t(
                            lang,
                            `নিচের QR স্ক্যান করে ₹${requiredFee.toLocaleString('en-IN')} পেমেন্ট করুন, সঠিক UTR নাম্বার দিন এবং নিশ্চিতকরণ বক্সে টিক দিন।`,
                            `Pay ₹${requiredFee.toLocaleString('en-IN')} via the QR code or bank transfer below, enter the exact UTR reference number, and confirm payment.`
                          )}
                        </p>
                      </div>
                    </div>

                    {/* Filled Form Summary Strip */}
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                      <div className="space-y-0.5">
                        <p className="font-bold text-slate-950 text-sm">
                          {name} <span className="font-mono text-[#0D3440]">(#{predictedSerial} · {predictedStudentCode})</span>
                        </p>
                        <p className="text-slate-600">
                          {t(lang, 'শ্রেণি:', 'Class:')} <strong>{className}</strong> ·{' '}
                          {t(lang, 'রোল:', 'Roll:')} <strong className="font-mono">{predictedRollNo}</strong> ·{' '}
                          {t(lang, 'পিতা:', 'Father:')} <strong>{fatherName}</strong> ·{' '}
                          <span className="font-mono">{phone}</span>
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setError('');
                          setAdmissionStep('details');
                        }}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 font-semibold hover:bg-slate-100 cursor-pointer"
                      >
                        {t(lang, 'তথ্য পরিবর্তন করুন', 'Edit Details')}
                      </button>
                    </div>

                    {/* Mandatory Payment Card */}
                    <div className="border-2 border-emerald-400 bg-emerald-50/50 rounded-2xl p-5 space-y-5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <CreditCard className="w-5 h-5 text-emerald-800" />
                          <div>
                            <h3 className="text-sm font-bold text-emerald-950">
                              {t(lang, 'এডমিশন ফি পেমেন্ট (বাধ্যতামূলক)', 'Mandatory Admission Fee Payment')}
                            </h3>
                            {effectiveSettings.admission_fee_note && (
                              <p className="text-xs text-emerald-800">
                                {effectiveSettings.admission_fee_note}
                              </p>
                            )}
                          </div>
                        </div>
                        <span className="px-3.5 py-1.5 rounded-lg bg-emerald-800 text-white font-mono text-lg font-extrabold">
                          ₹{requiredFee.toLocaleString('en-IN')}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-[210px_1fr] gap-5 items-start">
                        {/* Payment QR */}
                        <div className="flex flex-col items-center bg-white border border-emerald-200 rounded-xl p-3.5">
                          {paymentQrDataUrl || effectiveSettings.payment_qr_url ? (
                            <>
                              <img
                                src={paymentQrDataUrl || effectiveSettings.payment_qr_url}
                                alt="School Admission Payment QR"
                                className="w-40 h-40 object-contain"
                              />
                              <span className="mt-2 text-[11px] font-mono font-bold text-slate-700 text-center break-all">
                                {effectiveSettings.upi_id || effectiveSettings.upi_payee_name || 'Scan to Pay'}
                              </span>
                              {effectiveSettings.upi_id && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    navigator.clipboard?.writeText(effectiveSettings.upi_id || '').then(() => {
                                      setUpiCopied(true);
                                      setTimeout(() => setUpiCopied(false), 1800);
                                    }).catch(() => {});
                                  }}
                                  className="mt-1.5 px-2.5 py-1 rounded-md border border-slate-200 bg-slate-50 text-[10px] font-semibold text-slate-700 hover:bg-slate-100 flex items-center gap-1 cursor-pointer"
                                >
                                  <Copy className="w-3 h-3" />
                                  <span>{upiCopied ? t(lang, 'কপি হয়েছে', 'Copied!') : t(lang, 'UPI আইডি কপি', 'Copy UPI ID')}</span>
                                </button>
                              )}
                              {upiDeepLink && (
                                <a
                                  href={upiDeepLink}
                                  className="mt-2 w-full justify-center px-3 py-2 rounded-lg bg-emerald-700 text-white text-[11px] font-semibold flex items-center gap-1.5 hover:bg-emerald-800"
                                >
                                  <Smartphone className="w-3.5 h-3.5" />
                                  <span>{t(lang, 'UPI অ্যাপে পে করুন', 'Pay via UPI App')}</span>
                                </a>
                              )}
                            </>
                          ) : (
                            <div className="w-40 h-40 flex flex-col items-center justify-center text-slate-500 text-center px-2">
                              <QrCode className="w-9 h-9 mb-2 text-emerald-700" />
                              <span className="text-[11px] font-medium">
                                {t(lang, 'স্কুলের ব্যাংক / UPI-এ পেমেন্ট করে UTR নাম্বার দিন', 'Pay to school UPI/bank and enter UTR below')}
                              </span>
                            </div>
                          )}
                        </div>

                        <div className="space-y-3.5">
                          <div>
                            <label className="block text-xs font-semibold text-emerald-950 mb-1">
                              {t(lang, 'অনলাইন পেমেন্টের মাধ্যম *', 'Online Payment Method *')}
                            </label>
                            <select
                              value={paymentMode}
                              onChange={(e) => setPaymentMode(e.target.value as 'UPI / QR' | 'Bank Transfer')}
                              className="w-full px-3.5 py-2.5 text-sm border border-emerald-300 rounded-xl bg-white"
                            >
                              <option value="UPI / QR">UPI / QR Scan (GPay / PhonePe / Paytm)</option>
                              <option value="Bank Transfer">Bank Transfer (IMPS / NEFT)</option>
                            </select>
                          </div>

                          <div>
                            <label className="block text-xs font-semibold text-emerald-950 mb-1">
                              {t(lang, 'UTR / Transaction Reference নাম্বার (কমপক্ষে ৮ অক্ষর) *', 'UTR / Transaction Reference Number (8+ chars) *')}
                            </label>
                            <input
                              type="text"
                              required
                              value={transactionRef}
                              onChange={(e) => setTransactionRef(e.target.value)}
                              placeholder="e.g. 435612987654"
                              className={`w-full px-3.5 py-2.5 text-sm border rounded-xl bg-white font-mono ${
                                transactionRef.length > 0 && !isTxnRefValid
                                  ? 'border-red-400 focus:outline-red-500'
                                  : isTxnRefValid
                                  ? 'border-emerald-500'
                                  : 'border-emerald-300'
                              }`}
                            />
                            {transactionRef.length > 0 && !isTxnRefValid && (
                              <p className="mt-1 text-[11px] font-medium text-red-700">
                                {t(
                                  lang,
                                  'সঠিক UTR / রেফারেন্স নাম্বার দিন (কমপক্ষে ৮টি ইংরেজি অক্ষর বা সংখ্যা)।',
                                  'Enter a valid UTR/reference number (at least 8 letters or digits).'
                                )}
                              </p>
                            )}
                          </div>

                          {/* Optional Payment Screenshot Proof */}
                          <div>
                            <label className="block text-xs font-semibold text-emerald-950 mb-1">
                              {t(lang, 'পেমেন্ট স্ক্রিনশট / রসিদের ছবি (ঐচ্ছিক)', 'Payment Screenshot / Receipt (Optional)')}
                            </label>
                            <div className="flex flex-wrap items-center gap-3">
                              <div className="relative inline-flex">
                                <button
                                  type="button"
                                  className="px-3 py-2 text-xs font-semibold border border-emerald-300 rounded-xl bg-white hover:bg-emerald-50 text-emerald-950 flex items-center gap-1.5 cursor-pointer"
                                >
                                  <Upload className="w-3.5 h-3.5" />
                                  <span>
                                    {paymentProofUrl
                                      ? t(lang, 'স্ক্রিনশট পরিবর্তন করুন', 'Change Screenshot')
                                      : t(lang, 'স্ক্রিনশট আপলোড করুন', 'Upload Screenshot')}
                                  </span>
                                </button>
                                <input
                                  ref={proofInputRef}
                                  type="file"
                                  accept="image/*"
                                  onChange={handlePaymentProofUpload}
                                  className="absolute inset-0 opacity-0 cursor-pointer"
                                  aria-label="Upload Payment Screenshot"
                                />
                              </div>
                              {paymentProofUrl && (
                                <div className="flex items-center gap-2">
                                  <img
                                    src={paymentProofUrl}
                                    alt="Payment Proof Preview"
                                    className="w-10 h-10 rounded-lg border border-emerald-300 object-cover bg-white"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => setPaymentProofUrl('')}
                                    className="text-[11px] font-semibold text-red-600 hover:underline cursor-pointer"
                                  >
                                    {t(lang, 'মুছুন', 'Remove')}
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>

                          <div>
                            <label className="block text-xs font-semibold text-emerald-950 mb-1">
                              {t(lang, 'পেমেন্ট নোট / প্রদানকারীর নাম (ঐচ্ছিক)', 'Payer Note / Name (Optional)')}
                            </label>
                            <input
                              type="text"
                              value={payerNote}
                              onChange={(e) => setPayerNote(e.target.value)}
                              placeholder={t(lang, 'যেমন: বাবার GPay থেকে পে করা হয়েছে', 'e.g. Paid from father GPay')}
                              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-xl bg-white"
                            />
                          </div>
                        </div>
                      </div>

                      {/* Mandatory Payment Confirmation Checkbox */}
                      <label className="flex items-start gap-2.5 p-3 rounded-xl border border-emerald-300 bg-white cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={paymentConfirmed}
                          onChange={(e) => setPaymentConfirmed(e.target.checked)}
                          className="mt-0.5 w-4 h-4 accent-emerald-700"
                        />
                        <span className="text-xs font-semibold text-slate-900 leading-relaxed">
                          {t(
                            lang,
                            `আমি নিশ্চিত করছি যে আমি ₹${requiredFee.toLocaleString('en-IN')} এডমিশন ফি পেমেন্ট সম্পন্ন করেছি এবং উপরে সঠিক UTR / রেফারেন্স নাম্বার দিয়েছি।`,
                            `I confirm that I have paid the ₹${requiredFee.toLocaleString('en-IN')} admission fee and entered the valid UTR / transaction reference number above.`
                          )}
                        </span>
                      </label>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setError('');
                          setAdmissionStep('details');
                        }}
                        className="px-4 py-2.5 text-xs font-semibold border border-slate-300 bg-white text-slate-800 rounded-xl hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                        <span>{t(lang, 'পেছনে যান', 'Back to Details')}</span>
                      </button>

                      <button
                        type="submit"
                        disabled={submitting || !isPaymentReady}
                        className="px-6 py-3 text-sm font-semibold bg-emerald-800 text-white rounded-xl hover:bg-emerald-900 disabled:opacity-45 disabled:cursor-not-allowed flex items-center gap-2 cursor-pointer shadow-sm"
                      >
                        <ShieldCheck className="w-4 h-4" />
                        <span>
                          {submitting
                            ? t(lang, 'জমা হচ্ছে ও ফর্ম তৈরি হচ্ছে...', 'Submitting & Generating Form...')
                            : t(
                                lang,
                                `পেমেন্ট নিশ্চিত করে ফর্ম #${predictedSerial} সাবমিট করুন`,
                                `Confirm Payment & Submit Form #${predictedSerial}`
                              )}
                        </span>
                      </button>
                    </div>
                  </form>
                ) : (
                  <form onSubmit={handleProceedToPayment} className="space-y-6">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                      <div>
                        <h2 className="text-lg font-bold text-slate-950">
                          {t(lang, 'অনলাইন এডমিশন ফর্ম', 'Auto-Generated Online Admission Form')}
                        </h2>
                        <p className="text-xs text-slate-600 mt-0.5">
                          {t(
                            lang,
                            `সার্ভারের নিয়ম অনুযায়ী এই ভর্তির অটো সিরিয়াল #${predictedSerial} (${predictedStudentCode}) এবং ${className}-এ রোল নং ${predictedRollNo} নির্ধারিত হবে।`,
                            `Per server records, this admission will automatically receive Serial #${predictedSerial} (${predictedStudentCode}) and Roll No. ${predictedRollNo} in ${className}.`
                          )}
                        </p>
                      </div>
                    </div>

                <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-6 items-start">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        {t(lang, 'শিক্ষার্থীর পূর্ণ নাম *', 'Student Full Name *')}
                      </label>
                      <input
                        type="text"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder={t(lang, 'যেমন: আরিয়ান সেন', 'e.g. Aryan Sen')}
                        className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        {t(lang, 'কোন শ্রেণিতে ভর্তি হবে *', 'Class Applying For *')}
                      </label>
                      <select
                        value={className}
                        onChange={(e) => setClassName(e.target.value)}
                        className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white"
                      >
                        {CLASS_LIST.map((cls) => (
                          <option key={cls} value={cls}>
                            {lang === 'bn' ? CLASS_LABELS_BN[cls] || cls : cls}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        {t(lang, 'জন্মতারিখ *', 'Date of Birth *')}
                      </label>
                      <input
                        type="date"
                        required
                        value={dob}
                        onChange={(e) => setDob(e.target.value)}
                        className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white"
                      />
                    </div>
                  </div>

                  {/* Photo Upload */}
                  <div className="flex flex-col items-center gap-2">
                    <div className="w-28 h-32 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 flex items-center justify-center overflow-hidden">
                      {photoUrl ? (
                        <img src={photoUrl} alt="Preview" className="w-full h-full object-cover" />
                      ) : (
                        <div className="text-center text-slate-400 px-2">
                          <User className="w-7 h-7 mx-auto mb-1" />
                          <span className="text-[10px] font-medium block">
                            {t(lang, 'পাসপোর্ট ছবি', 'Student Photo')}
                          </span>
                        </div>
                      )}
                    </div>
                    <div className="relative inline-flex">
                      <button
                        type="button"
                        className="px-3 py-1.5 text-[11px] font-semibold border border-slate-300 rounded-lg bg-white hover:bg-slate-50 flex items-center gap-1 cursor-pointer"
                      >
                        <Upload className="w-3 h-3" />
                        <span>{photoUrl ? t(lang, 'পরিবর্তন', 'Change') : t(lang, 'ছবি আপলোড', 'Upload')}</span>
                      </button>
                      <input
                        ref={photoInputRef}
                        type="file"
                        accept="image/*"
                        onChange={handlePhotoUpload}
                        className="absolute inset-0 opacity-0 cursor-pointer"
                        aria-label="Upload Student Photo"
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {t(lang, 'পিতার নাম *', "Father's Name *")}
                    </label>
                    <input
                      type="text"
                      required
                      value={fatherName}
                      onChange={(e) => setFatherName(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {t(lang, 'মাতার নাম', "Mother's Name")}
                    </label>
                    <input
                      type="text"
                      value={motherName}
                      onChange={(e) => setMotherName(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {t(lang, 'পিতার পেশা', "Father's Occupation")}
                    </label>
                    <input
                      type="text"
                      value={fatherOccupation}
                      onChange={(e) => setFatherOccupation(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {t(lang, 'মোবাইল / হোয়াটসঅ্যাপ *', 'Mobile / WhatsApp *')}
                    </label>
                    <input
                      type="tel"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {t(lang, 'ইমেইল (ঐচ্ছিক)', 'Email (Optional)')}
                    </label>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {t(lang, 'ব্লাড গ্রুপ', 'Blood Group')}
                    </label>
                    <select
                      value={bloodGroup}
                      onChange={(e) => setBloodGroup(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white"
                    >
                      {BLOOD_GROUPS.map((bg) => (
                        <option key={bg} value={bg}>
                          {bg}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {t(lang, 'আধার নম্বর', 'Aadhaar Number')}
                    </label>
                    <input
                      type="text"
                      value={aadhaarNo}
                      onChange={(e) => setAadhaarNo(e.target.value)}
                      placeholder="XXXX XXXX XXXX"
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white font-mono"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {t(lang, 'পূর্ববর্তী স্কুল (যদি থাকে)', 'Previous School (Optional)')}
                    </label>
                    <input
                      type="text"
                      value={previousSchool}
                      onChange={(e) => setPreviousSchool(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t(lang, 'সম্পূর্ণ ঠিকানা *', 'Full Address *')}
                  </label>
                  <textarea
                    required
                    rows={2}
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white"
                  />
                </div>

                <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t(
                      lang,
                      'ভর্তির পর স্টুডেন্ট পোর্টাল পাসওয়ার্ড (ঐচ্ছিক, ৬+ অক্ষর)',
                      'Student Portal Login Password (Optional, 6+ chars)'
                    )}
                  </label>
                  <input
                    type="password"
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full sm:max-w-xs px-3.5 py-2 text-sm border border-slate-300 rounded-xl bg-white"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                  {requiredFee > 0 ? (
                    <p className="text-xs text-slate-600 flex items-center gap-1.5">
                      <Lock className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                      <span>
                        {t(
                          lang,
                          `পরের ধাপে ₹${requiredFee.toLocaleString('en-IN')} এডমিশন ফি পেমেন্ট না করলে ফর্ম সাবমিট হবে না।`,
                          `Next step requires paying ₹${requiredFee.toLocaleString('en-IN')} admission fee before submission.`
                        )}
                      </span>
                    </p>
                  ) : (
                    <span />
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-6 py-3 text-sm font-semibold bg-[#0D3440] text-white rounded-xl hover:bg-[#092630] disabled:opacity-50 flex items-center gap-2 cursor-pointer shadow-sm"
                  >
                    {requiredFee > 0 ? (
                      <>
                        <span>
                          {t(
                            lang,
                            `এগিয়ে যান ও পেমেন্ট করুন (₹${requiredFee.toLocaleString('en-IN')})`,
                            `Continue to Payment (₹${requiredFee.toLocaleString('en-IN')})`
                          )}
                        </span>
                        <ArrowRight className="w-4 h-4" />
                      </>
                    ) : (
                      <>
                        <Send className="w-4 h-4" />
                        <span>
                          {submitting
                            ? t(lang, 'জমা হচ্ছে ও ফর্ম তৈরি হচ্ছে...', 'Generating Admission Form...')
                            : t(
                                lang,
                                `ভর্তি আবেদন জমা ও ফর্ম #${predictedSerial} তৈরি করুন`,
                                `Submit & Generate Form #${predictedSerial}`
                              )}
                        </span>
                      </>
                    )}
                  </button>
                </div>
              </form>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
