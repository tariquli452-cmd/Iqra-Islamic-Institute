import { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Award, Printer } from 'lucide-react';
import { handleSmartPrint } from '../lib/printPdf';
import { CLASS_LABELS_BN, CLASS_LIST, t } from '../i18n';
import type { Language, SchoolSettings, Student } from '../types';
import SchoolHeaderBlock from './SchoolHeaderBlock';

interface CertificateModuleProps {
  settings: SchoolSettings;
  students: Student[];
  lang: Language;
}

type CertificateType = 'transfer' | 'bonafide' | 'character';

export default function CertificateModule({ settings, students, lang }: CertificateModuleProps) {
  const sheetRef = useRef<HTMLDivElement>(null);
  const [selectedClass, setSelectedClass] = useState<string>('ALL');
  const [studentId, setStudentId] = useState<number>(students[0]?.id || 0);
  const [certType, setCertType] = useState<CertificateType>('transfer');
  const [issueDate, setIssueDate] = useState(new Date().toISOString().slice(0, 10));
  const [reason, setReason] = useState('Completion of academic term / Guardian transfer');
  const [conduct, setConduct] = useState('Good & Obedient');
  const [certNo, setCertNo] = useState(`TC-${new Date().getFullYear()}-001`);
  const [qrUrl, setQrUrl] = useState('');
  const [printing, setPrinting] = useState(false);

  const visibleStudents = useMemo(() => {
    if (selectedClass === 'ALL') return students;
    return students.filter((s) => s.class_name === selectedClass);
  }, [students, selectedClass]);

  useEffect(() => {
    if (visibleStudents.length > 0 && !visibleStudents.some((s) => s.id === studentId)) {
      setStudentId(visibleStudents[0].id);
    }
  }, [visibleStudents, studentId]);

  const student = useMemo(
    () => students.find((s) => s.id === studentId) || visibleStudents[0] || null,
    [students, visibleStudents, studentId]
  );

  useEffect(() => {
    if (!student) return;
    const prefix = certType === 'transfer' ? 'TC' : certType === 'bonafide' ? 'BF' : 'CC';
    setCertNo(`${prefix}-${student.student_code}`);
  }, [certType, student]);

  useEffect(() => {
    if (!student) {
      setQrUrl('');
      return;
    }
    const payload = [
      `SCHOOL CERTIFICATE (${certType.toUpperCase()})`,
      `Certificate No: ${certNo}`,
      `Issue Date: ${issueDate}`,
      `School: ${settings.school_name}`,
      ...(settings.registration_no?.trim() ? [`Reg. No: ${settings.registration_no.trim()}`] : []),
      `Student ID: ${student.student_code}`,
      `Name: ${student.name}`,
      `Class: ${student.class_name} (Roll ${student.roll_no})`,
      `Father: ${student.father_name}`,
      `DOB: ${student.dob}`,
      `Conduct: ${conduct}`,
    ].join('\n');

    QRCode.toDataURL(payload, { width: 180, margin: 1, color: { dark: '#0D3440', light: '#ffffff' } })
      .then(setQrUrl)
      .catch(() => {});
  }, [student, certType, certNo, issueDate, conduct, settings.school_name, settings.registration_no]);

  const certHeading =
    certType === 'transfer'
      ? t(lang, 'ট্রান্সফার সার্টিফিকেট (TRANSFER CERTIFICATE)', 'TRANSFER CERTIFICATE')
      : certType === 'bonafide'
      ? t(lang, 'বোনাফাইড / অধ্যয়ন প্রত্যয়নপত্র (BONAFIDE CERTIFICATE)', 'BONAFIDE STUDY CERTIFICATE')
      : t(lang, 'চারিত্রিক সনদপত্র (CHARACTER CERTIFICATE)', 'CHARACTER CERTIFICATE');

  return (
    <div className="space-y-5">
      <div className="no-print bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 mr-1">
            <Award className="w-5 h-5 text-[#0D3440]" />
            <div>
              <h2 className="text-base font-bold text-slate-950">
                {t(lang, 'সার্টিফিকেট জেনারেটর (TC / Bonafide / Character)', 'Official School Certificate Generator')}
              </h2>
              <p className="text-xs text-slate-500">
                {t(lang, 'ট্রান্সফার, বোনাফাইড ও চারিত্রিক সনদপত্র QR সহ A4 প্রিন্ট করুন।', 'Generate verifiable Transfer, Bonafide & Character Certificates with QR.')}
              </p>
            </div>
          </div>

          <select
            value={selectedClass}
            onChange={(e) => setSelectedClass(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
          >
            <option value="ALL">{t(lang, 'সব ক্লাস', 'All Classes')}</option>
            {CLASS_LIST.map((cls) => (
              <option key={cls} value={cls}>
                {lang === 'bn' ? CLASS_LABELS_BN[cls] || cls : cls}
              </option>
            ))}
          </select>

          <select
            value={student?.id || ''}
            onChange={(e) => setStudentId(Number(e.target.value))}
            className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white min-w-[220px]"
          >
            {visibleStudents.map((s) => (
              <option key={s.id} value={s.id}>
                {s.roll_no} - {s.name} ({s.class_name})
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          disabled={!student || printing}
          onClick={async () => {
            setPrinting(true);
            try {
              await handleSmartPrint(sheetRef.current, `${certNo}_${student?.name || 'certificate'}.pdf`);
            } finally {
              setPrinting(false);
            }
          }}
          className="px-4 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-50 flex items-center gap-1.5"
        >
          <Printer className="w-3.5 h-3.5" />
          <span>{printing ? t(lang, 'তৈরি হচ্ছে...', 'Preparing...') : t(lang, 'প্রিন্ট / সেভ A4', 'Print / Save A4')}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="no-print xl:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <h3 className="text-sm font-bold text-slate-950 border-b border-slate-100 pb-2.5">
            {t(lang, 'সার্টিফিকেট সেটিংস', 'Certificate Options')}
          </h3>

          <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-lg">
            {(['transfer', 'bonafide', 'character'] as CertificateType[]).map((type) => (
              <button
                key={type}
                type="button"
                onClick={() => setCertType(type)}
                className={`py-2 text-xs font-semibold rounded-md transition-colors ${
                  certType === type ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-600'
                }`}
              >
                {type === 'transfer'
                  ? t(lang, 'TC ছাড়পত্র', 'Transfer')
                  : type === 'bonafide'
                  ? t(lang, 'বোনাফাইড', 'Bonafide')
                  : t(lang, 'চারিত্রিক', 'Character')}
              </button>
            ))}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {t(lang, 'সার্টিফিকেট নাম্বার', 'Certificate No.')}
            </label>
            <input
              type="text"
              value={certNo}
              onChange={(e) => setCertNo(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {t(lang, 'ইস্যু তারিখ', 'Issue Date')}
            </label>
            <input
              type="date"
              value={issueDate}
              onChange={(e) => setIssueDate(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {t(lang, 'আচরণ ও চরিত্র (Conduct)', 'Conduct & Character')}
            </label>
            <input
              type="text"
              value={conduct}
              onChange={(e) => setConduct(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>

          {certType === 'transfer' && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {t(lang, 'স্কুল ছাড়ার কারণ', 'Reason for Leaving')}
              </label>
              <textarea
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
          )}
        </div>

        <div className="xl:col-span-8 overflow-x-auto">
          {student ? (
            <div ref={sheetRef} className="a4-sheet border border-slate-200 mx-auto p-10 bg-white relative flex flex-col justify-between min-h-[297mm]">
              {settings.logo_url && (
                <div aria-hidden="true" className="pointer-events-none select-none absolute inset-0 flex items-center justify-center">
                  <img
                    src={settings.logo_url}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="w-80 h-80 object-contain opacity-[0.08]"
                  />
                </div>
              )}

              <div className="relative z-10 border-4 border-double border-[#0D3440] p-8 space-y-6 flex-1 flex flex-col justify-between">
                <div className="space-y-6">
                  <SchoolHeaderBlock settings={settings} documentTitle={certHeading} />

                  <div className="flex items-center justify-between text-xs font-mono border-b border-slate-300 pb-2">
                    <span>Cert. No: <strong>{certNo}</strong></span>
                    <span>Date of Issue: <strong>{issueDate}</strong></span>
                  </div>

                  <p className="text-sm leading-8 text-slate-900">
                    This is to certify that <strong>{student.name}</strong>, Son/Daughter of{' '}
                    <strong>{student.father_name}</strong> and <strong>{student.mother_name || '—'}</strong>,
                    resident of <strong>{student.address}</strong>, bearing Student ID{' '}
                    <strong className="font-mono">{student.student_code}</strong> and Roll No.{' '}
                    <strong className="font-mono">{student.roll_no}</strong>,{' '}
                    {certType === 'transfer'
                      ? `was a bonafide student of ${student.class_name} in this institution during Academic Session ${settings.academic_session}.`
                      : `is a bonafide regular student studying in ${student.class_name} during Academic Session ${settings.academic_session}.`}
                  </p>

                  <table className="w-full border-collapse border border-slate-300 text-xs bg-white/80">
                    <tbody>
                      <tr>
                        <td className="border border-slate-300 px-3 py-2.5 font-semibold bg-slate-50 w-2/5">
                          Student Full Name
                        </td>
                        <td className="border border-slate-300 px-3 py-2.5 font-bold">{student.name}</td>
                      </tr>
                      <tr>
                        <td className="border border-slate-300 px-3 py-2.5 font-semibold bg-slate-50">
                          Student ID & Roll No.
                        </td>
                        <td className="border border-slate-300 px-3 py-2.5 font-mono">
                          {student.student_code} · Roll: {student.roll_no}
                        </td>
                      </tr>
                      <tr>
                        <td className="border border-slate-300 px-3 py-2.5 font-semibold bg-slate-50">
                          Father&apos;s / Mother&apos;s Name
                        </td>
                        <td className="border border-slate-300 px-3 py-2.5">
                          {student.father_name} / {student.mother_name || '—'}
                        </td>
                      </tr>
                      <tr>
                        <td className="border border-slate-300 px-3 py-2.5 font-semibold bg-slate-50">
                          Date of Birth (as per register)
                        </td>
                        <td className="border border-slate-300 px-3 py-2.5 font-mono">{student.dob}</td>
                      </tr>
                      <tr>
                        <td className="border border-slate-300 px-3 py-2.5 font-semibold bg-slate-50">
                          Class & Admission Date
                        </td>
                        <td className="border border-slate-300 px-3 py-2.5">
                          {student.class_name} · Admitted: {student.admission_date}
                        </td>
                      </tr>
                      <tr>
                        <td className="border border-slate-300 px-3 py-2.5 font-semibold bg-slate-50">
                          General Conduct & Character
                        </td>
                        <td className="border border-slate-300 px-3 py-2.5 font-semibold text-emerald-800">
                          {conduct}
                        </td>
                      </tr>
                      {certType === 'transfer' && (
                        <tr>
                          <td className="border border-slate-300 px-3 py-2.5 font-semibold bg-slate-50">
                            Reason for Leaving
                          </td>
                          <td className="border border-slate-300 px-3 py-2.5">{reason}</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                <div className="pt-6 flex items-end justify-between gap-6">
                  <div className="flex items-center gap-3">
                    {qrUrl && (
                      <div className="w-24 h-24 border border-slate-300 p-1 bg-white">
                        <img src={qrUrl} alt="Verify Certificate" className="w-full h-full object-contain" />
                      </div>
                    )}
                    <div className="text-[10px] font-mono text-slate-500">
                      <p className="font-bold text-slate-700">QR VERIFIED</p>
                      <p>{certNo}</p>
                    </div>
                  </div>

                  <div className="flex gap-10 text-center text-xs text-slate-700">
                    <div className="w-36">
                      <div className="h-12 flex items-end justify-center pb-1" />
                      <div className="border-t border-slate-500 pt-1.5 font-semibold">Class Teacher</div>
                    </div>
                    <div className="w-44">
                      <div className="h-12 flex items-end justify-center pb-1">
                        {settings.headmaster_signature_url && (
                          <img
                            src={settings.headmaster_signature_url}
                            alt="Headmaster Signature"
                            className="max-h-11 max-w-[140px] object-contain mix-blend-multiply"
                          />
                        )}
                      </div>
                      <div className="border-t border-slate-500 pt-1.5 font-semibold">
                        Headmaster ({settings.principal_name || 'Head'})
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-xs text-slate-400">
              {t(lang, 'সার্টিফিকেট তৈরি করতে একজন শিক্ষার্থী নির্বাচন করুন।', 'Select a student to generate certificate.')}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
