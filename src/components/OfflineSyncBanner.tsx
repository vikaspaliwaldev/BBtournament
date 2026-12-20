import React, { useEffect, useState } from 'react';
import { CheckCircle2, WifiOff } from 'lucide-react';

interface OfflineSyncBannerProps {
  onRequestAdminSignIn?: () => void;
  compact?: boolean;
}

export const OfflineSyncBanner: React.FC<OfflineSyncBannerProps> = ({ compact = false }) => {
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [justReconnected, setJustReconnected] = useState(false);

  useEffect(() => {
    const handleOffline = () => {
      setIsOnline(false);
      setJustReconnected(false);
    };
    const handleOnline = () => {
      setIsOnline(true);
      setJustReconnected(true);
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, []);

  useEffect(() => {
    if (!justReconnected) return;
    const t = window.setTimeout(() => setJustReconnected(false), 4000);
    return () => window.clearTimeout(t);
  }, [justReconnected]);

  if (isOnline && !justReconnected) return null;

  const paddingClass = compact ? 'px-2.5 py-1.5 text-[11px]' : 'px-3 sm:px-6 py-2 text-xs';

  if (isOnline && justReconnected) {
    return (
      <div className="no-print bg-[#EAF3EE] border-b border-[#CCE0D4] text-[#2E624A]">
        <div className={`max-w-7xl mx-auto flex items-center gap-2 font-medium ${paddingClass}`}>
          <CheckCircle2 className="w-3.5 h-3.5 text-[#3B7A5E] shrink-0" />
          <span>Back online — Firebase Firestore is syncing all live tournament updates.</span>
        </div>
      </div>
    );
  }

  return (
    <div className="no-print bg-[#FCF6E6] border-b border-[#EBDCBA] text-[#7F5E1E]">
      <div className={`max-w-7xl mx-auto flex items-center gap-2 font-medium ${paddingClass}`}>
        <WifiOff className="w-3.5 h-3.5 text-[#7F5E1E] shrink-0" />
        <span>
          <strong>Offline Mode</strong> — Firestore local cache is active. Score updates will
          automatically sync to all viewers once your connection returns.
        </span>
      </div>
    </div>
  );
};
