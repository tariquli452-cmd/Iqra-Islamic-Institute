import { execFile } from 'node:child_process';
import express from 'express';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  hashPassword,
  requireApplicantAuth,
  requireAuth,
  requireRole,
  signApplicantToken,
  signToken,
  timingSafeEqualStr,
  verifyPassword,
  type ApplicantAuthenticatedRequest,
  type AuthenticatedRequest,
  type UserRole,
} from './server/auth.ts';
import { CLASS_LIST, db, initDatabase } from './server/db.ts';
import {
  MASTER_EXCEL_FILENAME,
  getMasterExcelBufferAndSync,
  getMasterExcelStatus,
  syncMasterAdmissionsExcel,
} from './server/excelMaster.ts';

initDatabase();

function safeSyncMasterExcel(): void {
  try {
    syncMasterAdmissionsExcel();
  } catch (err) {
    console.error('Master Excel sync warning:', err instanceof Error ? err.message : err);
  }
}

safeSyncMasterExcel();

const app = express();
const PORT = Number(process.env.PORT || 3000);

app.use(express.json({ limit: '15mb' }));

function safeStr(val: unknown, maxLen = 500): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function safeImageDataOrUrl(val: unknown): string {
  if (typeof val !== 'string') return '';
  const trimmed = val.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('data:image/png;base64,') || trimmed.startsWith('data:image/jpeg;base64,') || trimmed.startsWith('data:image/webp;base64,')) {
    return trimmed.slice(0, 4_000_000);
  }
  if (trimmed.startsWith('/src/assets/') || trimmed.startsWith('https://') || trimmed.startsWith('http://')) {
    return trimmed.slice(0, 500);
  }
  return '';
}

function getEnvAdminPasscode(): string {
  return process.env.ADMIN_PASSCODE ? process.env.ADMIN_PASSCODE.trim() : '';
}

function syncPwaIconsFromLogo(logoUrl: string): void {
  const m = logoUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/);
  if (!m) return;
  const ext = m[1] === 'jpeg' ? 'jpg' : m[1];
  const tmpSrc = path.join(os.tmpdir(), `school-logo-sync-${Date.now()}.${ext}`);
  try {
    fs.writeFileSync(tmpSrc, Buffer.from(m[2], 'base64'));
  } catch {
    return;
  }

  const publicDir = path.resolve(process.cwd(), 'public');
  const distDir = path.resolve(process.cwd(), 'dist');
  const targets = [
    { file: 'pwa-512x512.png', inner: '472x472', outer: '512x512' },
    { file: 'pwa-192x192.png', inner: '176x176', outer: '192x192' },
    { file: 'pwa-maskable-512x512.png', inner: '368x368', outer: '512x512' },
    { file: 'apple-touch-icon.png', inner: '156x156', outer: '180x180' },
    { file: 'favicon-64x64.png', inner: '58x58', outer: '64x64' },
    { file: 'school-logo.png', inner: '512x512', outer: '512x512' },
  ];

  let remaining = targets.length;
  const cleanup = () => {
    remaining -= 1;
    if (remaining <= 0) {
      fs.unlink(tmpSrc, () => {});
    }
  };

  for (const t of targets) {
    const outPublic = path.join(publicDir, t.file);
    execFile(
      'convert',
      [
        tmpSrc,
        '-background',
        'white',
        '-alpha',
        'remove',
        '-alpha',
        'off',
        '-resize',
        t.inner,
        '-gravity',
        'center',
        '-extent',
        t.outer,
        outPublic,
      ],
      (err) => {
        if (!err && fs.existsSync(distDir)) {
          try {
            fs.copyFileSync(outPublic, path.join(distDir, t.file));
          } catch {
            // ignore copy errors if dist is read-only
          }
        }
        cleanup();
      }
    );
  }
}

// ============================================================
// PUBLIC & AUTH ROUTES
// ============================================================

app.get('/api/public/school-info', (_req, res) => {
  const settings = db
    .prepare(
      `SELECT school_name, address, phone, email, logo_url, academic_session, principal_name,
              registration_no, admission_fee_amount, admission_fee_note, upi_id, upi_payee_name, payment_qr_url
       FROM school_settings WHERE id = 1`
    )
    .get();
  res.json(settings || {});
});

// Simple in-memory IP rate limit for public auth & online admission submissions
const admissionRateMap = new Map<string, { count: number; resetAt: number }>();

function checkPublicRateLimit(key: string, maxRequests = 20, windowMs = 15 * 60 * 1000): boolean {
  const now = Date.now();
  const entry = admissionRateMap.get(key);
  if (!entry || now > entry.resetAt) {
    admissionRateMap.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= maxRequests) return false;
  entry.count += 1;
  return true;
}

function getClientIp(req: express.Request): string {
  return safeStr(req.headers['x-forwarded-for'], 100).split(',')[0].trim() || req.ip || 'unknown';
}

function normalizePhoneDigits(phone: string): string {
  const d = (phone || '').replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) return d.slice(2);
  if (d.length === 11 && d.startsWith('0')) return d.slice(1);
  return d;
}

function computeNextAdmissionSerial(): { serial: number; studentCode: string } {
  const year = new Date().getFullYear();
  let maxSerial = 0;

  const stuRows = db.prepare('SELECT id, student_code FROM students').all() as Array<{
    id: number;
    student_code: string;
  }>;
  for (const r of stuRows) {
    if (r.id > maxSerial) maxSerial = r.id;
    const m = String(r.student_code || '').match(/(\d+)\s*$/);
    if (m) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n > maxSerial) maxSerial = n;
    }
  }

  const appRows = db
    .prepare("SELECT admission_serial, student_code FROM online_admissions WHERE status != 'rejected'")
    .all() as Array<{ admission_serial: number; student_code: string }>;
  for (const a of appRows) {
    if (Number.isFinite(a.admission_serial) && a.admission_serial > maxSerial) {
      maxSerial = a.admission_serial;
    }
    const m = String(a.student_code || '').match(/(\d+)\s*$/);
    if (m) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n > maxSerial) maxSerial = n;
    }
  }

  const nextSerial = maxSerial + 1;
  return {
    serial: nextSerial,
    studentCode: `VN-${year}-${String(nextSerial).padStart(3, '0')}`,
  };
}

function computeNextRollForClassIncludingPending(className: string): string {
  let maxRoll = 0;
  const stuRows = db
    .prepare('SELECT roll_no FROM students WHERE class_name = ?')
    .all(className) as Array<{ roll_no: string }>;
  for (const r of stuRows) {
    const n = Number(r.roll_no);
    if (Number.isFinite(n) && n > maxRoll) maxRoll = n;
  }

  const pendingRows = db
    .prepare("SELECT assigned_roll_no FROM online_admissions WHERE class_name = ? AND status = 'pending'")
    .all(className) as Array<{ assigned_roll_no: string }>;
  for (const p of pendingRows) {
    const n = Number(p.assigned_roll_no);
    if (Number.isFinite(n) && n > maxRoll) maxRoll = n;
  }

  return String(maxRoll + 1).padStart(2, '0');
}

function generateApplicationNo(serial: number): string {
  const year = new Date().getFullYear();
  return `APP-${year}-${String(serial).padStart(4, '0')}`;
}

// Public Applicant Register / Login (isolated from internal admin/teacher/student sessions)
app.post('/api/public/auth/register', (req, res) => {
  if (!checkPublicRateLimit(`reg:${getClientIp(req)}`, 20)) {
    res.status(429).json({ error: 'Too many signup attempts. Please wait a few minutes.' });
    return;
  }

  const name = safeStr(req.body?.name, 140);
  const phone = safeStr(req.body?.phone, 40);
  const email = safeStr(req.body?.email, 120).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';

  if (!name || phone.replace(/\D/g, '').length < 8) {
    res.status(400).json({ error: 'Full name and a valid mobile number are required.' });
    return;
  }
  if (email && !isValidEmail(email)) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  if (password.length < 6) {
    res.status(400).json({ error: 'Password must be at least 6 characters.' });
    return;
  }

  const normalizedPhone = normalizePhoneDigits(phone);
  const existingRows = db
    .prepare('SELECT id, phone, email FROM public_applicants')
    .all() as Array<{ id: number; phone: string; email: string }>;
  const duplicate = existingRows.find(
    (row) =>
      normalizePhoneDigits(row.phone) === normalizedPhone ||
      (email && row.email && row.email.toLowerCase() === email)
  );
  if (duplicate) {
    res.status(409).json({
      error: 'An account with this mobile number or email already exists. Please Sign In instead.',
    });
    return;
  }

  const now = new Date().toISOString();
  const passwordHash = hashPassword(password);
  const result = db
    .prepare(
      'INSERT INTO public_applicants (name, phone, email, password_hash, created_at) VALUES (?, ?, ?, ?, ?)'
    )
    .run(name, phone, email, passwordHash, now);

  const applicant = {
    id: Number(result.lastInsertRowid),
    name,
    phone,
    email,
  };
  const token = signApplicantToken(applicant);
  res.status(201).json({ token, applicant });
});

app.post('/api/public/auth/login', (req, res) => {
  if (!checkPublicRateLimit(`login:${getClientIp(req)}`, 30)) {
    res.status(429).json({ error: 'Too many login attempts. Please wait a few minutes.' });
    return;
  }

  const identifier = safeStr(req.body?.identifier, 120);
  const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
  if (!identifier || !password) {
    res.status(400).json({ error: 'Mobile number / email and password are required.' });
    return;
  }

  const lowerId = identifier.toLowerCase();
  const normPhone = normalizePhoneDigits(identifier);
  const allApplicants = db
    .prepare('SELECT id, name, phone, email, password_hash FROM public_applicants')
    .all() as Array<{ id: number; name: string; phone: string; email: string; password_hash: string }>;

  const matched = allApplicants.find(
    (a) =>
      (a.email && a.email.toLowerCase() === lowerId) ||
      (normPhone.length >= 8 && normalizePhoneDigits(a.phone) === normPhone)
  );

  if (!matched || !verifyPassword(password, matched.password_hash)) {
    res.status(401).json({ error: 'Invalid mobile/email or password.' });
    return;
  }

  const applicant = {
    id: matched.id,
    name: matched.name,
    phone: matched.phone,
    email: matched.email || '',
  };
  const token = signApplicantToken(applicant);
  res.json({ token, applicant });
});

app.get('/api/public/auth/me', requireApplicantAuth, (req: ApplicantAuthenticatedRequest, res) => {
  res.json({ applicant: req.applicantUser });
});

app.get('/api/public/admission-config', requireApplicantAuth, (_req, res) => {
  const school = db
    .prepare(
      `SELECT school_name, address, phone, email, logo_url, academic_session, principal_name,
              registration_no, headmaster_signature_url, upi_id, upi_payee_name, payment_qr_url,
              admission_fee_amount, admission_fee_note
       FROM school_settings WHERE id = 1`
    )
    .get();
  const nextSeq = computeNextAdmissionSerial();
  const nextRollByClass: Record<string, string> = {};
  for (const cls of CLASS_LIST) {
    nextRollByClass[cls] = computeNextRollForClassIncludingPending(cls);
  }
  res.json({
    school: school || {},
    nextAdmissionSerial: nextSeq.serial,
    nextStudentCode: nextSeq.studentCode,
    nextRollByClass,
  });
});

app.get(
  '/api/public/my-admissions',
  requireApplicantAuth,
  (req: ApplicantAuthenticatedRequest, res) => {
    const rows = db
      .prepare(
        `SELECT id, application_no, admission_serial, assigned_roll_no, name, dob, class_name,
                father_name, mother_name, father_occupation, phone, email, aadhaar_no, blood_group,
                address, previous_school, photo_url, status, student_code,
                payment_amount, payment_mode, transaction_ref, payment_status, payer_note,
                payment_proof_url, admin_note, created_at, reviewed_at
         FROM online_admissions
         WHERE applicant_id = ?
         ORDER BY id DESC`
      )
      .all(req.applicantUser!.id);
    res.json(rows);
  }
);

app.post(
  '/api/public/admissions',
  requireApplicantAuth,
  (req: ApplicantAuthenticatedRequest, res) => {
    if (!checkPublicRateLimit(`adm:${req.applicantUser!.id}:${getClientIp(req)}`, 15)) {
      res.status(429).json({
        error: 'Too many applications submitted. Please wait a few minutes and try again.',
      });
      return;
    }

    const name = safeStr(req.body?.name, 140);
    const dob = safeStr(req.body?.dob, 30);
    const className = safeStr(req.body?.class_name, 40);
    const fatherName = safeStr(req.body?.father_name, 140);
    const motherName = safeStr(req.body?.mother_name, 140);
    const fatherOccupation = safeStr(req.body?.father_occupation, 120);
    const phone = safeStr(req.body?.phone, 40) || req.applicantUser!.phone;
    const email = safeStr(req.body?.email, 120).toLowerCase() || req.applicantUser!.email;
    const aadhaarNo = safeStr(req.body?.aadhaar_no, 30);
    const bloodGroup = safeStr(req.body?.blood_group, 15);
    const address = safeStr(req.body?.address, 300);
    const previousSchool = safeStr(req.body?.previous_school, 160);
    const rawPhoto = req.body?.photo_url;
    const photoUrl =
      typeof rawPhoto === 'string' && rawPhoto.length <= 450_000 ? safeImageDataOrUrl(rawPhoto) : '';
    const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';

    const rawPaymentMode = safeStr(req.body?.payment_mode, 40);
    const transactionRef = safeStr(req.body?.transaction_ref, 100);
    const payerNote = safeStr(req.body?.payer_note, 200);
    const paymentConfirmed = req.body?.payment_confirmed === true;
    const rawPaymentProof = req.body?.payment_proof_url;
    const paymentProofUrl =
      typeof rawPaymentProof === 'string' && rawPaymentProof.length <= 450_000
        ? safeImageDataOrUrl(rawPaymentProof)
        : '';

    if (!name || !dob || !className || !fatherName || !phone || !address) {
      res.status(400).json({
        error: 'Student Name, Date of Birth, Class, Father Name, Phone, and Address are required.',
      });
      return;
    }

    if (!(CLASS_LIST as readonly string[]).includes(className)) {
      res.status(400).json({ error: 'Please select a valid class.' });
      return;
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(dob)) {
      res.status(400).json({ error: 'Please enter a valid Date of Birth.' });
      return;
    }

    if (phone.replace(/\D/g, '').length < 8) {
      res.status(400).json({ error: 'Please enter a valid mobile / WhatsApp number.' });
      return;
    }

    if (email && !isValidEmail(email)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }

    if (password && password.length < 6) {
      res.status(400).json({ error: 'Portal password must be at least 6 characters (or leave blank).' });
      return;
    }

    // Server-authoritative admission fee amount from dashboard settings (never trust client amount)
    const feeCfg = db
      .prepare('SELECT admission_fee_amount FROM school_settings WHERE id = 1')
      .get() as { admission_fee_amount?: number } | undefined;
    const requiredFee = Math.max(0, Number(feeCfg?.admission_fee_amount) || 0);

    let paymentMode = 'Free';
    let paymentStatus = 'free';
    let finalTxnRef = '';

    if (requiredFee > 0) {
      const allowedModes = ['UPI / QR', 'Bank Transfer'];
      if (!allowedModes.includes(rawPaymentMode)) {
        res.status(400).json({
          error: `Admission fee payment of ₹${requiredFee} via UPI / QR or Bank Transfer is mandatory before submitting this form.`,
        });
        return;
      }
      if (!paymentConfirmed) {
        res.status(400).json({
          error: `Please complete the ₹${requiredFee} admission fee payment and confirm payment before submitting.`,
        });
        return;
      }
      const cleanedRef = transactionRef.replace(/\s+/g, '');
      if (!/^[A-Za-z0-9_-]{8,64}$/.test(cleanedRef) || /^(.)\1+$/.test(cleanedRef)) {
        res.status(400).json({
          error: `Please pay ₹${requiredFee} admission fee and enter a valid UTR / Transaction Reference Number (at least 8 characters).`,
        });
        return;
      }
      const dupOnline = db
        .prepare(
          "SELECT id FROM online_admissions WHERE LOWER(transaction_ref) = LOWER(?) AND status != 'rejected'"
        )
        .get(cleanedRef);
      const dupFee = db
        .prepare("SELECT id FROM fees WHERE transaction_ref != '' AND LOWER(transaction_ref) = LOWER(?)")
        .get(cleanedRef);
      if (dupOnline || dupFee) {
        res.status(409).json({
          error: 'This UTR / Transaction Reference Number has already been used. Please enter a unique payment reference.',
        });
        return;
      }
      paymentMode = rawPaymentMode;
      paymentStatus = 'submitted';
      finalTxnRef = cleanedRef.toUpperCase();
    }

    const passwordHash = password ? hashPassword(password) : '';
    const now = new Date().toISOString();

    try {
      let createdRecord: Record<string, unknown> | undefined;

      const tx = db.transaction(() => {
        const nextSeq = computeNextAdmissionSerial();
        const assignedRollNo = computeNextRollForClassIncludingPending(className);
        const applicationNo = generateApplicationNo(nextSeq.serial);

        const result = db
          .prepare(`
            INSERT INTO online_admissions (
              application_no, applicant_id, admission_serial, assigned_roll_no,
              name, dob, class_name, father_name, mother_name,
              father_occupation, phone, email, aadhaar_no, blood_group, address,
              previous_school, photo_url, password_hash, status, student_code,
              payment_amount, payment_mode, transaction_ref, payment_status, payer_note,
              payment_proof_url, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?, ?)
          `)
          .run(
            applicationNo,
            req.applicantUser!.id,
            nextSeq.serial,
            assignedRollNo,
            name,
            dob,
            className,
            fatherName,
            motherName,
            fatherOccupation,
            phone,
            email,
            aadhaarNo,
            bloodGroup,
            address,
            previousSchool,
            photoUrl,
            passwordHash,
            nextSeq.studentCode,
            requiredFee,
            paymentMode,
            finalTxnRef,
            paymentStatus,
            payerNote,
            requiredFee > 0 ? paymentProofUrl : '',
            now
          );

        createdRecord = db
          .prepare(
            `SELECT id, application_no, admission_serial, assigned_roll_no, name, dob, class_name,
                    father_name, mother_name, father_occupation, phone, email, aadhaar_no, blood_group,
                    address, previous_school, photo_url, status, student_code,
                    payment_amount, payment_mode, transaction_ref, payment_status, payer_note,
                    payment_proof_url, admin_note, created_at, reviewed_at
             FROM online_admissions WHERE id = ?`
          )
          .get(result.lastInsertRowid) as Record<string, unknown>;
      });
      tx.immediate();

      safeSyncMasterExcel();
      res.status(201).json(createdRecord);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to submit online admission application.',
      });
    }
  }
);

function resolveSafeAppOrigin(req: express.Request): string {
  const rawOrigin = safeStr(req.query.origin, 300);
  if (rawOrigin) {
    try {
      const parsed = new URL(rawOrigin);
      if (parsed.protocol === 'https:' || parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') {
        return parsed.origin;
      }
    } catch {
      // fall through to request host
    }
  }
  const protoHeader = safeStr(req.headers['x-forwarded-proto'], 20).split(',')[0].trim();
  const proto = protoHeader === 'https' ? 'https' : req.protocol || 'https';
  const host = safeStr(req.headers['x-forwarded-host'] || req.headers.host, 200) || `localhost:${PORT}`;
  return `${proto}://${host}`;
}

app.get('/api/download/desktop-launcher', (req, res) => {
  const appUrl = resolveSafeAppOrigin(req);
  const settings = db.prepare('SELECT school_name FROM school_settings WHERE id = 1').get() as
    | { school_name: string }
    | undefined;
  const schoolName = (settings?.school_name || 'Iqra School Portal').replace(/["\r\n]/g, '');

  const batContent = [
    '@echo off',
    `title ${schoolName}`,
    `set "APP_URL=${appUrl}"`,
    'where msedge >nul 2>nul && (start "" msedge --app="%APP_URL%" & exit /b)',
    'if exist "%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe" (start "" "%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe" --app="%APP_URL%" & exit /b)',
    'if exist "%ProgramFiles%\\Microsoft\\Edge\\Application\\msedge.exe" (start "" "%ProgramFiles%\\Microsoft\\Edge\\Application\\msedge.exe" --app="%APP_URL%" & exit /b)',
    'if exist "%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe" (start "" "%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe" --app="%APP_URL%" & exit /b)',
    'if exist "%ProgramFiles(x86)%\\Google\\Chrome\\Application\\chrome.exe" (start "" "%ProgramFiles(x86)%\\Google\\Chrome\\Application\\chrome.exe" --app="%APP_URL%" & exit /b)',
    'start "" "%APP_URL%"',
    '',
  ].join('\r\n');

  res.setHeader('Content-Type', 'application/octet-stream');
  res.setHeader('Content-Disposition', 'attachment; filename="Iqra_School_App.bat"');
  res.send(batContent);
});

app.get('/api/download/html-launcher', (req, res) => {
  const appUrl = resolveSafeAppOrigin(req);
  const settings = db.prepare('SELECT school_name FROM school_settings WHERE id = 1').get() as
    | { school_name: string }
    | undefined;
  const schoolName = (settings?.school_name || 'Iqra Islamic Institute of Education').replace(/[<>&"]/g, '');
  const escapedUrl = appUrl.replace(/"/g, '&quot;');

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="refresh" content="0;url=${escapedUrl}" />
  <title>${schoolName}</title>
  <style>
    body{font-family:system-ui,sans-serif;background:#F8FAFC;color:#0F172A;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0}
    .card{background:#fff;padding:28px;border:1px solid #d4d4d8;border-radius:14px;text-align:center;max-width:380px}
    a{display:inline-block;margin-top:14px;padding:10px 18px;background:#0D3440;color:#fff;text-decoration:none;border-radius:8px;font-weight:600}
  </style>
</head>
<body>
  <div class="card">
    <h2>${schoolName}</h2>
    <p>Opening School Management App...</p>
    <a href="${escapedUrl}">Open App Now</a>
  </div>
  <script>window.location.replace(${JSON.stringify(appUrl)});</script>
</body>
</html>`;

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="Iqra_School_Portal.html"');
  res.send(html);
});

app.get('/api/download/keepalive-script', (req, res) => {
  const appUrl = resolveSafeAppOrigin(req);
  const psScript = [
    '@echo off',
    'title Iqra School 24x7 Keep-Alive',
    `set "PING_URL=${appUrl}/ping"`,
    'echo ==============================================================',
    'echo   Iqra School 24x7 Keep-Alive is RUNNING automatically.',
    'echo   Nothing to type here! Just minimize (-) this window.',
    'echo   (Kichu likhte hobe na - ei window minimize kore rakhun)',
    'echo ==============================================================',
    ':loop',
    'powershell -NoProfile -Command "try { $r = Invoke-WebRequest -UseBasicParsing -Uri $env:PING_URL -TimeoutSec 15; Write-Host (\'[\' + (Get-Date -Format \'HH:mm:ss\') + \'] Server Active (HTTP \' + $r.StatusCode + \')\') } catch { Write-Host (\'[\' + (Get-Date -Format \'HH:mm:ss\') + \'] Reconnecting...\') }"',
    'timeout /t 240 /nobreak >nul',
    'goto loop',
    '',
  ].join('\r\n');

  res.setHeader('Content-Type', 'application/octet-stream');
  res.setHeader('Content-Disposition', 'attachment; filename="Iqra_School_24x7_KeepAlive.bat"');
  res.send(psScript);
});

app.get('/api/auth/status', (_req, res) => {
  const envPass = getEnvAdminPasscode();
  const adminRow = db.prepare('SELECT id, username, display_name FROM admin_credentials WHERE id = 1').get() as
    | { id: number; username: string; display_name: string }
    | undefined;
  res.json({
    adminConfigured: Boolean(envPass || adminRow),
    usesEnvPasscode: Boolean(envPass),
    adminUsername: adminRow?.username || 'admin',
  });
});

app.post('/api/auth/bootstrap-admin', (req, res) => {
  const envPass = getEnvAdminPasscode();
  if (envPass) {
    res.status(409).json({ error: 'Admin passcode is managed via server environment configuration.' });
    return;
  }
  const existing = db.prepare('SELECT id FROM admin_credentials WHERE id = 1').get();
  if (existing) {
    res.status(409).json({ error: 'Admin account is already configured.' });
    return;
  }

  const username = safeStr(req.body?.username, 60) || 'admin';
  const email = safeStr(req.body?.email, 120);
  const displayName = safeStr(req.body?.displayName, 100) || 'School Administrator';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (password.length < 6) {
    res.status(400).json({ error: 'Password must be at least 6 characters.' });
    return;
  }

  const now = new Date().toISOString();
  const hash = hashPassword(password);

  db.prepare(`
    INSERT INTO admin_credentials (id, username, email, display_name, password_hash, created_at)
    VALUES (1, ?, ?, ?, ?, ?)
  `).run(username, email, displayName, hash, now);

  if (email) {
    db.prepare(`
      INSERT OR IGNORE INTO admin_emails (email, label, created_at)
      VALUES (?, ?, ?)
    `).run(email.toLowerCase(), 'Primary Admin', now);
  }

  const user = {
    role: 'admin' as const,
    id: 1,
    code: email || username,
    name: displayName,
  };
  const token = signToken(user);
  res.json({ token, user });
});

app.post('/api/auth/login', (req, res) => {
  const role = safeStr(req.body?.role, 20) as UserRole;
  const identifier = safeStr(req.body?.identifier, 120);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!['admin', 'teacher', 'student'].includes(role) || !identifier || !password) {
    res.status(400).json({ error: 'Role, ID/Username, and Password are required.' });
    return;
  }

  if (role === 'admin') {
    const envPass = getEnvAdminPasscode();
    const adminRow = db
      .prepare('SELECT id, username, email, display_name, password_hash FROM admin_credentials WHERE id = 1')
      .get() as { id: number; username: string; email: string; display_name: string; password_hash: string } | undefined;

    if (!envPass && !adminRow) {
      res.status(400).json({ error: 'Admin account has not been set up yet.' });
      return;
    }

    const normalizedId = identifier.toLowerCase();
    const isEmailFormat = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedId);
    const usernameMatch = adminRow
      ? adminRow.username.toLowerCase() === normalizedId
      : normalizedId === 'admin';
    const primaryEmailMatch = Boolean(adminRow?.email) && adminRow!.email.toLowerCase() === normalizedId;
    const extraEmailRow = db
      .prepare('SELECT id, email FROM admin_emails WHERE LOWER(email) = ?')
      .get(normalizedId) as { id: number; email: string } | undefined;

    // Admin can log in using their username, registered email, or any valid email ID
    const identifierAllowed = usernameMatch || primaryEmailMatch || Boolean(extraEmailRow) || isEmailFormat;

    const envPassValid = Boolean(envPass) && timingSafeEqualStr(password, envPass);
    const dbPassValid = Boolean(adminRow?.password_hash) && verifyPassword(password, adminRow!.password_hash);
    const passwordValid = envPassValid || dbPassValid;

    if (!identifierAllowed || !passwordValid) {
      res.status(401).json({ error: 'Invalid admin email/username or password.' });
      return;
    }

    const user = {
      role: 'admin' as const,
      id: 1,
      code: isEmailFormat ? identifier : adminRow?.username || identifier,
      name: adminRow?.display_name || 'School Administrator',
    };
    res.json({ token: signToken(user), user });
    return;
  }

  if (role === 'teacher') {
    const teacher = db
      .prepare(
        "SELECT id, teacher_code, name, email, password_hash FROM teachers WHERE LOWER(teacher_code) = LOWER(?) OR (email != '' AND LOWER(email) = LOWER(?))"
      )
      .get(identifier, identifier) as
      | { id: number; teacher_code: string; name: string; email: string; password_hash: string }
      | undefined;

    if (!teacher || !teacher.password_hash || !verifyPassword(password, teacher.password_hash)) {
      res.status(401).json({
        error: 'Invalid Teacher Email/ID or password. Ask Admin to set your valid email and password.',
      });
      return;
    }

    const user = {
      role: 'teacher' as const,
      id: teacher.id,
      code: teacher.email || teacher.teacher_code,
      name: teacher.name,
    };
    res.json({ token: signToken(user), user });
    return;
  }

  if (role === 'student') {
    const student = db
      .prepare(
        "SELECT id, student_code, name, email, class_name, password_hash FROM students WHERE LOWER(student_code) = LOWER(?) OR (email != '' AND LOWER(email) = LOWER(?))"
      )
      .get(identifier, identifier) as
      | { id: number; student_code: string; name: string; email: string; class_name: string; password_hash: string }
      | undefined;

    if (!student || !student.password_hash || !verifyPassword(password, student.password_hash)) {
      res.status(401).json({
        error: 'Invalid Student Email/ID or password. Ask Admin to set your valid email and password.',
      });
      return;
    }

    const user = {
      role: 'student' as const,
      id: student.id,
      code: student.email || student.student_code,
      name: student.name,
      class_name: student.class_name,
    };
    res.json({ token: signToken(user), user });
    return;
  }
});

app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ user: req.authUser });
});

app.post('/api/auth/refresh', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  res.json({ token: signToken(user), user });
});

// ============================================================
// ADMIN ACCOUNT & MULTI-EMAIL ACCESS
// ============================================================

app.get('/api/admin/account', requireAuth, requireRole('admin'), (_req, res) => {
  const adminRow = db
    .prepare('SELECT id, username, email, display_name, created_at FROM admin_credentials WHERE id = 1')
    .get() as
    | { id: number; username: string; email: string; display_name: string; created_at: string }
    | undefined;
  const schoolRow = db.prepare('SELECT email FROM school_settings WHERE id = 1').get() as
    | { email: string }
    | undefined;
  const extraEmails = db
    .prepare('SELECT id, email, label, created_at FROM admin_emails ORDER BY id ASC')
    .all();

  res.json({
    username: adminRow?.username || 'admin',
    email: adminRow?.email || '',
    display_name: adminRow?.display_name || 'School Administrator',
    school_email: schoolRow?.email || '',
    usesEnvPasscode: Boolean(getEnvAdminPasscode()),
    extraEmails,
  });
});

app.put('/api/admin/account', requireAuth, requireRole('admin'), (req, res) => {
  const username = safeStr(req.body?.username, 60) || 'admin';
  const email = safeStr(req.body?.email, 120);
  const displayName = safeStr(req.body?.display_name, 100) || 'School Administrator';
  const newPassword = typeof req.body?.new_password === 'string' ? req.body.new_password : '';

  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }

  if (newPassword && newPassword.length < 6) {
    res.status(400).json({ error: 'New password must be at least 6 characters.' });
    return;
  }

  const existing = db
    .prepare('SELECT id, password_hash FROM admin_credentials WHERE id = 1')
    .get() as { id: number; password_hash: string } | undefined;
  const now = new Date().toISOString();

  if (!existing) {
    const hash = hashPassword(newPassword || getEnvAdminPasscode() || 'admin123');
    db.prepare(`
      INSERT INTO admin_credentials (id, username, email, display_name, password_hash, created_at)
      VALUES (1, ?, ?, ?, ?, ?)
    `).run(username, email, displayName, hash, now);
  } else {
    const passwordHash = newPassword ? hashPassword(newPassword) : existing.password_hash;
    db.prepare(`
      UPDATE admin_credentials
      SET username = ?, email = ?, display_name = ?, password_hash = ?
      WHERE id = 1
    `).run(username, email, displayName, passwordHash);
  }

  const extraEmails = db
    .prepare('SELECT id, email, label, created_at FROM admin_emails ORDER BY id ASC')
    .all();

  res.json({
    username,
    email,
    display_name: displayName,
    extraEmails,
  });
});

app.post('/api/admin/emails', requireAuth, requireRole('admin'), (req, res) => {
  const email = safeStr(req.body?.email, 120).toLowerCase();
  const label = safeStr(req.body?.label, 60) || 'Admin Access';

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }

  const dup = db.prepare('SELECT id FROM admin_emails WHERE LOWER(email) = ?').get(email);
  if (dup) {
    res.status(409).json({ error: 'This email is already registered for admin access.' });
    return;
  }

  const now = new Date().toISOString();
  const info = db
    .prepare('INSERT INTO admin_emails (email, label, created_at) VALUES (?, ?, ?)')
    .run(email, label, now);

  const created = db
    .prepare('SELECT id, email, label, created_at FROM admin_emails WHERE id = ?')
    .get(info.lastInsertRowid);
  res.json(created);
});

app.delete('/api/admin/emails/:id', requireAuth, requireRole('admin'), (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) {
    res.status(400).json({ error: 'Invalid email id' });
    return;
  }
  db.prepare('DELETE FROM admin_emails WHERE id = ?').run(id);
  res.json({ success: true });
});

// ============================================================
// SCHOOL SETTINGS
// ============================================================

app.get('/api/settings', requireAuth, (_req, res) => {
  const settings = db.prepare('SELECT * FROM school_settings WHERE id = 1').get();
  res.json(settings);
});

app.put('/api/settings', requireAuth, requireRole('admin'), (req, res) => {
  const schoolName = safeStr(req.body?.school_name, 160);
  const address = safeStr(req.body?.address, 250);
  const phone = safeStr(req.body?.phone, 60);
  const email = safeStr(req.body?.email, 120);
  const logoUrl = safeImageDataOrUrl(req.body?.logo_url);
  const academicSession = safeStr(req.body?.academic_session, 40) || '2026-2027';
  const principalName = safeStr(req.body?.principal_name, 120);
  const registrationNo = safeStr(req.body?.registration_no, 80);
  const rawSignature = req.body?.headmaster_signature_url;
  const parsedSignature =
    rawSignature === ''
      ? ''
      : safeImageDataOrUrl(rawSignature);
  const upiId = safeStr(req.body?.upi_id, 120);
  const upiPayeeName = safeStr(req.body?.upi_payee_name, 120);
  const admissionFeeAmount = Math.max(0, Number(req.body?.admission_fee_amount) || 0);
  const admissionFeeNote = safeStr(req.body?.admission_fee_note, 250);
  const rawPaymentQr = req.body?.payment_qr_url;
  const parsedPaymentQr =
    rawPaymentQr === ''
      ? ''
      : safeImageDataOrUrl(rawPaymentQr);

  if (!schoolName || !address || !phone || !email) {
    res.status(400).json({ error: 'School name, address, phone, and email are required.' });
    return;
  }

  const current = db
    .prepare('SELECT logo_url, payment_qr_url, headmaster_signature_url FROM school_settings WHERE id = 1')
    .get() as { logo_url: string; payment_qr_url: string; headmaster_signature_url: string } | undefined;
  const finalLogo = logoUrl || current?.logo_url || '';
  const finalSignature =
    rawSignature === undefined ? current?.headmaster_signature_url || '' : parsedSignature;
  const finalPaymentQr =
    rawPaymentQr === undefined ? current?.payment_qr_url || '' : parsedPaymentQr;
  const now = new Date().toISOString();

  db.prepare(`
    UPDATE school_settings
    SET school_name = ?, address = ?, phone = ?, email = ?, logo_url = ?, academic_session = ?, principal_name = ?,
        registration_no = ?, headmaster_signature_url = ?, upi_id = ?, upi_payee_name = ?, payment_qr_url = ?,
        admission_fee_amount = ?, admission_fee_note = ?, updated_at = ?
    WHERE id = 1
  `).run(
    schoolName,
    address,
    phone,
    email,
    finalLogo,
    academicSession,
    principalName,
    registrationNo,
    finalSignature,
    upiId,
    upiPayeeName,
    finalPaymentQr,
    admissionFeeAmount,
    admissionFeeNote,
    now
  );

  if (logoUrl) {
    syncPwaIconsFromLogo(finalLogo);
  }

  const updated = db.prepare('SELECT * FROM school_settings WHERE id = 1').get();
  res.json(updated);
});

// ============================================================
// DASHBOARD OVERVIEW STATS
// ============================================================

app.get('/api/dashboard/stats', requireAuth, requireRole('admin'), (_req: AuthenticatedRequest, res) => {
  const totalStudents = (db.prepare('SELECT COUNT(*) as cnt FROM students').get() as { cnt: number }).cnt;
  const totalTeachers = (db.prepare('SELECT COUNT(*) as cnt FROM teachers').get() as { cnt: number }).cnt;
  const totalSubjects = (db.prepare('SELECT COUNT(*) as cnt FROM subjects').get() as { cnt: number }).cnt;
  const totalFees = (db.prepare('SELECT COALESCE(SUM(total_amount), 0) as total FROM fees').get() as { total: number }).total;

  const classDistribution = db
    .prepare('SELECT class_name, COUNT(*) as count FROM students GROUP BY class_name ORDER BY class_name')
    .all();

  const recentStudents = db
    .prepare('SELECT id, student_code, roll_no, name, class_name, admission_date FROM students ORDER BY id DESC LIMIT 5')
    .all();

  const recentReceipts = db
    .prepare(`
      SELECT f.id, f.receipt_no, f.fee_month, f.total_amount, f.payment_date, s.name as student_name, s.class_name, s.roll_no
      FROM fees f
      JOIN students s ON s.id = f.student_id
      ORDER BY f.id DESC LIMIT 5
    `)
    .all();

  res.json({
    totalStudents,
    totalTeachers,
    totalSubjects,
    totalFees,
    classDistribution,
    recentStudents,
    recentReceipts,
  });
});

// ============================================================
// STUDENTS & ADMISSIONS
// ============================================================

const STUDENT_PUBLIC_COLUMNS = `
  id, student_code, roll_no, name, dob, class_name, father_name, mother_name,
  father_occupation, phone, email, aadhaar_no, blood_group, address, photo_url,
  fee_due, fee_due_note, admission_date, created_at,
  CASE WHEN password_hash != '' THEN 1 ELSE 0 END as has_password
`;

app.get('/api/students', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  if (user.role === 'student') {
    const row = db.prepare(`SELECT ${STUDENT_PUBLIC_COLUMNS} FROM students WHERE id = ?`).get(user.id);
    res.json(row ? [row] : []);
    return;
  }
  const className = safeStr(req.query.className, 40);
  if (className && className !== 'All') {
    const rows = db
      .prepare(`SELECT ${STUDENT_PUBLIC_COLUMNS} FROM students WHERE class_name = ? ORDER BY CAST(roll_no AS INTEGER), roll_no, name`)
      .all(className);
    res.json(rows);
    return;
  }
  const rows = db
    .prepare(`SELECT ${STUDENT_PUBLIC_COLUMNS} FROM students ORDER BY id DESC`)
    .all();
  res.json(rows);
});

function generateStudentCode(): string {
  return computeNextAdmissionSerial().studentCode;
}

app.post('/api/students', requireAuth, requireRole('admin', 'teacher'), (req: AuthenticatedRequest, res) => {
  const name = safeStr(req.body?.name, 140);
  const rollNo = safeStr(req.body?.roll_no, 30);
  const dob = safeStr(req.body?.dob, 30);
  const className = safeStr(req.body?.class_name, 40);
  const fatherName = safeStr(req.body?.father_name, 140);
  const motherName = safeStr(req.body?.mother_name, 140);
  const fatherOccupation = safeStr(req.body?.father_occupation, 120);
  const phone = safeStr(req.body?.phone, 40);
  const email = safeStr(req.body?.email, 120).toLowerCase();
  const aadhaarNo = safeStr(req.body?.aadhaar_no, 30);
  const bloodGroup = safeStr(req.body?.blood_group, 15);
  const address = safeStr(req.body?.address, 300);
  const photoUrl = safeImageDataOrUrl(req.body?.photo_url);
  const admissionDate = safeStr(req.body?.admission_date, 30) || new Date().toISOString().slice(0, 10);
  const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
  const customCode = safeStr(req.body?.student_code, 40);
  const isAdmin = req.authUser!.role === 'admin';
  const feeDue = isAdmin ? Math.max(0, Number(req.body?.fee_due) || 0) : 0;
  const feeDueNote = isAdmin ? safeStr(req.body?.fee_due_note, 200) : '';

  if (!name || !rollNo || !dob || !className || !fatherName || !phone || !address) {
    res.status(400).json({ error: 'Name, Roll No, DOB, Class, Father Name, Phone, and Address are required.' });
    return;
  }

  if (email && !isValidEmail(email)) {
    res.status(400).json({ error: 'Please enter a valid student email address.' });
    return;
  }

  if (email) {
    const dupEmail = db.prepare('SELECT id FROM students WHERE LOWER(email) = LOWER(?)').get(email);
    if (dupEmail) {
      res.status(409).json({ error: 'This student email ID is already in use.' });
      return;
    }
  }

  const studentCode = customCode || generateStudentCode();
  const passwordHash = password ? hashPassword(password) : '';
  const now = new Date().toISOString();

  try {
    const result = db.prepare(`
      INSERT INTO students (
        student_code, roll_no, name, dob, class_name, father_name, mother_name,
        father_occupation, phone, email, aadhaar_no, blood_group, address, photo_url,
        password_hash, fee_due, fee_due_note, admission_date, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      studentCode,
      rollNo,
      name,
      dob,
      className,
      fatherName,
      motherName,
      fatherOccupation,
      phone,
      email,
      aadhaarNo,
      bloodGroup,
      address,
      photoUrl,
      passwordHash,
      feeDue,
      feeDueNote,
      admissionDate,
      now
    );

    safeSyncMasterExcel();
    const created = db.prepare(`SELECT ${STUDENT_PUBLIC_COLUMNS} FROM students WHERE id = ?`).get(result.lastInsertRowid);
    res.status(201).json(created);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to admit student' });
  }
});

app.put('/api/students/:id', requireAuth, requireRole('admin'), (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid student ID' });
    return;
  }

  const existing = db.prepare('SELECT * FROM students WHERE id = ?').get(id) as
    | { photo_url: string; password_hash: string; student_code: string; email: string; fee_due: number; fee_due_note: string }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Student not found' });
    return;
  }

  const name = safeStr(req.body?.name, 140);
  const rollNo = safeStr(req.body?.roll_no, 30);
  const dob = safeStr(req.body?.dob, 30);
  const className = safeStr(req.body?.class_name, 40);
  const fatherName = safeStr(req.body?.father_name, 140);
  const motherName = safeStr(req.body?.mother_name, 140);
  const fatherOccupation = safeStr(req.body?.father_occupation, 120);
  const phone = safeStr(req.body?.phone, 40);
  const email = req.body?.email !== undefined ? safeStr(req.body.email, 120).toLowerCase() : existing.email;
  const aadhaarNo = safeStr(req.body?.aadhaar_no, 30);
  const bloodGroup = safeStr(req.body?.blood_group, 15);
  const address = safeStr(req.body?.address, 300);
  const photoUrl = req.body?.photo_url !== undefined ? safeImageDataOrUrl(req.body.photo_url) : existing.photo_url;
  const admissionDate = safeStr(req.body?.admission_date, 30) || new Date().toISOString().slice(0, 10);
  const newPassword = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
  const passwordHash = newPassword ? hashPassword(newPassword) : existing.password_hash;
  const feeDue =
    req.body?.fee_due !== undefined ? Math.max(0, Number(req.body.fee_due) || 0) : existing.fee_due || 0;
  const feeDueNote =
    req.body?.fee_due_note !== undefined ? safeStr(req.body.fee_due_note, 200) : existing.fee_due_note || '';

  if (!name || !rollNo || !dob || !className || !fatherName || !phone || !address) {
    res.status(400).json({ error: 'Required fields missing' });
    return;
  }

  if (email && !isValidEmail(email)) {
    res.status(400).json({ error: 'Please enter a valid student email address.' });
    return;
  }

  if (email) {
    const dupEmail = db.prepare('SELECT id FROM students WHERE LOWER(email) = LOWER(?) AND id != ?').get(email, id);
    if (dupEmail) {
      res.status(409).json({ error: 'This student email ID is already assigned to another student.' });
      return;
    }
  }

  db.prepare(`
    UPDATE students
    SET roll_no = ?, name = ?, dob = ?, class_name = ?, father_name = ?, mother_name = ?,
        father_occupation = ?, phone = ?, email = ?, aadhaar_no = ?, blood_group = ?, address = ?,
        photo_url = ?, password_hash = ?, fee_due = ?, fee_due_note = ?, admission_date = ?
    WHERE id = ?
  `).run(
    rollNo,
    name,
    dob,
    className,
    fatherName,
    motherName,
    fatherOccupation,
    phone,
    email,
    aadhaarNo,
    bloodGroup,
    address,
    photoUrl,
    passwordHash,
    feeDue,
    feeDueNote,
    admissionDate,
    id
  );

  safeSyncMasterExcel();
  const updated = db.prepare(`SELECT ${STUDENT_PUBLIC_COLUMNS} FROM students WHERE id = ?`).get(id);
  res.json(updated);
});

app.put('/api/students/:id/fee-due', requireAuth, requireRole('admin'), (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid student ID' });
    return;
  }
  const existing = db.prepare('SELECT id FROM students WHERE id = ?').get(id);
  if (!existing) {
    res.status(404).json({ error: 'Student not found' });
    return;
  }
  const feeDue = Math.max(0, Number(req.body?.fee_due) || 0);
  const feeDueNote = safeStr(req.body?.fee_due_note, 200);
  db.prepare('UPDATE students SET fee_due = ?, fee_due_note = ? WHERE id = ?').run(feeDue, feeDueNote, id);
  safeSyncMasterExcel();
  const updated = db.prepare(`SELECT ${STUDENT_PUBLIC_COLUMNS} FROM students WHERE id = ?`).get(id);
  res.json(updated);
});

app.delete('/api/students/:id', requireAuth, requireRole('admin'), (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid student ID' });
    return;
  }
  db.prepare('DELETE FROM students WHERE id = ?').run(id);
  safeSyncMasterExcel();
  res.json({ success: true });
});

app.post('/api/students/import', requireAuth, requireRole('admin'), (req, res) => {
  const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
  if (rows.length === 0) {
    res.status(400).json({ error: 'No student rows supplied' });
    return;
  }

  const now = new Date().toISOString();
  const insertStmt = db.prepare(`
    INSERT INTO students (
      student_code, roll_no, name, dob, class_name, father_name, mother_name,
      father_occupation, phone, email, aadhaar_no, blood_group, address, photo_url,
      password_hash, fee_due, fee_due_note, admission_date, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', '', ?, '', ?, ?)
    ON CONFLICT(student_code) DO UPDATE SET
      roll_no = excluded.roll_no,
      name = excluded.name,
      dob = excluded.dob,
      class_name = excluded.class_name,
      father_name = excluded.father_name,
      mother_name = excluded.mother_name,
      father_occupation = excluded.father_occupation,
      phone = excluded.phone,
      email = CASE WHEN excluded.email != '' THEN excluded.email ELSE students.email END,
      aadhaar_no = excluded.aadhaar_no,
      blood_group = excluded.blood_group,
      address = excluded.address
  `);

  let imported = 0;
  const tx = db.transaction(() => {
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i] as Record<string, unknown>;
      const pick = (...keys: string[]) => {
        for (const k of keys) {
          const val = r[k];
          if (val !== undefined && val !== null && String(val).trim() !== '') {
            return String(val).trim();
          }
        }
        return '';
      };

      const name = safeStr(pick('name', 'Student Name', 'Name', 'নাম', 'শিক্ষার্থীর নাম', 'স্টুডেন্টের নাম'), 140);
      if (!name) continue;
      const rollNo = safeStr(pick('roll_no', 'Roll No', 'Roll', 'Roll Number', 'রোল', 'রোল নাম্বার') || String(i + 1), 30);
      const dob = safeStr(pick('dob', 'DOB', 'Date of Birth', 'জন্মতারিখ') || '2018-01-01', 30);
      const className = safeStr(pick('class_name', 'Class', 'শ্রেণি', 'ক্লাস') || 'Class 1', 40);
      const fatherName = safeStr(pick('father_name', 'Father Name', "Father's Name", 'বাবার নাম', 'পিতার নাম') || 'Guardian', 140);
      const motherName = safeStr(pick('mother_name', 'Mother Name', "Mother's Name", 'মায়ের নাম', 'মাতার নাম'), 140);
      const occupation = safeStr(pick('father_occupation', 'Occupation', "Father's Occupation", 'পেশা', 'বাবার পেশা'), 120);
      const phone = safeStr(pick('phone', 'Phone', 'Phone Number', 'Contact', 'ফোন', 'ফোন নাম্বার') || 'N/A', 40);
      const emailRaw = safeStr(pick('email', 'Email', 'ইমেইল'), 120).toLowerCase();
      const email = emailRaw && isValidEmail(emailRaw) ? emailRaw : '';
      const aadhaar = safeStr(pick('aadhaar_no', 'Aadhaar', 'Aadhaar No', 'Aadhaar Number', 'আধার', 'আধার নাম্বার'), 30);
      const bloodGroup = safeStr(pick('blood_group', 'Blood Group', 'Blood', 'ব্লাড গ্রুপ'), 15);
      const address = safeStr(pick('address', 'Address', 'ঠিকানা', 'অ্যাড্রেস') || 'N/A', 300);
      const feeDue = Math.max(0, Number(pick('fee_due', 'Fee Due', 'Due', 'বকেয়া')) || 0);
      const code = safeStr(pick('student_code', 'Student ID', 'ID', 'আইডি'), 40) || `${generateStudentCode()}-${i + 1}`;
      const admDate = safeStr(pick('admission_date', 'Admission Date', 'ভর্তির তারিখ') || now.slice(0, 10), 30);

      insertStmt.run(
        code,
        rollNo,
        name,
        dob,
        className,
        fatherName,
        motherName,
        occupation,
        phone,
        email,
        aadhaar,
        bloodGroup,
        address,
        feeDue,
        admDate,
        now
      );
      imported++;
    }
  });
  tx();

  safeSyncMasterExcel();
  res.json({ imported });
});

app.post('/api/students/promote', requireAuth, requireRole('admin'), (req, res) => {
  const fromClass = safeStr(req.body?.from_class, 40);
  const toClass = safeStr(req.body?.to_class, 40);
  const studentIds = Array.isArray(req.body?.student_ids)
    ? req.body.student_ids.map((id: unknown) => Number(id)).filter((id: number) => Number.isInteger(id) && id > 0)
    : [];

  if (!toClass || studentIds.length === 0) {
    res.status(400).json({ error: 'Target class and at least one student are required.' });
    return;
  }

  const updateStmt = fromClass
    ? db.prepare('UPDATE students SET class_name = ? WHERE id = ? AND class_name = ?')
    : db.prepare('UPDATE students SET class_name = ? WHERE id = ?');

  let promoted = 0;
  const tx = db.transaction(() => {
    for (const id of studentIds) {
      const info = fromClass ? updateStmt.run(toClass, id, fromClass) : updateStmt.run(toClass, id);
      promoted += info.changes;
    }
  });
  tx();

  safeSyncMasterExcel();
  res.json({ promoted, to_class: toClass });
});

// ============================================================
// ONLINE ADMISSIONS & SINGLE MASTER EXCEL REGISTER
// ============================================================

const ONLINE_ADMISSION_PUBLIC_COLUMNS = `
  id, application_no, admission_serial, assigned_roll_no, name, dob, class_name,
  father_name, mother_name, father_occupation, phone, email, aadhaar_no, blood_group,
  address, previous_school, photo_url, status, student_code,
  payment_amount, payment_mode, transaction_ref, payment_status, payer_note, payment_proof_url,
  admin_note, reviewed_by, reviewed_at, created_at,
  CASE WHEN password_hash != '' THEN 1 ELSE 0 END as has_password
`;

app.get('/api/admissions/master-excel/status', requireAuth, requireRole('admin', 'teacher'), (_req, res) => {
  res.json(getMasterExcelStatus());
});

app.get('/api/admissions/master-excel', requireAuth, requireRole('admin', 'teacher'), (_req, res) => {
  try {
    const { buffer } = getMasterExcelBufferAndSync();
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', `attachment; filename="${MASTER_EXCEL_FILENAME}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.send(buffer);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to generate master Excel register.',
    });
  }
});

app.get('/api/admissions/online', requireAuth, requireRole('admin', 'teacher'), (_req, res) => {
  const rows = db
    .prepare(`SELECT ${ONLINE_ADMISSION_PUBLIC_COLUMNS} FROM online_admissions ORDER BY id DESC`)
    .all();
  res.json(rows);
});

function suggestNextRollNoForClass(className: string): string {
  const rows = db
    .prepare('SELECT roll_no FROM students WHERE class_name = ?')
    .all(className) as Array<{ roll_no: string }>;
  let maxRoll = 0;
  for (const r of rows) {
    const n = Number(r.roll_no);
    if (Number.isFinite(n) && n > maxRoll) maxRoll = n;
  }
  return String(maxRoll + 1).padStart(2, '0');
}

app.post(
  '/api/admissions/online/:id/approve',
  requireAuth,
  requireRole('admin', 'teacher'),
  (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid application ID' });
      return;
    }

    const appRow = db.prepare('SELECT * FROM online_admissions WHERE id = ?').get(id) as
      | {
          id: number;
          application_no: string;
          admission_serial: number;
          assigned_roll_no: string;
          name: string;
          dob: string;
          class_name: string;
          father_name: string;
          mother_name: string;
          father_occupation: string;
          phone: string;
          email: string;
          aadhaar_no: string;
          blood_group: string;
          address: string;
          photo_url: string;
          password_hash: string;
          status: string;
          student_code: string;
          payment_amount: number;
          payment_mode: string;
          transaction_ref: string;
          payment_status: string;
        }
      | undefined;

    if (!appRow) {
      res.status(404).json({ error: 'Online admission application not found.' });
      return;
    }

    if (appRow.status === 'approved') {
      res.status(409).json({
        error: `This application is already approved (Student ID: ${appRow.student_code}).`,
      });
      return;
    }

    const rollNo =
      safeStr(req.body?.roll_no, 30) ||
      appRow.assigned_roll_no ||
      suggestNextRollNoForClass(appRow.class_name);
    const adminNote = safeStr(req.body?.admin_note, 200);
    const studentEmail = appRow.email ? appRow.email.toLowerCase() : '';

    if (studentEmail) {
      const dupEmail = db.prepare('SELECT id FROM students WHERE LOWER(email) = LOWER(?)').get(studentEmail);
      if (dupEmail) {
        res.status(409).json({
          error: 'A student with this email already exists. Please verify before approving.',
        });
        return;
      }
    }

    // Reuse reserved sequential student code assigned during online submission (fallback if already taken)
    let studentCode = appRow.student_code || '';
    if (studentCode) {
      const codeTaken = db.prepare('SELECT id FROM students WHERE student_code = ?').get(studentCode);
      if (codeTaken) {
        studentCode = computeNextAdmissionSerial().studentCode;
      }
    } else {
      studentCode = computeNextAdmissionSerial().studentCode;
    }

    const now = new Date().toISOString();
    const admissionDate = now.slice(0, 10);
    const nextPaymentStatus = Number(appRow.payment_amount) > 0 ? 'verified' : 'free';

    try {
      let createdStudentId = 0;
      const tx = db.transaction(() => {
        const result = db
          .prepare(`
            INSERT INTO students (
              student_code, roll_no, name, dob, class_name, father_name, mother_name,
              father_occupation, phone, email, aadhaar_no, blood_group, address, photo_url,
              password_hash, fee_due, fee_due_note, admission_date, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, '', ?, ?)
          `)
          .run(
            studentCode,
            rollNo,
            appRow.name,
            appRow.dob,
            appRow.class_name,
            appRow.father_name,
            appRow.mother_name,
            appRow.father_occupation,
            appRow.phone,
            studentEmail,
            appRow.aadhaar_no,
            appRow.blood_group,
            appRow.address,
            appRow.photo_url,
            appRow.password_hash,
            admissionDate,
            now
          );
        createdStudentId = Number(result.lastInsertRowid);

        db.prepare(`
          UPDATE online_admissions
          SET status = 'approved', student_code = ?, assigned_roll_no = ?, payment_status = ?,
              admin_note = ?, reviewed_by = ?, reviewed_at = ?
          WHERE id = ?
        `).run(studentCode, rollNo, nextPaymentStatus, adminNote, req.authUser!.name, now, id);

        // Automatically record paid Admission Fee receipt in Fees ledger
        const feeAmt = Number(appRow.payment_amount) || 0;
        if (feeAmt > 0 && req.body?.create_fee_receipt !== false) {
          const classTag = appRow.class_name.replace(/[^A-Za-z0-9]/g, '').slice(0, 6).toUpperCase() || 'ADM';
          const rollTag = rollNo.replace(/[^A-Za-z0-9]/g, '').slice(0, 4) || '00';
          const seq = String(Date.now()).slice(-4);
          const receiptNo = `RCP-ADM-${classTag}-R${rollTag}-${seq}`;
          db.prepare(`
            INSERT INTO fees (
              receipt_no, student_id, fee_month, tuition_fee, admission_fee,
              exam_fee, book_fee, other_fee, total_amount, payment_mode,
              payment_date, transaction_ref, notes, created_at
            ) VALUES (?, ?, 'Admission Fee', 0, ?, 0, 0, 0, ?, ?, ?, ?, ?, ?)
          `).run(
            receiptNo,
            createdStudentId,
            feeAmt,
            feeAmt,
            appRow.payment_mode || 'UPI / QR',
            admissionDate,
            appRow.transaction_ref || '',
            `Online Admission (${appRow.application_no})`,
            now
          );
        }
      });
      tx.immediate();

      safeSyncMasterExcel();

      const student = db
        .prepare(`SELECT ${STUDENT_PUBLIC_COLUMNS} FROM students WHERE id = ?`)
        .get(createdStudentId);
      const application = db
        .prepare(`SELECT ${ONLINE_ADMISSION_PUBLIC_COLUMNS} FROM online_admissions WHERE id = ?`)
        .get(id);

      res.json({ student, application });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to approve online admission.',
      });
    }
  }
);

app.post(
  '/api/admissions/online/:id/reject',
  requireAuth,
  requireRole('admin'),
  (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid application ID' });
      return;
    }
    const existing = db.prepare('SELECT id, status FROM online_admissions WHERE id = ?').get(id) as
      | { id: number; status: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Application not found.' });
      return;
    }
    if (existing.status === 'approved') {
      res.status(400).json({ error: 'Cannot reject an already approved application.' });
      return;
    }
    const adminNote = safeStr(req.body?.admin_note, 200);
    const now = new Date().toISOString();
    db.prepare(`
      UPDATE online_admissions
      SET status = 'rejected', admin_note = ?, reviewed_by = ?, reviewed_at = ?
      WHERE id = ?
    `).run(adminNote, req.authUser!.name, now, id);

    safeSyncMasterExcel();
    const updated = db
      .prepare(`SELECT ${ONLINE_ADMISSION_PUBLIC_COLUMNS} FROM online_admissions WHERE id = ?`)
      .get(id);
    res.json(updated);
  }
);

app.delete('/api/admissions/online/:id', requireAuth, requireRole('admin'), (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid application ID' });
    return;
  }
  db.prepare('DELETE FROM online_admissions WHERE id = ?').run(id);
  safeSyncMasterExcel();
  res.json({ success: true });
});

// ============================================================
// TEACHERS & APPOINTMENT LETTERS
// ============================================================

const TEACHER_PUBLIC_COLUMNS = `
  id, teacher_code, name, phone, email, address, qualification, studied_subject,
  highest_education, experience, designation, joining_date, salary, photo_url,
  created_at,
  CASE WHEN password_hash != '' THEN 1 ELSE 0 END as has_password
`;

app.get('/api/teachers', requireAuth, requireRole('admin', 'teacher'), (_req, res) => {
  const rows = db.prepare(`SELECT ${TEACHER_PUBLIC_COLUMNS} FROM teachers ORDER BY id DESC`).all();
  res.json(rows);
});

function generateTeacherCode(): string {
  const year = new Date().getFullYear();
  const row = db.prepare('SELECT MAX(id) as maxId FROM teachers').get() as { maxId: number | null };
  const nextNum = (row?.maxId || 0) + 1;
  return `TCH-${year}-${String(nextNum).padStart(3, '0')}`;
}

app.post('/api/teachers', requireAuth, requireRole('admin'), (req, res) => {
  const name = safeStr(req.body?.name, 140);
  const phone = safeStr(req.body?.phone, 40);
  const email = safeStr(req.body?.email, 120).toLowerCase();
  const address = safeStr(req.body?.address, 250);
  const qualification = safeStr(req.body?.qualification, 140);
  const studiedSubject = safeStr(req.body?.studied_subject, 140);
  const highestEducation = safeStr(req.body?.highest_education, 140);
  const experience = safeStr(req.body?.experience, 160);
  const designation = safeStr(req.body?.designation, 100) || 'Assistant Teacher';
  const joiningDate = safeStr(req.body?.joining_date, 30) || new Date().toISOString().slice(0, 10);
  const salary = safeStr(req.body?.salary, 40);
  const photoUrl = safeImageDataOrUrl(req.body?.photo_url);
  const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
  const customCode = safeStr(req.body?.teacher_code, 40);

  if (!name || !phone || !qualification || !studiedSubject || !highestEducation || !experience) {
    res.status(400).json({ error: 'Name, Phone, Qualification, Subject, Highest Education, and Experience are required.' });
    return;
  }

  if (email && !isValidEmail(email)) {
    res.status(400).json({ error: 'Please enter a valid teacher email address.' });
    return;
  }

  if (email) {
    const dupEmail = db.prepare('SELECT id FROM teachers WHERE LOWER(email) = LOWER(?)').get(email);
    if (dupEmail) {
      res.status(409).json({ error: 'This teacher email ID is already in use.' });
      return;
    }
  }

  const teacherCode = customCode || generateTeacherCode();
  const passwordHash = password ? hashPassword(password) : '';
  const now = new Date().toISOString();

  try {
    const result = db.prepare(`
      INSERT INTO teachers (
        teacher_code, name, phone, email, address, qualification, studied_subject,
        highest_education, experience, designation, joining_date, salary, photo_url,
        password_hash, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      teacherCode,
      name,
      phone,
      email,
      address,
      qualification,
      studiedSubject,
      highestEducation,
      experience,
      designation,
      joiningDate,
      salary,
      photoUrl,
      passwordHash,
      now
    );

    const created = db.prepare(`SELECT ${TEACHER_PUBLIC_COLUMNS} FROM teachers WHERE id = ?`).get(result.lastInsertRowid);
    res.status(201).json(created);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create teacher' });
  }
});

app.put('/api/teachers/:id', requireAuth, requireRole('admin'), (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid teacher ID' });
    return;
  }

  const existing = db.prepare('SELECT * FROM teachers WHERE id = ?').get(id) as
    | { photo_url: string; password_hash: string }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Teacher not found' });
    return;
  }

  const name = safeStr(req.body?.name, 140);
  const phone = safeStr(req.body?.phone, 40);
  const email = safeStr(req.body?.email, 120).toLowerCase();
  const address = safeStr(req.body?.address, 250);
  const qualification = safeStr(req.body?.qualification, 140);
  const studiedSubject = safeStr(req.body?.studied_subject, 140);
  const highestEducation = safeStr(req.body?.highest_education, 140);
  const experience = safeStr(req.body?.experience, 160);
  const designation = safeStr(req.body?.designation, 100) || 'Assistant Teacher';
  const joiningDate = safeStr(req.body?.joining_date, 30) || new Date().toISOString().slice(0, 10);
  const salary = safeStr(req.body?.salary, 40);
  const photoUrl = req.body?.photo_url !== undefined ? safeImageDataOrUrl(req.body.photo_url) : existing.photo_url;
  const newPassword = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
  const passwordHash = newPassword ? hashPassword(newPassword) : existing.password_hash;

  if (!name || !phone || !qualification || !studiedSubject || !highestEducation || !experience) {
    res.status(400).json({ error: 'Required teacher fields missing' });
    return;
  }

  if (email && !isValidEmail(email)) {
    res.status(400).json({ error: 'Please enter a valid teacher email address.' });
    return;
  }

  if (email) {
    const dupEmail = db.prepare('SELECT id FROM teachers WHERE LOWER(email) = LOWER(?) AND id != ?').get(email, id);
    if (dupEmail) {
      res.status(409).json({ error: 'This teacher email ID is already assigned to another teacher.' });
      return;
    }
  }

  db.prepare(`
    UPDATE teachers
    SET name = ?, phone = ?, email = ?, address = ?, qualification = ?, studied_subject = ?,
        highest_education = ?, experience = ?, designation = ?, joining_date = ?, salary = ?,
        photo_url = ?, password_hash = ?
    WHERE id = ?
  `).run(
    name,
    phone,
    email,
    address,
    qualification,
    studiedSubject,
    highestEducation,
    experience,
    designation,
    joiningDate,
    salary,
    photoUrl,
    passwordHash,
    id
  );

  const updated = db.prepare(`SELECT ${TEACHER_PUBLIC_COLUMNS} FROM teachers WHERE id = ?`).get(id);
  res.json(updated);
});

app.delete('/api/teachers/:id', requireAuth, requireRole('admin'), (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid teacher ID' });
    return;
  }
  db.prepare('DELETE FROM teachers WHERE id = ?').run(id);
  res.json({ success: true });
});

app.post('/api/teachers/credentials', requireAuth, requireRole('admin'), (req, res) => {
  const name = safeStr(req.body?.name, 140);
  const customCode = safeStr(req.body?.teacher_code, 40);
  const email = safeStr(req.body?.email, 120).toLowerCase();
  const phone = safeStr(req.body?.phone, 40) || 'N/A';
  const designation = safeStr(req.body?.designation, 100) || 'Assistant Teacher';
  const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';

  if (!name) {
    res.status(400).json({ error: 'Teacher name is required.' });
    return;
  }

  if (password.length < 6) {
    res.status(400).json({ error: 'Password must be at least 6 characters.' });
    return;
  }

  if (email && !isValidEmail(email)) {
    res.status(400).json({ error: 'Please enter a valid teacher email address.' });
    return;
  }

  const teacherCode = customCode || generateTeacherCode();

  const dupCode = db.prepare('SELECT id FROM teachers WHERE LOWER(teacher_code) = LOWER(?)').get(teacherCode);
  if (dupCode) {
    res.status(409).json({ error: `Teacher ID "${teacherCode}" is already in use.` });
    return;
  }

  if (email) {
    const dupEmail = db.prepare('SELECT id FROM teachers WHERE LOWER(email) = LOWER(?)').get(email);
    if (dupEmail) {
      res.status(409).json({ error: 'This teacher email ID is already in use.' });
      return;
    }
  }

  const passwordHash = hashPassword(password);
  const now = new Date().toISOString();
  const joiningDate = now.slice(0, 10);

  try {
    const result = db.prepare(`
      INSERT INTO teachers (
        teacher_code, name, phone, email, address, qualification, studied_subject,
        highest_education, experience, designation, joining_date, salary, photo_url,
        password_hash, created_at
      ) VALUES (?, ?, ?, ?, '', '-', '-', '-', '-', ?, ?, '', '', ?, ?)
    `).run(teacherCode, name, phone, email, designation, joiningDate, passwordHash, now);

    const created = db.prepare(`SELECT ${TEACHER_PUBLIC_COLUMNS} FROM teachers WHERE id = ?`).get(result.lastInsertRowid);
    res.status(201).json(created);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create teacher account' });
  }
});

app.put('/api/teachers/:id/credentials', requireAuth, requireRole('admin'), (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid teacher ID' });
    return;
  }

  const existing = db
    .prepare('SELECT id, teacher_code, email, password_hash FROM teachers WHERE id = ?')
    .get(id) as { id: number; teacher_code: string; email: string; password_hash: string } | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Teacher not found' });
    return;
  }

  const nextCode =
    req.body?.teacher_code !== undefined ? safeStr(req.body.teacher_code, 40) : existing.teacher_code;
  const nextEmail =
    req.body?.email !== undefined ? safeStr(req.body.email, 120).toLowerCase() : existing.email;
  const newPassword = typeof req.body?.password === 'string' ? req.body.password.trim() : '';

  if (!nextCode) {
    res.status(400).json({ error: 'Teacher login ID cannot be empty.' });
    return;
  }

  if (nextEmail && !isValidEmail(nextEmail)) {
    res.status(400).json({ error: 'Please enter a valid teacher email address.' });
    return;
  }

  if (newPassword && newPassword.length < 6) {
    res.status(400).json({ error: 'Password must be at least 6 characters.' });
    return;
  }

  const dupCode = db
    .prepare('SELECT id FROM teachers WHERE LOWER(teacher_code) = LOWER(?) AND id != ?')
    .get(nextCode, id);
  if (dupCode) {
    res.status(409).json({ error: `Teacher ID "${nextCode}" is already assigned to another teacher.` });
    return;
  }

  if (nextEmail) {
    const dupEmail = db
      .prepare('SELECT id FROM teachers WHERE LOWER(email) = LOWER(?) AND id != ?')
      .get(nextEmail, id);
    if (dupEmail) {
      res.status(409).json({ error: 'This teacher email ID is already assigned to another teacher.' });
      return;
    }
  }

  const passwordHash = newPassword ? hashPassword(newPassword) : existing.password_hash;

  db.prepare('UPDATE teachers SET teacher_code = ?, email = ?, password_hash = ? WHERE id = ?').run(
    nextCode,
    nextEmail,
    passwordHash,
    id
  );

  const updated = db.prepare(`SELECT ${TEACHER_PUBLIC_COLUMNS} FROM teachers WHERE id = ?`).get(id);
  res.json(updated);
});

app.post('/api/teachers/import', requireAuth, requireRole('admin'), (req, res) => {
  const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
  if (rows.length === 0) {
    res.status(400).json({ error: 'No teacher rows supplied' });
    return;
  }

  const now = new Date().toISOString();
  const insertStmt = db.prepare(`
    INSERT INTO teachers (
      teacher_code, name, phone, email, address, qualification, studied_subject,
      highest_education, experience, designation, joining_date, salary, photo_url,
      password_hash, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', '', ?)
    ON CONFLICT(teacher_code) DO UPDATE SET
      name = excluded.name,
      phone = excluded.phone,
      email = excluded.email,
      address = excluded.address,
      qualification = excluded.qualification,
      studied_subject = excluded.studied_subject,
      highest_education = excluded.highest_education,
      experience = excluded.experience,
      designation = excluded.designation,
      salary = excluded.salary
  `);

  let imported = 0;
  const tx = db.transaction(() => {
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i] as Record<string, unknown>;
      const pick = (...keys: string[]) => {
        for (const k of keys) {
          const val = r[k];
          if (val !== undefined && val !== null && String(val).trim() !== '') {
            return String(val).trim();
          }
        }
        return '';
      };
      const name = safeStr(pick('name', 'Teacher Name', 'Name', 'নাম', 'টিচারের নাম', 'শিক্ষকের নাম'), 140);
      if (!name) continue;
      const code = safeStr(pick('teacher_code', 'Teacher ID', 'ID', 'আইডি'), 40) || `${generateTeacherCode()}-${i + 1}`;
      const phone = safeStr(pick('phone', 'Phone', 'Phone Number', 'ফোন', 'ফোন নাম্বার') || 'N/A', 40);
      const email = safeStr(pick('email', 'Email', 'ইমেইল'), 120);
      const address = safeStr(pick('address', 'Address', 'ঠিকানা'), 250);
      const qualification = safeStr(pick('qualification', 'Qualification', 'যোগ্যতা') || 'Graduate', 140);
      const studiedSubject = safeStr(pick('studied_subject', 'Studied Subject', 'Subject', 'পঠিত বিষয়') || 'General', 140);
      const highestEducation = safeStr(pick('highest_education', 'Highest Education', 'সর্বোচ্চ শিক্ষা') || 'Graduate', 140);
      const experience = safeStr(pick('experience', 'Experience', 'অভিজ্ঞতা') || '1 Year', 160);
      const designation = safeStr(pick('designation', 'Designation', 'পদবী') || 'Assistant Teacher', 100);
      const joiningDate = safeStr(pick('joining_date', 'Joining Date', 'যোগদানের তারিখ') || now.slice(0, 10), 30);
      const salary = safeStr(pick('salary', 'Salary', 'বেতন'), 40);

      insertStmt.run(
        code,
        name,
        phone,
        email,
        address,
        qualification,
        studiedSubject,
        highestEducation,
        experience,
        designation,
        joiningDate,
        salary,
        now
      );
      imported++;
    }
  });
  tx();

  res.json({ imported });
});

// ============================================================
// SUBJECT MANAGER
// ============================================================

app.get('/api/subjects', requireAuth, (_req, res) => {
  const rows = db.prepare('SELECT * FROM subjects ORDER BY sort_order ASC, id ASC').all();
  res.json(rows);
});

app.put('/api/subjects/batch', requireAuth, requireRole('admin'), (req, res) => {
  const items = Array.isArray(req.body?.subjects) ? req.body.subjects : [];
  if (items.length === 0) {
    res.status(400).json({ error: 'Subjects list cannot be empty' });
    return;
  }

  const upsert = db.prepare(`
    INSERT INTO subjects (id, code, name, name_bn, class_scope, full_marks_t1, full_marks_t2, full_marks_annual, sort_order)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      code = excluded.code,
      name = excluded.name,
      name_bn = excluded.name_bn,
      class_scope = excluded.class_scope,
      full_marks_t1 = excluded.full_marks_t1,
      full_marks_t2 = excluded.full_marks_t2,
      full_marks_annual = excluded.full_marks_annual,
      sort_order = excluded.sort_order
  `);

  const insertNew = db.prepare(`
    INSERT INTO subjects (code, name, name_bn, class_scope, full_marks_t1, full_marks_t2, full_marks_annual, sort_order)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const tx = db.transaction(() => {
    const incomingIds = items
      .map((item: { id?: number }) => Number(item.id))
      .filter((id: number) => Number.isInteger(id) && id > 0);

    if (incomingIds.length > 0) {
      const placeholders = incomingIds.map(() => '?').join(',');
      db.prepare(`DELETE FROM subjects WHERE id NOT IN (${placeholders})`).run(...incomingIds);
      db.prepare(`UPDATE subjects SET code = '__tmp_' || id || '__' WHERE id IN (${placeholders})`).run(
        ...incomingIds
      );
    } else {
      db.prepare('DELETE FROM subjects').run();
    }

    const usedCodes = new Set<string>();
    for (let idx = 0; idx < items.length; idx++) {
      const item = items[idx] as Record<string, unknown>;
      const name = safeStr(item.name, 100);
      if (!name) continue;
      let code = safeStr(item.code, 30) || `SUB-${String(idx + 1).padStart(2, '0')}`;
      if (usedCodes.has(code.toLowerCase())) {
        let suffix = 2;
        while (usedCodes.has(`${code}-${suffix}`.toLowerCase())) {
          suffix += 1;
        }
        code = `${code.slice(0, 26)}-${suffix}`;
      }
      usedCodes.add(code.toLowerCase());

      const nameBn = safeStr(item.name_bn, 100) || name;
      const classScope = safeStr(item.class_scope, 250) || 'All Classes';
      const t1 = Math.max(1, Math.min(200, Number(item.full_marks_t1) || 50));
      const t2 = Math.max(1, Math.min(200, Number(item.full_marks_t2) || 50));
      const annual = Math.max(1, Math.min(200, Number(item.full_marks_annual) || 100));
      const id = Number(item.id);

      if (Number.isInteger(id) && id > 0) {
        upsert.run(id, code, name, nameBn, classScope, t1, t2, annual, idx + 1);
      } else {
        insertNew.run(code, name, nameBn, classScope, t1, t2, annual, idx + 1);
      }
    }
  });

  try {
    tx();
    const updated = db.prepare('SELECT * FROM subjects ORDER BY sort_order ASC, id ASC').all();
    res.json(updated);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to save subjects' });
  }
});

// ============================================================
// FEE PAYMENT & RECEIPTS
// ============================================================

app.get('/api/fees', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const query = `
    SELECT f.*, s.name as student_name, s.roll_no, s.class_name, s.student_code, s.father_name, s.phone
    FROM fees f
    JOIN students s ON s.id = f.student_id
  `;
  if (user.role === 'student') {
    const rows = db.prepare(`${query} WHERE f.student_id = ? ORDER BY f.id DESC`).all(user.id);
    res.json(rows);
    return;
  }
  const rows = db.prepare(`${query} ORDER BY f.id DESC`).all();
  res.json(rows);
});

app.post('/api/fees', requireAuth, requireRole('admin'), (req, res) => {
  const studentId = Number(req.body?.student_id);
  const feeMonth = safeStr(req.body?.fee_month, 60);
  const tuitionFee = Math.max(0, Number(req.body?.tuition_fee) || 0);
  const admissionFee = Math.max(0, Number(req.body?.admission_fee) || 0);
  const examFee = Math.max(0, Number(req.body?.exam_fee) || 0);
  const bookFee = Math.max(0, Number(req.body?.book_fee) || 0);
  const otherFee = Math.max(0, Number(req.body?.other_fee) || 0);
  const paymentMode = safeStr(req.body?.payment_mode, 40) || 'Cash';
  const paymentDate = safeStr(req.body?.payment_date, 30) || new Date().toISOString().slice(0, 10);
  const transactionRef = safeStr(req.body?.transaction_ref, 80);
  const notes = safeStr(req.body?.notes, 200);

  if (!Number.isInteger(studentId) || studentId <= 0 || !feeMonth) {
    res.status(400).json({ error: 'Student and Fee Month are required.' });
    return;
  }

  const student = db.prepare('SELECT id, roll_no, class_name, fee_due FROM students WHERE id = ?').get(studentId) as
    | { id: number; roll_no: string; class_name: string; fee_due: number }
    | undefined;
  if (!student) {
    res.status(404).json({ error: 'Student not found' });
    return;
  }

  const totalAmount = tuitionFee + admissionFee + examFee + bookFee + otherFee;
  if (totalAmount <= 0) {
    res.status(400).json({ error: 'Total fee amount must be greater than zero.' });
    return;
  }

  const deductDue = Boolean(req.body?.deduct_due);
  const countRow = db.prepare('SELECT COUNT(*) as cnt FROM fees').get() as { cnt: number };
  const seq = String(countRow.cnt + 1).padStart(4, '0');
  const classTag = student.class_name.replace(/\s+/g, '').toUpperCase().slice(0, 4);
  const rollTag = student.roll_no.replace(/\s+/g, '').padStart(2, '0');
  const receiptNo = safeStr(req.body?.receipt_no, 60) || `RCP-${classTag}-R${rollTag}-${seq}`;
  const now = new Date().toISOString();

  try {
    let insertedId: number | bigint = 0;
    const tx = db.transaction(() => {
      const result = db.prepare(`
        INSERT INTO fees (
          receipt_no, student_id, fee_month, tuition_fee, admission_fee,
          exam_fee, book_fee, other_fee, total_amount, payment_mode,
          payment_date, transaction_ref, notes, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        receiptNo,
        studentId,
        feeMonth,
        tuitionFee,
        admissionFee,
        examFee,
        bookFee,
        otherFee,
        totalAmount,
        paymentMode,
        paymentDate,
        transactionRef,
        notes,
        now
      );
      insertedId = result.lastInsertRowid;

      if (deductDue && (student.fee_due || 0) > 0) {
        const nextDue = Math.max(0, (student.fee_due || 0) - totalAmount);
        db.prepare('UPDATE students SET fee_due = ? WHERE id = ?').run(nextDue, studentId);
      }
    });
    tx();

    const created = db
      .prepare(`
        SELECT f.*, s.name as student_name, s.roll_no, s.class_name, s.student_code, s.father_name, s.phone, s.fee_due
        FROM fees f JOIN students s ON s.id = f.student_id
        WHERE f.id = ?
      `)
      .get(insertedId);
    res.status(201).json(created);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to save fee receipt' });
  }
});

app.delete('/api/fees/:id', requireAuth, requireRole('admin'), (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid receipt ID' });
    return;
  }
  db.prepare('DELETE FROM fees WHERE id = ?').run(id);
  res.json({ success: true });
});

// ============================================================
// QR / UPI PAYMENT REQUESTS & VERIFICATION
// ============================================================

app.get('/api/payment-requests', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  if (user.role === 'student') {
    const rows = db
      .prepare(`
        SELECT pr.*, s.name as student_name, s.roll_no, s.class_name, s.student_code
        FROM payment_requests pr
        JOIN students s ON s.id = pr.student_id
        WHERE pr.student_id = ?
        ORDER BY pr.id DESC
      `)
      .all(user.id);
    res.json(rows);
    return;
  }
  if (user.role === 'admin') {
    const rows = db
      .prepare(`
        SELECT pr.*, s.name as student_name, s.roll_no, s.class_name, s.student_code, s.fee_due
        FROM payment_requests pr
        JOIN students s ON s.id = pr.student_id
        ORDER BY CASE WHEN pr.status = 'pending' THEN 0 ELSE 1 END, pr.id DESC
      `)
      .all();
    res.json(rows);
    return;
  }
  res.json([]);
});

app.post('/api/payment-requests', requireAuth, requireRole('student', 'admin'), (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const studentId = user.role === 'student' ? user.id : Number(req.body?.student_id);
  const feeMonth = safeStr(req.body?.fee_month, 60);
  const amount = Math.round((Number(req.body?.amount) || 0) * 100) / 100;
  const transactionRef = safeStr(req.body?.transaction_ref, 80);
  const payerNote = safeStr(req.body?.payer_note, 200);

  if (!Number.isInteger(studentId) || studentId <= 0 || !feeMonth || amount <= 0) {
    res.status(400).json({ error: 'Valid fee month and positive amount are required.' });
    return;
  }
  if (!transactionRef || transactionRef.length < 4) {
    res.status(400).json({ error: 'Please enter a valid Transaction ID / UTR reference (min 4 characters).' });
    return;
  }

  const dup = db
    .prepare("SELECT id FROM payment_requests WHERE LOWER(transaction_ref) = LOWER(?) AND status != 'rejected'")
    .get(transactionRef);
  if (dup) {
    res.status(409).json({ error: 'This Transaction ID / UTR has already been submitted.' });
    return;
  }

  const settingsRow = db.prepare('SELECT upi_id FROM school_settings WHERE id = 1').get() as
    | { upi_id: string }
    | undefined;
  const now = new Date().toISOString();

  const info = db
    .prepare(`
      INSERT INTO payment_requests (
        student_id, fee_month, amount, upi_id, transaction_ref, payer_note, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)
    `)
    .run(studentId, feeMonth, amount, settingsRow?.upi_id || '', transactionRef, payerNote, now);

  const created = db
    .prepare(`
      SELECT pr.*, s.name as student_name, s.roll_no, s.class_name, s.student_code
      FROM payment_requests pr
      JOIN students s ON s.id = pr.student_id
      WHERE pr.id = ?
    `)
    .get(info.lastInsertRowid);
  res.status(201).json(created);
});

app.post('/api/payment-requests/:id/approve', requireAuth, requireRole('admin'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid payment request ID' });
    return;
  }

  const pr = db.prepare('SELECT * FROM payment_requests WHERE id = ?').get(id) as
    | {
        id: number;
        student_id: number;
        fee_month: string;
        amount: number;
        transaction_ref: string;
        payer_note: string;
        status: string;
      }
    | undefined;

  if (!pr) {
    res.status(404).json({ error: 'Payment request not found' });
    return;
  }
  if (pr.status !== 'pending') {
    res.status(400).json({ error: 'This payment request has already been processed.' });
    return;
  }

  const student = db.prepare('SELECT id, roll_no, class_name, fee_due FROM students WHERE id = ?').get(pr.student_id) as
    | { id: number; roll_no: string; class_name: string; fee_due: number }
    | undefined;
  if (!student) {
    res.status(404).json({ error: 'Student not found' });
    return;
  }

  const now = new Date().toISOString();
  const paymentDate = now.slice(0, 10);
  const countRow = db.prepare('SELECT COUNT(*) as cnt FROM fees').get() as { cnt: number };
  const seq = String(countRow.cnt + 1).padStart(4, '0');
  const classTag = student.class_name.replace(/\s+/g, '').toUpperCase().slice(0, 4);
  const rollTag = student.roll_no.replace(/\s+/g, '').padStart(2, '0');
  const receiptNo = `RCP-${classTag}-R${rollTag}-${seq}`;

  let feeId: number | bigint = 0;
  const tx = db.transaction(() => {
    const feeRes = db.prepare(`
      INSERT INTO fees (
        receipt_no, student_id, fee_month, tuition_fee, admission_fee,
        exam_fee, book_fee, other_fee, total_amount, payment_mode,
        payment_date, transaction_ref, notes, created_at
      ) VALUES (?, ?, ?, ?, 0, 0, 0, 0, ?, 'UPI / QR', ?, ?, ?, ?)
    `).run(
      receiptNo,
      pr.student_id,
      pr.fee_month,
      pr.amount,
      pr.amount,
      paymentDate,
      pr.transaction_ref,
      pr.payer_note || `QR Payment Verified (UTR: ${pr.transaction_ref})`,
      now
    );
    feeId = feeRes.lastInsertRowid;

    if ((student.fee_due || 0) > 0) {
      const nextDue = Math.max(0, (student.fee_due || 0) - pr.amount);
      db.prepare('UPDATE students SET fee_due = ? WHERE id = ?').run(nextDue, pr.student_id);
    }

    db.prepare(`
      UPDATE payment_requests
      SET status = 'approved', receipt_no = ?, reviewed_by = ?, reviewed_at = ?
      WHERE id = ?
    `).run(receiptNo, req.authUser!.name, now, id);
  });

  tx();

  const updatedRequest = db
    .prepare(`
      SELECT pr.*, s.name as student_name, s.roll_no, s.class_name, s.student_code, s.fee_due
      FROM payment_requests pr JOIN students s ON s.id = pr.student_id WHERE pr.id = ?
    `)
    .get(id);
  const createdReceipt = db
    .prepare(`
      SELECT f.*, s.name as student_name, s.roll_no, s.class_name, s.student_code, s.father_name, s.phone, s.fee_due
      FROM fees f JOIN students s ON s.id = f.student_id WHERE f.id = ?
    `)
    .get(feeId);

  res.json({ request: updatedRequest, receipt: createdReceipt });
});

app.post('/api/payment-requests/:id/reject', requireAuth, requireRole('admin'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid payment request ID' });
    return;
  }
  const pr = db.prepare('SELECT id, status, payer_note FROM payment_requests WHERE id = ?').get(id) as
    | { id: number; status: string; payer_note: string }
    | undefined;
  if (!pr) {
    res.status(404).json({ error: 'Payment request not found' });
    return;
  }
  if (pr.status !== 'pending') {
    res.status(400).json({ error: 'This payment request has already been processed.' });
    return;
  }
  const reason = safeStr(req.body?.reason, 160);
  const now = new Date().toISOString();
  db.prepare(`
    UPDATE payment_requests
    SET status = 'rejected', payer_note = ?, reviewed_by = ?, reviewed_at = ?
    WHERE id = ?
  `).run(reason || pr.payer_note, req.authUser!.name, now, id);

  const updated = db
    .prepare(`
      SELECT pr.*, s.name as student_name, s.roll_no, s.class_name, s.student_code, s.fee_due
      FROM payment_requests pr JOIN students s ON s.id = pr.student_id WHERE pr.id = ?
    `)
    .get(id);
  res.json(updated);
});

// ============================================================
// MARKS ENTRY & MARKSHEET DATA
// ============================================================

app.get('/api/marks/student/:studentId', requireAuth, (req: AuthenticatedRequest, res) => {
  const studentId = Number(req.params.studentId);
  if (!Number.isInteger(studentId) || studentId <= 0) {
    res.status(400).json({ error: 'Invalid student ID' });
    return;
  }
  if (req.authUser!.role === 'student') {
    if (req.authUser!.id !== studentId) {
      res.status(403).json({ error: 'Students can only view their own marksheet' });
      return;
    }
    const stu = db.prepare('SELECT fee_due, fee_due_note FROM students WHERE id = ?').get(studentId) as
      | { fee_due: number; fee_due_note: string }
      | undefined;
    if ((stu?.fee_due ?? 0) > 0) {
      res.status(403).json({
        error: 'আপনার বেতন বকেয়া রয়েছে। বকেয়া পরিশোধ না করা পর্যন্ত রেজাল্ট দেখা যাবে না।',
        feeDuePending: true,
        fee_due: stu!.fee_due,
        fee_due_note: stu!.fee_due_note || '',
      });
      return;
    }
  }

  const rows = db
    .prepare(`
      SELECT m.*, sub.code as subject_code, sub.name as subject_name, sub.name_bn as subject_name_bn
      FROM marks m
      JOIN subjects sub ON sub.id = m.subject_id
      WHERE m.student_id = ?
      ORDER BY sub.sort_order ASC, sub.id ASC
    `)
    .all(studentId);
  res.json(rows);
});

app.post('/api/marks/batch', requireAuth, requireRole('admin', 'teacher'), (req: AuthenticatedRequest, res) => {
  const studentId = Number(req.body?.student_id);
  const examTerm = safeStr(req.body?.exam_term, 30);
  const entries = Array.isArray(req.body?.entries) ? req.body.entries : [];

  if (!Number.isInteger(studentId) || studentId <= 0) {
    res.status(400).json({ error: 'Valid student is required' });
    return;
  }
  if (!['first_term', 'second_term', 'annual'].includes(examTerm)) {
    res.status(400).json({ error: 'Exam term must be first_term, second_term, or annual' });
    return;
  }

  const defaultMax = examTerm === 'annual' ? 100 : 50;
  const now = new Date().toISOString();
  const updatedBy = req.authUser!.name;

  const upsert = db.prepare(`
    INSERT INTO marks (student_id, subject_id, exam_term, marks_obtained, max_marks, remarks, updated_by, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(student_id, subject_id, exam_term) DO UPDATE SET
      marks_obtained = excluded.marks_obtained,
      max_marks = excluded.max_marks,
      remarks = excluded.remarks,
      updated_by = excluded.updated_by,
      updated_at = excluded.updated_at
  `);

  const tx = db.transaction(() => {
    for (const entry of entries) {
      const e = entry as Record<string, unknown>;
      const subjectId = Number(e.subject_id);
      if (!Number.isInteger(subjectId) || subjectId <= 0) continue;
      const maxMarks = Math.max(1, Math.min(200, Number(e.max_marks) || defaultMax));
      const obtained = Math.max(0, Math.min(maxMarks, Number(e.marks_obtained) || 0));
      const remarks = safeStr(e.remarks, 120);
      upsert.run(studentId, subjectId, examTerm, obtained, maxMarks, remarks, updatedBy, now);
    }
  });

  tx();
  const updated = db.prepare('SELECT * FROM marks WHERE student_id = ?').all(studentId);
  res.json(updated);
});

// ============================================================
// CLASS ROUTINE
// ============================================================

app.get('/api/routines', requireAuth, (req, res) => {
  const className = safeStr(req.query.className, 40);
  if (className && className !== 'All') {
    const rows = db
      .prepare('SELECT * FROM routines WHERE class_name = ? ORDER BY day_name, period_no ASC')
      .all(className);
    res.json(rows);
    return;
  }
  const rows = db.prepare('SELECT * FROM routines ORDER BY class_name, day_name, period_no ASC').all();
  res.json(rows);
});

app.put('/api/routines/batch', requireAuth, requireRole('admin'), (req, res) => {
  const className = safeStr(req.body?.class_name, 40);
  const items = Array.isArray(req.body?.items) ? req.body.items : [];
  if (!className) {
    res.status(400).json({ error: 'Class name is required' });
    return;
  }

  const upsert = db.prepare(`
    INSERT INTO routines (class_name, day_name, period_no, time_slot, subject_name, teacher_name)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(class_name, day_name, period_no) DO UPDATE SET
      time_slot = excluded.time_slot,
      subject_name = excluded.subject_name,
      teacher_name = excluded.teacher_name
  `);

  const tx = db.transaction(() => {
    db.prepare('DELETE FROM routines WHERE class_name = ?').run(className);
    for (const item of items) {
      const r = item as Record<string, unknown>;
      const dayName = safeStr(r.day_name, 30);
      const periodNo = Number(r.period_no);
      const timeSlot = safeStr(r.time_slot, 40);
      const subjectName = safeStr(r.subject_name, 100);
      const teacherName = safeStr(r.teacher_name, 120);
      if (!dayName || !Number.isInteger(periodNo) || periodNo <= 0 || !subjectName) continue;
      upsert.run(className, dayName, periodNo, timeSlot, subjectName, teacherName);
    }
  });

  tx();
  const rows = db.prepare('SELECT * FROM routines WHERE class_name = ? ORDER BY day_name, period_no ASC').all(className);
  res.json(rows);
});

// ============================================================
// ADMIT CARD & EXAM PROGRAMME SCHEDULE
// ============================================================

app.get('/api/admit-schedule', requireAuth, (req: AuthenticatedRequest, res) => {
  if (req.authUser!.role === 'student') {
    const stu = db.prepare('SELECT fee_due, fee_due_note FROM students WHERE id = ?').get(req.authUser!.id) as
      | { fee_due: number; fee_due_note: string }
      | undefined;
    if ((stu?.fee_due ?? 0) > 0) {
      res.status(403).json({
        error: 'আপনার বেতন বকেয়া রয়েছে। বকেয়া পরিশোধ না করা পর্যন্ত অ্যাডমিট কার্ড দেখা যাবে না।',
        feeDuePending: true,
        fee_due: stu!.fee_due,
        fee_due_note: stu!.fee_due_note || '',
      });
      return;
    }
  }
  const className = safeStr(req.query.className, 40) || 'Class 2';
  const examTerm = safeStr(req.query.examTerm, 30) || 'annual';
  const row = db
    .prepare('SELECT * FROM exam_schedules WHERE class_name = ? AND exam_term = ?')
    .get(className, examTerm) as
    | {
        id: number;
        class_name: string;
        exam_term: string;
        exam_title: string;
        section_name: string;
        room_no: string;
        result_date: string;
        exam_center: string;
        reporting_time: string;
        instructions: string;
        rows_json: string;
      }
    | undefined;

  if (!row) {
    res.json(null);
    return;
  }

  let parsedRows: Array<{ date: string; day: string; time: string; subject: string }> = [];
  try {
    parsedRows = JSON.parse(row.rows_json);
  } catch {
    parsedRows = [];
  }

  res.json({
    ...row,
    rows: parsedRows,
  });
});

app.put('/api/admit-schedule', requireAuth, requireRole('admin'), (req, res) => {
  const className = safeStr(req.body?.class_name, 40);
  const examTerm = safeStr(req.body?.exam_term, 30);
  const examTitle = safeStr(req.body?.exam_title, 160);
  const sectionName = safeStr(req.body?.section_name, 20) || 'A';
  const roomNo = safeStr(req.body?.room_no, 20) || '01';
  const resultDate = safeStr(req.body?.result_date, 40);
  const examCenter = safeStr(req.body?.exam_center, 160);
  const reportingTime = safeStr(req.body?.reporting_time, 60);
  const instructions = safeStr(req.body?.instructions, 600);
  const rowsInput = Array.isArray(req.body?.rows) ? req.body.rows : [];

  if (!className || !['first_term', 'second_term', 'annual'].includes(examTerm) || !examTitle) {
    res.status(400).json({ error: 'Class, exam term, and exam title are required' });
    return;
  }

  const sanitizedRows = rowsInput.slice(0, 20).map((r: Record<string, unknown>) => ({
    date: safeStr(r?.date, 30),
    day: safeStr(r?.day, 30),
    time: safeStr(r?.time, 40),
    subject: safeStr(r?.subject, 100),
  }));

  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO exam_schedules (
      class_name, exam_term, exam_title, section_name, room_no, result_date,
      exam_center, reporting_time, instructions, rows_json, updated_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(class_name, exam_term) DO UPDATE SET
      exam_title = excluded.exam_title,
      section_name = excluded.section_name,
      room_no = excluded.room_no,
      result_date = excluded.result_date,
      exam_center = excluded.exam_center,
      reporting_time = excluded.reporting_time,
      instructions = excluded.instructions,
      rows_json = excluded.rows_json,
      updated_at = excluded.updated_at
  `).run(
    className,
    examTerm,
    examTitle,
    sectionName,
    roomNo,
    resultDate,
    examCenter,
    reportingTime,
    instructions,
    JSON.stringify(sanitizedRows),
    now
  );

  res.json({
    class_name: className,
    exam_term: examTerm,
    exam_title: examTitle,
    section_name: sectionName,
    room_no: roomNo,
    result_date: resultDate,
    exam_center: examCenter,
    reporting_time: reportingTime,
    instructions,
    rows: sanitizedRows,
  });
});

// ============================================================
// ATTENDANCE MANAGEMENT
// ============================================================

app.get('/api/attendance', requireAuth, requireRole('admin'), (req, res) => {
  const className = safeStr(req.query.className, 40);
  const attDate = safeStr(req.query.date, 20) || new Date().toISOString().slice(0, 10);

  if (className && className !== 'All') {
    const rows = db
      .prepare('SELECT * FROM attendance WHERE class_name = ? AND att_date = ?')
      .all(className, attDate);
    res.json(rows);
    return;
  }

  const rows = db.prepare('SELECT * FROM attendance WHERE att_date = ?').all(attDate);
  res.json(rows);
});

app.get('/api/attendance/monthly', requireAuth, requireRole('admin'), (req, res) => {
  const className = safeStr(req.query.className, 40);
  const month = safeStr(req.query.month, 10) || new Date().toISOString().slice(0, 7);

  const likePattern = `${month}%`;
  const query =
    className && className !== 'All'
      ? `
        SELECT
          s.id as student_id,
          s.student_code,
          s.roll_no,
          s.name,
          s.class_name,
          COALESCE(SUM(CASE WHEN a.status = 'present' THEN 1 ELSE 0 END), 0) as present_days,
          COALESCE(SUM(CASE WHEN a.status = 'absent' THEN 1 ELSE 0 END), 0) as absent_days,
          COALESCE(SUM(CASE WHEN a.status = 'late' THEN 1 ELSE 0 END), 0) as late_days,
          COUNT(a.id) as total_marked
        FROM students s
        LEFT JOIN attendance a ON a.student_id = s.id AND a.att_date LIKE ?
        WHERE s.class_name = ?
        GROUP BY s.id
        ORDER BY CAST(s.roll_no AS INTEGER), s.roll_no, s.name
      `
      : `
        SELECT
          s.id as student_id,
          s.student_code,
          s.roll_no,
          s.name,
          s.class_name,
          COALESCE(SUM(CASE WHEN a.status = 'present' THEN 1 ELSE 0 END), 0) as present_days,
          COALESCE(SUM(CASE WHEN a.status = 'absent' THEN 1 ELSE 0 END), 0) as absent_days,
          COALESCE(SUM(CASE WHEN a.status = 'late' THEN 1 ELSE 0 END), 0) as late_days,
          COUNT(a.id) as total_marked
        FROM students s
        LEFT JOIN attendance a ON a.student_id = s.id AND a.att_date LIKE ?
        GROUP BY s.id
        ORDER BY s.class_name, CAST(s.roll_no AS INTEGER), s.roll_no, s.name
      `;

  const rows =
    className && className !== 'All'
      ? db.prepare(query).all(likePattern, className)
      : db.prepare(query).all(likePattern);

  res.json(rows);
});

app.put('/api/attendance/batch', requireAuth, requireRole('admin'), (req: AuthenticatedRequest, res) => {
  const className = safeStr(req.body?.class_name, 40);
  const attDate = safeStr(req.body?.att_date, 20) || new Date().toISOString().slice(0, 10);
  const entries = Array.isArray(req.body?.entries) ? req.body.entries : [];

  if (!className || entries.length === 0) {
    res.status(400).json({ error: 'Class and attendance entries are required.' });
    return;
  }

  const now = new Date().toISOString();
  const markedBy = req.authUser!.name;
  const upsert = db.prepare(`
    INSERT INTO attendance (student_id, class_name, att_date, status, note, marked_by, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(student_id, att_date) DO UPDATE SET
      class_name = excluded.class_name,
      status = excluded.status,
      note = excluded.note,
      marked_by = excluded.marked_by,
      updated_at = excluded.updated_at
  `);

  const tx = db.transaction(() => {
    for (const item of entries as Array<Record<string, unknown>>) {
      const studentId = Number(item.student_id);
      if (!Number.isInteger(studentId) || studentId <= 0) continue;
      const statusRaw = safeStr(item.status, 20);
      const status = ['present', 'absent', 'late'].includes(statusRaw) ? statusRaw : 'present';
      const note = safeStr(item.note, 120);
      upsert.run(studentId, className, attDate, status, note, markedBy, now);
    }
  });
  tx();

  const saved = db
    .prepare('SELECT * FROM attendance WHERE class_name = ? AND att_date = ?')
    .all(className, attDate);
  res.json(saved);
});

// ============================================================
// NOTICE BOARD & CIRCULARS
// ============================================================

app.get('/api/notices', requireAuth, (req: AuthenticatedRequest, res) => {
  const role = req.authUser!.role;
  if (role === 'admin') {
    const rows = db.prepare('SELECT * FROM notices ORDER BY notice_date DESC, id DESC').all();
    res.json(rows);
    return;
  }
  const audience = role === 'teacher' ? 'teachers' : 'students';
  const rows = db
    .prepare("SELECT * FROM notices WHERE audience IN ('all', ?) ORDER BY notice_date DESC, id DESC")
    .all(audience);
  res.json(rows);
});

app.post('/api/notices', requireAuth, requireRole('admin'), (req: AuthenticatedRequest, res) => {
  const title = safeStr(req.body?.title, 180);
  const body = safeStr(req.body?.body, 2500);
  const categoryRaw = safeStr(req.body?.category, 20);
  const audienceRaw = safeStr(req.body?.audience, 20);
  const noticeDate = safeStr(req.body?.notice_date, 20) || new Date().toISOString().slice(0, 10);

  if (!title || !body) {
    res.status(400).json({ error: 'Notice title and message body are required.' });
    return;
  }

  const category = ['general', 'exam', 'holiday', 'urgent'].includes(categoryRaw) ? categoryRaw : 'general';
  const audience = ['all', 'teachers', 'students'].includes(audienceRaw) ? audienceRaw : 'all';
  const now = new Date().toISOString();

  const info = db
    .prepare(`
      INSERT INTO notices (title, body, category, audience, notice_date, created_by, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `)
    .run(title, body, category, audience, noticeDate, req.authUser!.name, now);

  const created = db.prepare('SELECT * FROM notices WHERE id = ?').get(info.lastInsertRowid);
  res.status(201).json(created);
});

app.delete('/api/notices/:id', requireAuth, requireRole('admin'), (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid notice ID' });
    return;
  }
  db.prepare('DELETE FROM notices WHERE id = ?').run(id);
  res.json({ success: true });
});

// ============================================================
// DATABASE MANAGEMENT (EXPORT / IMPORT SNAPSHOT)
// ============================================================

app.get('/api/database/summary', requireAuth, requireRole('admin'), (_req, res) => {
  const tables = ['school_settings', 'students', 'teachers', 'subjects', 'marks', 'fees', 'payment_requests', 'routines', 'exam_schedules', 'attendance', 'notices'];
  const summary = tables.map((table) => {
    const row = db.prepare(`SELECT COUNT(*) as count FROM ${table}`).get() as { count: number };
    return { table, count: row.count };
  });
  res.json({ tables: summary });
});

app.get('/api/database/export', requireAuth, requireRole('admin'), (_req, res) => {
  const snapshot = {
    exportedAt: new Date().toISOString(),
    school_settings: db.prepare('SELECT * FROM school_settings').all(),
    students: db.prepare(`SELECT ${STUDENT_PUBLIC_COLUMNS} FROM students`).all(),
    teachers: db.prepare(`SELECT ${TEACHER_PUBLIC_COLUMNS} FROM teachers`).all(),
    subjects: db.prepare('SELECT * FROM subjects').all(),
    marks: db.prepare('SELECT * FROM marks').all(),
    fees: db.prepare('SELECT * FROM fees').all(),
    payment_requests: db.prepare('SELECT * FROM payment_requests').all(),
    routines: db.prepare('SELECT * FROM routines').all(),
    exam_schedules: db.prepare('SELECT * FROM exam_schedules').all(),
    attendance: db.prepare('SELECT * FROM attendance').all(),
    notices: db.prepare('SELECT * FROM notices').all(),
  };
  res.json(snapshot);
});

app.post('/api/database/import', requireAuth, requireRole('admin'), (req, res) => {
  const snapshot = req.body;
  if (!snapshot || typeof snapshot !== 'object') {
    res.status(400).json({ error: 'Invalid database backup JSON' });
    return;
  }

  try {
    const tx = db.transaction(() => {
      if (Array.isArray(snapshot.school_settings) && snapshot.school_settings.length > 0) {
        const s = snapshot.school_settings[0] as Record<string, unknown>;
        db.prepare(`
          UPDATE school_settings
          SET school_name = ?, address = ?, phone = ?, email = ?, logo_url = ?, academic_session = ?, principal_name = ?,
              registration_no = ?, headmaster_signature_url = ?, upi_id = ?, upi_payee_name = ?, payment_qr_url = ?, updated_at = ?
          WHERE id = 1
        `).run(
          safeStr(s.school_name, 160),
          safeStr(s.address, 250),
          safeStr(s.phone, 60),
          safeStr(s.email, 120),
          safeImageDataOrUrl(s.logo_url),
          safeStr(s.academic_session, 40) || '2026-2027',
          safeStr(s.principal_name, 120),
          safeStr(s.registration_no, 80),
          safeImageDataOrUrl(s.headmaster_signature_url),
          safeStr(s.upi_id, 120),
          safeStr(s.upi_payee_name, 120),
          safeImageDataOrUrl(s.payment_qr_url),
          new Date().toISOString()
        );
      }

      if (Array.isArray(snapshot.subjects)) {
        db.prepare('DELETE FROM subjects').run();
        const insSub = db.prepare(`
          INSERT INTO subjects (id, code, name, name_bn, class_scope, full_marks_t1, full_marks_t2, full_marks_annual, sort_order)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);
        for (const sub of snapshot.subjects as Array<Record<string, unknown>>) {
          insSub.run(
            Number(sub.id) || null,
            safeStr(sub.code, 30),
            safeStr(sub.name, 100),
            safeStr(sub.name_bn, 100),
            safeStr(sub.class_scope, 250) || 'All Classes',
            Number(sub.full_marks_t1) || 50,
            Number(sub.full_marks_t2) || 50,
            Number(sub.full_marks_annual) || 100,
            Number(sub.sort_order) || 0
          );
        }
      }
    });
    tx();
    if (Array.isArray(snapshot.school_settings) && snapshot.school_settings.length > 0) {
      const importedLogo = safeImageDataOrUrl((snapshot.school_settings[0] as Record<string, unknown>).logo_url);
      if (importedLogo) syncPwaIconsFromLogo(importedLogo);
    }
    res.json({ success: true });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Restore failed' });
  }
});

app.all('/healthz', (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  if (req.method === 'HEAD') {
    res.status(200).end();
    return;
  }
  res.status(200).json({ ok: true, ts: Date.now() });
});

app.all('/ping', (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  if (req.method === 'HEAD') {
    res.status(200).end();
    return;
  }
  res.status(200).send('OK');
});

// ============================================================
// VITE / STATIC SERVING
// ============================================================

async function startServer(): Promise<void> {
  const isProd =
    process.env.NODE_ENV === 'production' ||
    (process.env.NODE_ENV !== 'development' && Boolean(process.env.K_SERVICE));

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });

    // Serve a clean no-WebSocket Vite client shim in dev mode so CSS/style injection
    // and import.meta.hot calls work without attempting HMR WebSocket connections
    // on unreachable internal ports behind Cloud Run / AI Studio proxies.
    app.get('/@vite/client', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.send(`import "/@vite/env";
const sheetsMap = new Map();
const linkSheetsMap = new Map();
if (typeof document !== "undefined") {
  document.querySelectorAll("style[data-vite-dev-id]").forEach((el) => {
    sheetsMap.set(el.getAttribute("data-vite-dev-id"), el);
  });
  document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id]').forEach((el) => {
    linkSheetsMap.set(el.getAttribute("data-vite-dev-id"), el);
  });
}
let lastInsertedStyle;
export function updateStyle(id, content) {
  if (linkSheetsMap.has(id)) return;
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement("style");
    style.setAttribute("type", "text/css");
    style.setAttribute("data-vite-dev-id", id);
    style.textContent = content;
    if (!lastInsertedStyle) {
      document.head.appendChild(style);
      setTimeout(() => {
        lastInsertedStyle = undefined;
      }, 0);
    } else {
      lastInsertedStyle.insertAdjacentElement("afterend", style);
    }
    lastInsertedStyle = style;
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  if (linkSheetsMap.has(id)) {
    document
      .querySelectorAll(\`link[rel="stylesheet"][data-vite-dev-id="\${CSS.escape(id)}"]\`)
      .forEach((el) => el.remove());
    linkSheetsMap.delete(id);
  }
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
const dataMap = new Map();
export function createHotContext(ownerPath) {
  if (!dataMap.has(ownerPath)) {
    dataMap.set(ownerPath, {});
  }
  return {
    get data() {
      return dataMap.get(ownerPath);
    },
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== "." && url[0] !== "/") return url;
  const pathname = url.replace(/[?#].*$/, "");
  const { search, hash } = new URL(url, "http://vite.dev");
  return \`\${pathname}?\${queryToInject}\${search ? "&" + search.slice(1) : ""}\${hash || ""}\`;
}
export class ErrorOverlay {}
`);
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const srcAssetsDir = path.resolve(process.cwd(), 'src/assets');
    app.use('/src/assets', express.static(srcAssetsDir));
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`School Management Server running on http://localhost:${PORT}`);
  });
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;
  server.requestTimeout = 0;
}

startServer();
