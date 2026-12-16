import { School } from 'lucide-react';
import type { SchoolSettings } from '../types';

interface SchoolHeaderBlockProps {
  settings: SchoolSettings;
  documentTitle?: string;
  compact?: boolean;
}

export default function SchoolHeaderBlock({
  settings,
  documentTitle,
  compact = false,
}: SchoolHeaderBlockProps) {
  return (
    <div className={`border-b-2 border-slate-900 ${compact ? 'pb-3 mb-4' : 'pb-4 mb-5'}`}>
      <div className="flex items-center gap-4">
        <div
          className={`${
            compact ? 'w-14 h-14' : 'w-20 h-20'
          } shrink-0 rounded-lg border border-slate-200 bg-white flex items-center justify-center overflow-hidden p-1`}
        >
          {settings.logo_url ? (
            <img
              src={settings.logo_url}
              alt={settings.school_name}
              referrerPolicy="no-referrer"
              className="w-full h-full object-contain"
            />
          ) : (
            <School className="w-8 h-8 text-slate-700" />
          )}
        </div>

        <div className="flex-1 text-center">
          <h1
            className={`${
              compact ? 'text-lg' : 'text-2xl'
            } font-bold tracking-tight text-slate-950 leading-tight`}
          >
            {settings.school_name}
          </h1>
          <p className="text-xs text-slate-700 mt-1">{settings.address}</p>
          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-0.5 text-xs text-slate-600 mt-1 tabular-nums">
            {settings.registration_no?.trim() && (
              <>
                <span className="font-mono font-semibold text-slate-800">
                  Reg. No.: {settings.registration_no.trim()}
                </span>
                <span aria-hidden="true">·</span>
              </>
            )}
            <span>Ph: {settings.phone}</span>
            <span aria-hidden="true">·</span>
            <span>Email: {settings.email}</span>
            <span aria-hidden="true">·</span>
            <span>Session: {settings.academic_session}</span>
          </div>
        </div>

        <div className={`${compact ? 'w-14' : 'w-20'} shrink-0 hidden sm:block`} aria-hidden="true" />
      </div>

      {documentTitle && (
        <div className="mt-3 pt-2 border-t border-slate-200 text-center">
          <span className="inline-block px-4 py-1 bg-slate-900 text-white text-xs font-semibold tracking-wide rounded">
            {documentTitle}
          </span>
        </div>
      )}
    </div>
  );
}
