import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import jsQR from 'jsqr';
import {
  AlertTriangle,
  Camera,
  CameraOff,
  CheckCircle2,
  Flashlight,
  History,
  ImageUp,
  Phone,
  QrCode,
  RefreshCw,
  Search,
  User,
} from 'lucide-react';
import { t } from '../i18n';
import type { Language, SchoolSettings, Student, UserRole } from '../types';

interface QRScannerModuleProps {
  settings: SchoolSettings;
  students: Student[];
  role: UserRole;
  lang: Language;
}

interface ParsedHallTicket {
  rawText: string;
  isHallTicket: boolean;
  isAdmissionForm: boolean;
  school?: string;
  session?: string;
  exam?: string;
  ticketNo?: string;
  studentCode?: string;
  name?: string;
  rollNo?: string;
  className?: string;
  roomNo?: string;
  father?: string;
  mother?: string;
  dob?: string;
  phone?: string;
  bloodGroup?: string;
  address?: string;
  subjects?: string;
  matchedStudent: Student | null;
  scannedAt: string;
}

interface BarcodeDetectorLike {
  detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>;
}

declare global {
  interface Window {
    BarcodeDetector?: new (options?: { formats?: string[] }) => BarcodeDetectorLike;
  }
}

function parseQrPayload(raw: string, students: Student[]): ParsedHallTicket {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const fields: Record<string, string> = {};
  for (const line of lines) {
    const idx = line.indexOf(':');
    if (idx > 0) {
      const key = line.slice(0, idx).trim().toLowerCase();
      const val = line.slice(idx + 1).trim();
      if (val) fields[key] = val;
    }
  }

  const rawUpper = raw.trim().toUpperCase();
  const ticketNo = fields['ticket no'] || '';
  const explicitCode =
    fields['student id'] ||
    fields['id'] ||
    (ticketNo.startsWith('HT-') ? ticketNo.slice(3) : '') ||
    (rawUpper.startsWith('HT-') ? raw.trim().slice(3) : '');

  const normalizedSearch = (explicitCode || raw.trim()).toLowerCase();
  const matchedStudent =
    students.find((s) => s.student_code.toLowerCase() === normalizedSearch) ||
    students.find(
      (s) =>
        fields['name'] &&
        fields['roll no'] &&
        s.name.toLowerCase() === fields['name'].toLowerCase() &&
        s.roll_no.toLowerCase() === fields['roll no'].toLowerCase()
    ) ||
    students.find((s) => s.roll_no.toLowerCase() === normalizedSearch) ||
    null;

  return {
    rawText: raw,
    isHallTicket: raw.includes('EXAM HALL TICKET') || Boolean(fields['ticket no'] || fields['room no'] || fields['exam']),
    isAdmissionForm: raw.includes('STUDENT ADMISSION FORM') || Boolean(fields['admission date']),
    school: fields['school'],
    session: fields['session'],
    exam: fields['exam'],
    ticketNo: ticketNo || (matchedStudent ? `HT-${matchedStudent.student_code}` : undefined),
    studentCode: explicitCode || matchedStudent?.student_code,
    name: fields['name'] || matchedStudent?.name,
    rollNo: fields['roll no'] || matchedStudent?.roll_no,
    className: fields['class'] || matchedStudent?.class_name,
    roomNo: fields['room no'],
    father: fields['father'] || matchedStudent?.father_name,
    mother: fields['mother'] || matchedStudent?.mother_name,
    dob: fields['dob'] || matchedStudent?.dob,
    phone: fields['phone'] || matchedStudent?.phone,
    bloodGroup: fields['blood group'] || matchedStudent?.blood_group,
    address: fields['address'] || matchedStudent?.address,
    subjects: fields['subjects'],
    matchedStudent,
    scannedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
  };
}

export default function QRScannerModule({ settings, students, role, lang }: QRScannerModuleProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastDecodedRef = useRef<{ text: string; time: number }>({ text: '', time: 0 });

  const [cameraActive, setCameraActive] = useState(false);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualQuery, setManualQuery] = useState('');
  const [currentScan, setCurrentScan] = useState<ParsedHallTicket | null>(null);
  const [scanHistory, setScanHistory] = useState<ParsedHallTicket[]>([]);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
    setTorchSupported(false);
    setTorchOn(false);
  }, []);

  const handleDecodedRaw = useCallback(
    (rawText: string) => {
      const cleaned = rawText.trim();
      if (!cleaned) return;
      const now = Date.now();
      if (lastDecodedRef.current.text === cleaned && now - lastDecodedRef.current.time < 2200) {
        return;
      }
      lastDecodedRef.current = { text: cleaned, time: now };

      const parsed = parseQrPayload(cleaned, students);
      setCurrentScan(parsed);
      setScanHistory((prev) => [parsed, ...prev].slice(0, 20));
    },
    [students]
  );

  const startCamera = useCallback(
    async (mode: 'environment' | 'user') => {
      stopCamera();
      setCameraError(null);

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError(
          t(
            lang,
            'এই ব্রাউজারে সরাসরি ক্যামেরা সমর্থিত নয়। নিচের "ছবি থেকে স্ক্যান" বাটন ব্যবহার করুন বা HTTPS / ইনস্টল করা অ্যাপে খুলুন।',
            'Direct camera access is not available here. Use "Scan from Photo" below or open the installed HTTPS app.'
          )
        );
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: mode },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setCameraActive(true);

        const videoTrack = stream.getVideoTracks()[0];
        if (videoTrack && typeof videoTrack.getCapabilities === 'function') {
          const caps = videoTrack.getCapabilities() as MediaTrackCapabilities & { torch?: boolean };
          setTorchSupported(Boolean(caps.torch));
        }

        const nativeDetector =
          typeof window.BarcodeDetector === 'function'
            ? new window.BarcodeDetector({ formats: ['qr_code'] })
            : null;

        let busy = false;
        const scanFrame = async () => {
          const video = videoRef.current;
          const canvas = canvasRef.current;
          if (!streamRef.current || !video || !canvas) return;

          if (!busy && video.readyState >= HTMLMediaElement.HAVE_ENOUGH_DATA && video.videoWidth > 0) {
            busy = true;
            try {
              if (nativeDetector) {
                const codes = await nativeDetector.detect(video);
                if (codes.length > 0 && codes[0].rawValue) {
                  handleDecodedRaw(codes[0].rawValue);
                }
              }

              const ctx = canvas.getContext('2d', { willReadFrequently: true });
              if (ctx) {
                const targetW = Math.min(640, video.videoWidth);
                const scale = targetW / video.videoWidth;
                const targetH = Math.round(video.videoHeight * scale);
                if (canvas.width !== targetW || canvas.height !== targetH) {
                  canvas.width = targetW;
                  canvas.height = targetH;
                }
                ctx.drawImage(video, 0, 0, targetW, targetH);
                const imgData = ctx.getImageData(0, 0, targetW, targetH);
                const code = jsQR(imgData.data, targetW, targetH, { inversionAttempts: 'dontInvert' });
                if (code?.data) {
                  handleDecodedRaw(code.data);
                }
              }
            } catch {
              // ignore single-frame decode errors
            } finally {
              busy = false;
            }
          }

          if (streamRef.current) {
            rafRef.current = requestAnimationFrame(scanFrame);
          }
        };

        rafRef.current = requestAnimationFrame(scanFrame);
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        setCameraError(
          msg.toLowerCase().includes('denied') || msg.toLowerCase().includes('permission')
            ? t(
                lang,
                'ক্যামেরা পারমিশন পাওয়া যায়নি। ব্রাউজার সেটিংস থেকে Camera Allow করুন অথবা নিচের "ছবি / ক্যামেরা দিয়ে স্ক্যান" ব্যবহার করুন।',
                'Camera permission denied. Allow camera access or use "Scan Photo / Camera" below.'
              )
            : t(
                lang,
                'ক্যামেরা চালু করা যায়নি। নিচের "ছবি / ক্যামেরা দিয়ে স্ক্যান" বা ম্যানুয়াল সার্চ ব্যবহার করুন।',
                'Could not start camera. Use "Scan Photo / Camera" or manual search below.'
              )
        );
      }
    },
    [handleDecodedRaw, lang, stopCamera]
  );

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      setTorchSupported(false);
    }
  };

  const handlePhotoScan = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCameraError(null);
    try {
      const bitmap = await createImageBitmap(file);
      const canvas = document.createElement('canvas');
      const maxDim = 1200;
      const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.round(bitmap.width * scale);
      canvas.height = Math.round(bitmap.height * scale);
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable');
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const code = jsQR(imgData.data, canvas.width, canvas.height, { inversionAttempts: 'attemptBoth' });
      if (code?.data) {
        handleDecodedRaw(code.data);
      } else {
        setCameraError(
          t(
            lang,
            'ছবিতে কোনো স্পষ্ট QR কোড পাওয়া যায়নি। হল টিকিটের QR কোডটি কাছ থেকে ও পরিষ্কার আলোতে তুলে আবার চেষ্টা করুন।',
            'No clear QR code found in that image. Please capture the Hall Ticket QR clearly in good lighting.'
          )
        );
      }
    } catch {
      setCameraError(t(lang, 'ছবিটি স্ক্যান করা যায়নি।', 'Failed to scan image file.'));
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleManualLookup = (e: FormEvent) => {
    e.preventDefault();
    const q = manualQuery.trim();
    if (!q) return;
    if (q.includes('\n') || q.includes(':')) {
      handleDecodedRaw(q);
      return;
    }
    const cleanCode = q.toUpperCase().startsWith('HT-') ? q.slice(3) : q;
    const found =
      students.find((s) => s.student_code.toLowerCase() === cleanCode.toLowerCase()) ||
      students.find((s) => s.roll_no.toLowerCase() === cleanCode.toLowerCase()) ||
      students.find((s) => s.name.toLowerCase().includes(cleanCode.toLowerCase()));

    if (found) {
      const synthetic = [
        `EXAM HALL TICKET`,
        `School: ${settings.school_name}`,
        `Session: ${settings.academic_session}`,
        `Ticket No: HT-${found.student_code}`,
        `Student ID: ${found.student_code}`,
        `Name: ${found.name}`,
        `Roll No: ${found.roll_no}`,
        `Class: ${found.class_name}`,
        `Father: ${found.father_name}`,
        `Mother: ${found.mother_name}`,
        `DOB: ${found.dob}`,
        `Phone: ${found.phone}`,
        `Blood Group: ${found.blood_group || '-'}`,
        `Address: ${found.address}`,
      ].join('\n');
      handleDecodedRaw(synthetic);
      setCameraError(null);
    } else {
      setCameraError(
        t(lang, `"${q}" নামে বা কোডে কোনো শিক্ষার্থী পাওয়া যায়নি।`, `No student matched "${q}".`)
      );
    }
  };

  if (role !== 'admin' && role !== 'teacher') {
    return null;
  }

  return (
    <div className="space-y-5">
      {/* Top Banner */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-[#0D3440] text-white flex items-center justify-center shrink-0">
            <QrCode className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-950">
              {t(lang, 'হল টিকিট QR কোড স্ক্যানার', 'Hall Ticket QR Code Scanner')}
            </h2>
            <p className="text-xs text-slate-500">
              {t(
                lang,
                'অ্যান্ড্রয়েড ফোন বা ডেস্কটপ ক্যামেরা দিয়ে বাচ্চাদের হল টিকিট / আই কার্ড স্ক্যান করে সম্পূর্ণ তথ্য ও বকেয়া অবস্থা দেখুন।',
                'Scan student Exam Hall Tickets or ID Cards via Android/Desktop camera to verify complete details & fee status.'
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!cameraActive ? (
            <button
              type="button"
              onClick={() => startCamera(facingMode)}
              className="px-4 py-2 text-xs font-semibold bg-[#0D3440] text-white rounded-lg hover:bg-[#09242d] flex items-center gap-1.5"
            >
              <Camera className="w-4 h-4" />
              <span>{t(lang, 'ক্যামেরা স্ক্যান চালু করুন', 'Start Camera Scan')}</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  const nextMode = facingMode === 'environment' ? 'user' : 'environment';
                  setFacingMode(nextMode);
                  startCamera(nextMode);
                }}
                className="px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg hover:bg-slate-50 flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{t(lang, 'ক্যামেরা ঘোরান', 'Flip Camera')}</span>
              </button>
              {torchSupported && (
                <button
                  type="button"
                  onClick={toggleTorch}
                  className={`px-3 py-2 text-xs font-medium border rounded-lg flex items-center gap-1.5 ${
                    torchOn ? 'bg-amber-500 text-white border-amber-600' : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <Flashlight className="w-3.5 h-3.5" />
                  <span>{t(lang, 'ফ্ল্যাশ', 'Flash')}</span>
                </button>
              )}
              <button
                type="button"
                onClick={stopCamera}
                className="px-3.5 py-2 text-xs font-semibold bg-red-600 text-white rounded-lg hover:bg-red-700 flex items-center gap-1.5"
              >
                <CameraOff className="w-3.5 h-3.5" />
                <span>{t(lang, 'বন্ধ করুন', 'Stop')}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {cameraError && (
        <div className="px-4 py-3 rounded-lg border border-amber-300 bg-amber-50 text-xs text-amber-900 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
          <span>{cameraError}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Camera & Photo/Manual Input */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-slate-950 rounded-xl overflow-hidden border border-slate-800 relative aspect-[4/3] flex items-center justify-center">
            <video
              ref={videoRef}
              playsInline
              muted
              className={`w-full h-full object-cover ${cameraActive ? 'block' : 'hidden'}`}
            />
            <canvas ref={canvasRef} className="hidden" />

            {cameraActive ? (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="w-52 h-52 border-2 border-emerald-400 rounded-xl shadow-[0_0_0_9999px_rgba(0,0,0,0.42)] relative">
                  <div className="absolute inset-x-2 top-1/2 h-0.5 bg-emerald-400/80 animate-pulse" />
                </div>
              </div>
            ) : (
              <div className="text-center p-6 space-y-3 text-slate-300">
                <div className="w-14 h-14 rounded-full bg-slate-800 flex items-center justify-center mx-auto">
                  <Camera className="w-7 h-7 text-emerald-400" />
                </div>
                <p className="text-xs max-w-xs mx-auto leading-relaxed">
                  {t(
                    lang,
                    'লাইভ স্ক্যান করতে "ক্যামেরা স্ক্যান চালু করুন" চাপুন অথবা সরাসরি ফোনের ক্যামেরা দিয়ে QR কোডের ছবি তুলুন।',
                    'Tap "Start Camera Scan" for live scanning, or capture/upload a QR photo below.'
                  )}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => startCamera(facingMode)}
                    className="px-4 py-2 text-xs font-semibold bg-emerald-600 text-white rounded-lg hover:bg-emerald-500 flex items-center gap-1.5"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>{t(lang, 'লাইভ ক্যামেরা', 'Live Camera')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-4 py-2 text-xs font-semibold bg-white text-slate-900 rounded-lg hover:bg-slate-100 flex items-center gap-1.5"
                  >
                    <ImageUp className="w-3.5 h-3.5" />
                    <span>{t(lang, 'ছবি / ক্যামেরা স্ক্যান', 'Scan Photo')}</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handlePhotoScan}
            className="hidden"
          />

          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-800">
                {t(lang, 'বিকল্প স্ক্যান / ম্যানুয়াল সার্চ', 'Photo Scan / Manual Student Lookup')}
              </span>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-3 py-1.5 text-xs font-semibold border border-[#0D3440]/25 bg-[#0D3440]/5 text-[#0D3440] rounded-lg hover:bg-[#0D3440]/10 flex items-center gap-1.5"
              >
                <ImageUp className="w-3.5 h-3.5" />
                <span>{t(lang, 'ছবি থেকে স্ক্যান', 'Scan QR Image')}</span>
              </button>
            </div>

            <form onSubmit={handleManualLookup} className="flex gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={manualQuery}
                  onChange={(e) => setManualQuery(e.target.value)}
                  placeholder={t(lang, 'স্টুডেন্ট কোড / রোল / নাম লিখুন...', 'Enter Student ID, HT-code, Roll or Name...')}
                  className="w-full pl-8 pr-3 py-2 text-xs border border-slate-200 rounded-lg"
                />
              </div>
              <button
                type="submit"
                className="px-3.5 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800"
              >
                {t(lang, 'দেখুন', 'Verify')}
              </button>
            </form>
          </div>
        </div>

        {/* Right Decoded Hall Ticket Verification Result */}
        <div className="lg:col-span-7 space-y-4">
          {currentScan ? (
            <div className="bg-white border-2 border-[#0D3440]/25 rounded-xl overflow-hidden shadow-sm">
              <div className="bg-[#0D3440] text-white px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <CheckCircle2 className="w-5 h-5 text-emerald-300 shrink-0" />
                  <div>
                    <p className="text-[10px] font-mono uppercase tracking-wider text-emerald-200">
                      {currentScan.isHallTicket
                        ? t(lang, 'স্ক্যান সফল — এক্সাম হল টিকিট', 'SCAN VERIFIED — EXAM HALL TICKET')
                        : currentScan.isAdmissionForm
                        ? t(lang, 'স্ক্যান সফল — এডমিশন ফর্ম', 'SCAN VERIFIED — ADMISSION FORM')
                        : t(lang, 'স্ক্যান সফল — স্টুডেন্ট তথ্য', 'SCAN VERIFIED — STUDENT RECORD')}
                    </p>
                    <h3 className="text-base font-bold leading-tight">
                      {currentScan.name || t(lang, 'অজানা কিউআর তথ্য', 'Scanned QR Result')}
                    </h3>
                  </div>
                </div>
                <span className="px-2.5 py-1 bg-white/15 rounded font-mono text-xs">
                  {currentScan.scannedAt}
                </span>
              </div>

              {/* Fee Due Alert or Clear Status */}
              {currentScan.matchedStudent && (
                <div
                  className={`px-5 py-2.5 border-b text-xs font-semibold flex flex-wrap items-center justify-between gap-2 ${
                    (currentScan.matchedStudent.fee_due ?? 0) > 0
                      ? 'bg-red-50 border-red-200 text-red-800'
                      : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  }`}
                >
                  <span>
                    {(currentScan.matchedStudent.fee_due ?? 0) > 0
                      ? t(
                          lang,
                          `সতর্কতা: এই শিক্ষার্থীর ₹${currentScan.matchedStudent.fee_due?.toLocaleString('en-IN')} বেতন বকেয়া রয়েছে!`,
                          `Fee Due Alert: Student has ₹${currentScan.matchedStudent.fee_due?.toLocaleString('en-IN')} pending due!`
                        )
                      : t(lang, 'ডাটাবেজে যাচাইকৃত · কোনো বেতন বকেয়া নেই', 'Verified in Database · Fee Status Clear')}
                  </span>
                  {currentScan.matchedStudent.fee_due_note && (
                    <span className="font-mono text-[11px]">{currentScan.matchedStudent.fee_due_note}</span>
                  )}
                </div>
              )}

              <div className="p-5 space-y-4">
                <div className="flex flex-col sm:flex-row gap-4 items-start">
                  <div className="w-20 h-24 rounded-lg border border-slate-200 bg-slate-50 overflow-hidden flex items-center justify-center shrink-0">
                    {currentScan.matchedStudent?.photo_url ? (
                      <img
                        src={currentScan.matchedStudent.photo_url}
                        alt={currentScan.name || ''}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <User className="w-8 h-8 text-slate-400" />
                    )}
                  </div>

                  <div className="flex-1 grid grid-cols-2 sm:grid-cols-3 gap-2.5 w-full">
                    <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                      <p className="text-[10px] font-mono uppercase text-slate-500">
                        {t(lang, 'রোল নাম্বার', 'Roll No')}
                      </p>
                      <p className="text-base font-mono font-extrabold text-slate-950">
                        {currentScan.rollNo || '-'}
                      </p>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                      <p className="text-[10px] font-mono uppercase text-slate-500">
                        {t(lang, 'রুম নাম্বার', 'Room No')}
                      </p>
                      <p className="text-base font-mono font-extrabold text-[#0D3440]">
                        {currentScan.roomNo || '-'}
                      </p>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 col-span-2 sm:col-span-1">
                      <p className="text-[10px] font-mono uppercase text-slate-500">
                        {t(lang, 'শ্রেণি', 'Class')}
                      </p>
                      <p className="text-sm font-bold text-slate-950 truncate">
                        {currentScan.className || '-'}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs border-t border-slate-100 pt-3">
                  <div>
                    <span className="text-slate-500">{t(lang, 'টিকিট / স্টুডেন্ট আইডি:', 'Ticket / Student ID:')} </span>
                    <span className="font-mono font-bold text-slate-900">
                      {currentScan.ticketNo || currentScan.studentCode || '-'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">{t(lang, 'পরীক্ষা:', 'Exam:')} </span>
                    <span className="font-semibold text-slate-900">{currentScan.exam || '-'}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">{t(lang, 'বাবার নাম:', 'Father Name:')} </span>
                    <span className="font-semibold text-slate-900">{currentScan.father || '-'}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">{t(lang, 'মায়ের নাম:', 'Mother Name:')} </span>
                    <span className="font-semibold text-slate-900">{currentScan.mother || '-'}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">{t(lang, 'জন্মতারিখ / ব্লাড গ্রুপ:', 'DOB / Blood Group:')} </span>
                    <span className="font-mono text-slate-900">
                      {currentScan.dob || '-'} · {currentScan.bloodGroup || '-'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">{t(lang, 'ফোন:', 'Phone:')} </span>
                    {currentScan.phone && currentScan.phone !== '-' ? (
                      <a
                        href={`tel:${currentScan.phone}`}
                        className="inline-flex items-center gap-1 font-mono font-bold text-[#0D3440] underline"
                      >
                        <Phone className="w-3 h-3" />
                        {currentScan.phone}
                      </a>
                    ) : (
                      <span>-</span>
                    )}
                  </div>
                  <div className="sm:col-span-2">
                    <span className="text-slate-500">{t(lang, 'ঠিকানা:', 'Address:')} </span>
                    <span className="text-slate-900">{currentScan.address || '-'}</span>
                  </div>
                </div>

                {currentScan.subjects && (
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                    <p className="text-[10px] font-mono uppercase tracking-wider font-bold text-[#0D3440]">
                      {t(lang, 'পরীক্ষার বিষয়সমূহ', 'Exam Subjects')}
                    </p>
                    <p className="text-xs text-slate-900 leading-relaxed">{currentScan.subjects}</p>
                  </div>
                )}

                {!currentScan.name && (
                  <pre className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono whitespace-pre-wrap break-words">
                    {currentScan.rawText}
                  </pre>
                )}
              </div>
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
              <QrCode className="w-10 h-10 text-slate-300 mx-auto" />
              <h3 className="text-sm font-bold text-slate-800">
                {t(lang, 'স্ক্যান করার জন্য প্রস্তুত', 'Ready to Scan Student Hall Ticket')}
              </h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                {t(
                  lang,
                  'বাম পাশ থেকে ক্যামেরা চালু করে শিক্ষার্থীর হল টিকিটের QR কোডের সামনে ধরুন। স্ক্যান হওয়ার সাথে সাথে রোল, রুম, বিষয় ও বকেয়া তথ্য এখানে দেখাবে।',
                  'Start the camera or capture a QR photo on the left. Roll No, Room No, Subjects, and Fee status will appear here instantly.'
                )}
              </p>
            </div>
          )}

          {scanHistory.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-4 py-2.5 border-b border-slate-100 flex items-center justify-between">
                <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                  <History className="w-3.5 h-3.5" />
                  {t(lang, 'সাম্প্রতিক স্ক্যান তালিকা', 'Recent Scanned Tickets')} ({scanHistory.length})
                </span>
                <button
                  type="button"
                  onClick={() => setScanHistory([])}
                  className="text-[11px] text-slate-500 hover:text-slate-900"
                >
                  {t(lang, 'মুছুন', 'Clear')}
                </button>
              </div>
              <div className="divide-y divide-slate-100 max-h-56 overflow-y-auto">
                {scanHistory.map((item, idx) => (
                  <button
                    key={`${item.scannedAt}-${idx}`}
                    type="button"
                    onClick={() => setCurrentScan(item)}
                    className="w-full px-4 py-2.5 text-left text-xs hover:bg-slate-50 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 truncate">
                        {item.name || item.studentCode || 'QR Entry'}
                      </p>
                      <p className="text-[11px] text-slate-500 font-mono">
                        Roll: {item.rollNo || '-'} · Room: {item.roomNo || '-'} · {item.className || '-'}
                      </p>
                    </div>
                    <span className="text-[10px] font-mono text-slate-500 shrink-0">{item.scannedAt}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
