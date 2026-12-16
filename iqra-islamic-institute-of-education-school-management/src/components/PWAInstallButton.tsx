import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Download, ExternalLink, Monitor, QrCode, Share2, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { t } from '../i18n';
import type { Language } from '../types';

interface PWAInstallButtonProps {
  lang: Language;
  schoolName?: string;
  logoUrl?: string;
}

export default function PWAInstallButton({
  lang,
  schoolName = 'Iqra Islamic Institute of Education',
  logoUrl = '/pwa-192x192.png',
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [appQrUrl, setAppQrUrl] = useState('');
  const [copiedMobileUrl, setCopiedMobileUrl] = useState(false);

  const originUrl = typeof window !== 'undefined' ? window.location.origin : '';
  // Any mobile device should use the Shared/Published App URL (ais-pre-), not the gated dev sandbox (ais-dev-)
  const mobileOriginUrl = originUrl.includes('://ais-dev-')
    ? originUrl.replace('://ais-dev-', '://ais-pre-')
    : originUrl;

  const desktopLauncherHref = `/api/download/desktop-launcher?origin=${encodeURIComponent(mobileOriginUrl)}`;
  const htmlLauncherHref = `/api/download/html-launcher?origin=${encodeURIComponent(mobileOriginUrl)}`;
  const mobileAccessUrl = `${mobileOriginUrl}/`;

  useEffect(() => {
    if (!showGuide || !mobileOriginUrl) return;
    QRCode.toDataURL(mobileAccessUrl, {
      width: 200,
      margin: 1,
      color: { dark: '#0D3440', light: '#ffffff' },
    })
      .then(setAppQrUrl)
      .catch(() => {});
  }, [showGuide, mobileOriginUrl, mobileAccessUrl]);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const ok = await install();
      if (ok) return;
    }
    setShowGuide(true);
  };

  const handleCopyLink = () => {
    if (!mobileAccessUrl) return;
    navigator.clipboard
      ?.writeText(mobileAccessUrl)
      .then(() => {
        setCopiedMobileUrl(true);
        window.setTimeout(() => setCopiedMobileUrl(false), 2500);
      })
      .catch(() => {});
  };

  const handleShareLink = () => {
    if (typeof navigator !== 'undefined' && navigator.share) {
      navigator
        .share({
          title: schoolName,
          text: t(lang, `${schoolName} পোর্টাল লিংক:`, `${schoolName} School Portal:`),
          url: mobileAccessUrl,
        })
        .catch(() => {});
    } else {
      handleCopyLink();
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className="flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold border border-[#0D3440]/20 bg-[#0D3440] text-white hover:bg-[#092630] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        {logoUrl ? (
          <img
            src={logoUrl}
            alt={schoolName}
            className="w-4 h-4 rounded-sm bg-white object-contain shrink-0"
          />
        ) : isInstallable ? (
          <Download className="w-3.5 h-3.5 shrink-0" />
        ) : (
          <Smartphone className="w-3.5 h-3.5 shrink-0" />
        )}
        <span className="sm:hidden">{t(lang, 'মোবাইল অ্যাপ', 'App')}</span>
        <span className="hidden sm:inline">{t(lang, 'অ্যাপ / মোবাইল লিংক', 'Mobile & App')}</span>
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4">
          <div className="w-full max-w-lg bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-200">
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-12 h-12 rounded-xl border border-slate-200 bg-slate-50 p-1 flex items-center justify-center shrink-0 overflow-hidden">
                  <img
                    src={logoUrl || '/pwa-192x192.png'}
                    alt={schoolName}
                    className="w-full h-full object-contain"
                  />
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-[#0D3440]">
                    {t(lang, 'যেকোনো মোবাইল ও ডেস্কটপে ব্যবহার করুন', 'Use on Any Mobile & Desktop')}
                  </p>
                  <h3 className="text-lg font-bold text-slate-950 truncate">
                    {schoolName}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              {isInstallable && (
                <button
                  type="button"
                  onClick={() => install()}
                  className="w-full py-3 px-4 bg-emerald-700 hover:bg-emerald-800 text-white font-semibold text-sm rounded-xl flex items-center justify-center gap-2 shadow-sm cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>{t(lang, '১-ক্লিকে সরাসরি অ্যাপ ইনস্টল করুন', 'Install School App in 1-Click')}</span>
                </button>
              )}

              {/* Any Mobile Access: QR Code + Copy/Share Link */}
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-3">
                <div className="flex flex-col sm:flex-row items-center gap-4">
                  {appQrUrl && (
                    <div className="w-28 h-28 border border-slate-200 rounded-xl p-1.5 bg-white shrink-0 flex flex-col items-center justify-center shadow-xs">
                      <img src={appQrUrl} alt="Open on Mobile QR" className="w-full h-full object-contain" />
                    </div>
                  )}
                  <div className="space-y-2 text-xs text-slate-700 flex-1 w-full">
                    <p className="font-bold text-[#0D3440] flex items-center gap-1.5 text-sm">
                      <Smartphone className="w-4 h-4 shrink-0" />
                      <span>
                        {isIOS
                          ? t(lang, 'যেকোনো মোবাইল (iPhone / Android) অ্যাক্সেস', 'Open on Any Mobile (iPhone / Android)')
                          : t(lang, 'যেকোনো মোবাইলে খুলুন ও অ্যাপ ইনস্টল করুন', 'Use on Any Mobile & Install App')}
                      </span>
                    </p>
                    <p className="leading-relaxed text-slate-600">
                      {isIOS
                        ? t(
                            lang,
                            'যেকোনো মোবাইলের ক্যামেরা দিয়ে QR স্ক্যান করুন বা নিচের লিংক পাঠান। Safari-তে Share → "Add to Home Screen" চাপলে অ্যাপ হয়ে যাবে।',
                            'Scan QR or share the link below to any mobile. In iPhone Safari tap Share → "Add to Home Screen".'
                          )
                        : t(
                            lang,
                            'যেকোনো মোবাইলের ক্যামেরা দিয়ে এই QR কোড স্ক্যান করুন অথবা নিচের লিংক কপি করে WhatsApp-এ পাঠান। ফোনের Chrome-এ খুলে "Install App" চাপলেই অ্যাপ হিসেবে সেভ হবে।',
                            'Scan this QR with any mobile camera or copy/share the link via WhatsApp. Open in Chrome and tap "Install App".'
                          )}
                    </p>
                  </div>
                </div>

                {/* Copyable Public Shared Mobile Link */}
                <div className="space-y-2 pt-1">
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      readOnly
                      value={mobileAccessUrl}
                      className="flex-1 px-3 py-2 text-[11px] font-mono bg-white border border-slate-300 rounded-lg text-slate-800"
                    />
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={handleCopyLink}
                        className="flex-1 sm:flex-initial px-3 py-2 bg-[#0D3440] text-white text-xs font-semibold rounded-lg hover:bg-[#092630] flex items-center justify-center gap-1.5"
                      >
                        {copiedMobileUrl ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedMobileUrl ? t(lang, 'কপি হয়েছে', 'Copied') : t(lang, 'কপি', 'Copy')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleShareLink}
                        className="flex-1 sm:flex-initial px-3 py-2 bg-emerald-700 text-white text-xs font-semibold rounded-lg hover:bg-emerald-800 flex items-center justify-center gap-1.5"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                        <span>{t(lang, 'শেয়ার', 'Share')}</span>
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <a
                      href={mobileAccessUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0D3440] hover:underline"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>{t(lang, 'নতুন ট্যাবে সরাসরি খুলুন', 'Open Directly in New Tab')}</span>
                    </a>
                    <span className="text-[11px] text-slate-500 flex items-center gap-1">
                      <QrCode className="w-3 h-3 shrink-0" />
                      <span>{t(lang, 'Android ও iPhone সব মোবাইলে চলে', 'Works on Android & iPhone')}</span>
                    </span>
                  </div>
                </div>
              </div>

              {/* Direct File Downloads for Desktop & Universal */}
              <div className="p-3.5 rounded-xl border border-slate-200 bg-white space-y-2.5">
                <p className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  <Monitor className="w-4 h-4 text-[#0D3440]" />
                  <span>{t(lang, 'কম্পিউটার ও ডাইরেক্ট শর্টকাট ডাউনলোড', 'Desktop & Direct Shortcut Downloads')}</span>
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <a
                    href={desktopLauncherHref}
                    download="Iqra_School_App.bat"
                    className="px-3.5 py-2.5 bg-[#0D3440] text-white text-xs font-semibold rounded-lg hover:bg-[#09242d] flex items-center justify-center gap-1.5 text-center"
                  >
                    <Download className="w-3.5 h-3.5 shrink-0" />
                    <span>{t(lang, 'Windows অ্যাপ (.bat)', 'Windows App (.bat)')}</span>
                  </a>
                  <a
                    href={htmlLauncherHref}
                    download="Iqra_School_Portal.html"
                    className="px-3.5 py-2.5 bg-white border border-slate-300 text-slate-900 text-xs font-semibold rounded-lg hover:bg-slate-50 flex items-center justify-center gap-1.5 text-center"
                  >
                    <Download className="w-3.5 h-3.5 shrink-0" />
                    <span>{t(lang, 'মোবাইল/PC শর্টকাট (.html)', 'Mobile/PC Shortcut (.html)')}</span>
                  </a>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-5 w-full py-2.5 text-xs font-semibold bg-slate-100 text-slate-800 hover:bg-slate-200 transition-colors rounded-xl"
            >
              {t(lang, 'বন্ধ করুন', 'Close')}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
