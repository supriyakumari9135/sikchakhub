import React, { useState, useEffect } from 'react';
import { ShieldCheck, X } from 'lucide-react';
import { getAnalyticsConsent, setAnalyticsConsent } from '../utils/analyticsTracker';

export const PrivacyConsentBanner: React.FC = () => {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!getAnalyticsConsent()) {
      setVisible(true);
    }
  }, []);

  if (!visible) return null;

  return (
    <div className="fixed bottom-4 left-4 right-4 md:left-auto md:right-5 md:max-w-md z-50 bg-white border border-slate-200 rounded-2xl shadow-xl p-4 flex flex-col gap-3">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
          <ShieldCheck className="w-4 h-4 text-blue-600 shrink-0" />
          <span>Privacy & Analytics Notice</span>
        </div>
        <button
          onClick={() => {
            setAnalyticsConsent('accepted');
            setVisible(false);
          }}
          className="text-slate-400 hover:text-slate-600"
          aria-label="Dismiss privacy notice"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      <p className="text-[11px] text-slate-600 leading-relaxed">
        SikchaKhub uses privacy-conscious first-party analytics (no invasive fingerprinting or third-party ad trackers) to improve job recommendations and hiring workflows.
      </p>
      <div className="flex items-center justify-end gap-2">
        <button
          onClick={() => {
            setAnalyticsConsent('declined');
            setVisible(false);
          }}
          className="px-3 py-1.5 rounded-lg text-[11px] font-semibold text-slate-600 hover:bg-slate-100 border border-slate-200 transition"
        >
          Opt Out
        </button>
        <button
          onClick={() => {
            setAnalyticsConsent('accepted');
            setVisible(false);
          }}
          className="px-3 py-1.5 rounded-lg text-[11px] font-bold bg-blue-600 hover:bg-blue-700 text-white transition"
        >
          Accept & Continue
        </button>
      </div>
    </div>
  );
};
