import React, { useEffect, useState } from 'react';

export type SnackbarType = 'info' | 'success' | 'warning' | 'error';

interface SnackbarMessage {
  id: number;
  message: string;
  type: SnackbarType;
}

const EVENT_NAME = 'sahamyar:snackbar';

export function showSnackbar(message: string, type: SnackbarType = 'info') {
  if (typeof window === 'undefined') return;

  window.dispatchEvent(
    new CustomEvent(EVENT_NAME, {
      detail: { message, type },
    }),
  );
}

const styles: Record<SnackbarType, string> = {
  info: 'border-sky-400/40 bg-[#202B38] text-sky-200',
  success: 'border-emerald-400/40 bg-[#18352D] text-emerald-200',
  warning: 'border-amber-400/40 bg-[#3A2D1B] text-amber-200',
  error: 'border-red-400/40 bg-[#3B2225] text-red-200',
};

export const GlobalSnackbar: React.FC = () => {
  const [toast, setToast] = useState<SnackbarMessage | null>(null);

  useEffect(() => {
    let nextId = 0;

    const handleMessage = (event: Event) => {
      const detail = (event as CustomEvent<{
        message?: string;
        type?: SnackbarType;
      }>).detail;

      if (!detail?.message) return;

      nextId += 1;
      setToast({
        id: nextId,
        message: detail.message,
        type: detail.type ?? 'info',
      });
    };

    window.addEventListener(EVENT_NAME, handleMessage);
    return () => window.removeEventListener(EVENT_NAME, handleMessage);
  }, []);

  useEffect(() => {
    if (!toast) return;

    const timer = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  if (!toast) return null;

  return (
    <>
      <style>
        {`
          @keyframes sahamyar-snackbar-in {
            0% { opacity: 0; transform: translate(-50%, -12px); }
            100% { opacity: 1; transform: translate(-50%, 0); }
          }
        `}
      </style>
      <div
        key={toast.id}
        role="status"
        aria-live="polite"
        className={`fixed left-1/2 top-4 z-[100] w-[calc(100%-2rem)] max-w-md rounded-xl border px-4 py-3 text-center text-sm font-medium shadow-2xl backdrop-blur-md ${styles[toast.type]}`}
        style={{ animation: 'sahamyar-snackbar-in 220ms ease-out both' }}
      >
        {toast.message}
      </div>
    </>
  );
};
