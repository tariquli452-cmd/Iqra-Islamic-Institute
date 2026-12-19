import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { t } from '../i18n';
import type { Language } from '../types';

interface OfflineIndicatorProps {
  lang: Language;
}

export default function OfflineIndicator({ lang }: OfflineIndicatorProps) {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="no-print fixed bottom-4 left-4 z-50 flex items-center gap-2 bg-amber-600 text-white px-3.5 py-2 text-xs font-medium shadow-lg border border-amber-700">
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>
        {t(
          lang,
          'অফলাইন মোড — সংরক্ষিত অ্যাপ ফাইল ব্যবহার হচ্ছে।',
          'Offline Mode — Cached app shell active.'
        )}
      </span>
    </div>
  );
}
