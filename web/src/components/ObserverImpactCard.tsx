import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Megaphone,
  RefreshCw,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { formatJalaliFromYYYYMMDD, sahamyarApi } from '../services/api';
import {
  AnnouncementImpactResponse,
  CodalReportItem,
  ObserverMessageItem,
} from '../types/market';

interface ObserverImpactCardProps {
  insCode: string;
  symbol: string | null;
  name: string | null;
  codalLetters: CodalReportItem[];
  refreshTrigger?: number;
}

export const ObserverImpactCard: React.FC<ObserverImpactCardProps> = ({
  insCode,
  symbol,
  name,
  codalLetters,
  refreshTrigger = 0,
}) => {
  const [messages, setMessages] = useState<ObserverMessageItem[]>([]);
  const [loadingMsgs, setLoadingMsgs] = useState(true);
  const [msgError, setMsgError] = useState<string | null>(null);

  const [impact, setImpact] = useState<AnnouncementImpactResponse | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [impactError, setImpactError] = useState<string | null>(null);

  const msgAbortRef = useRef<AbortController | null>(null);
  const impactAbortRef = useRef<AbortController | null>(null);

  const loadMessages = async (externalSignal?: AbortSignal) => {
    let controller: AbortController | null = null;
    if (!externalSignal) {
      msgAbortRef.current?.abort();
      controller = new AbortController();
      msgAbortRef.current = controller;
    }
    const signal = externalSignal ?? controller?.signal;

    setLoadingMsgs(true);
    setMsgError(null);
    try {
      const res = await sahamyarApi.getStockMessages(insCode, signal);
      if (!signal?.aborted) setMessages(res.items);
    } catch (err) {
      if (signal?.aborted || (err as Error).name === 'AbortError') return;
      setMsgError((err as Error).message || 'دریافت پیام‌های ناظر بازار ناموفق بود.');
    } finally {
      if (!signal?.aborted) setLoadingMsgs(false);
    }
  };

  useEffect(() => {
    msgAbortRef.current?.abort();
    impactAbortRef.current?.abort();
    const controller = new AbortController();
    msgAbortRef.current = controller;
    setMessages([]);
    setImpact(null);
    setImpactError(null);
    setAnalyzing(false);
    loadMessages(controller.signal);
    return () => {
      controller.abort();
      impactAbortRef.current?.abort();
    };
  }, [insCode]);

  useEffect(() => {
    if (refreshTrigger > 0) {
      loadMessages();
    }
  }, [refreshTrigger]);

  const handleAnalyzeImpact = async () => {
    if (messages.length === 0 && codalLetters.length === 0) return;
    impactAbortRef.current?.abort();
    const controller = new AbortController();
    impactAbortRef.current = controller;

    setAnalyzing(true);
    setImpactError(null);
    try {
      const res = await sahamyarApi.analyzeAnnouncementImpact(
        insCode,
        {
          symbol,
          name,
          observer_messages: messages.slice(0, 8).map((m) => ({
            title: m.title,
            description: m.description,
            date: m.date,
          })),
          codal_letters: codalLetters.slice(0, 8).map((c) => ({
            title: c.title,
            letter_code: c.letter_code,
            published_at: c.published_at,
          })),
        },
        controller.signal,
      );
      if (!controller.signal.aborted) setImpact(res);
    } catch (err) {
      if (controller.signal.aborted || (err as Error).name === 'AbortError') return;
      setImpactError((err as Error).message || 'تحلیل اثر اطلاعیه‌ها انجام نشد.');
    } finally {
      if (!controller.signal.aborted) setAnalyzing(false);
    }
  };

  const hasInputs = messages.length > 0 || codalLetters.length > 0;

  return (
    <div className="rounded-2xl bg-[#252930] p-5 border border-white/5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-[#F5F5F5] flex items-center gap-2">
            <Megaphone className="h-4 w-4 text-[#FF8A00]" />
            پیام‌های ناظر بازار (TSETMC) و اثرسنجی اطلاعیه‌ها
          </h3>
          <p className="mt-1 text-xs text-[#A6ABB3]">
            پیام‌های رسمی توقف، بازگشایی، افشای اطلاعات و ارزیابی هوشمند اثر آن‌ها بر نماد
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => loadMessages()}
            disabled={loadingMsgs}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#17191D] px-3 py-1.5 text-xs font-medium text-[#A6ABB3] hover:text-white border border-white/10 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingMsgs ? 'animate-spin text-[#FF8A00]' : ''}`} />
            بروزرسانی پیام‌ها
          </button>

          <button
            type="button"
            onClick={handleAnalyzeImpact}
            disabled={analyzing || !hasInputs}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#FF8A00] px-3.5 py-1.5 text-xs font-bold text-black hover:bg-[#ff9b26] disabled:opacity-50"
          >
            <Sparkles className={`h-3.5 w-3.5 ${analyzing ? 'animate-spin' : ''}`} />
            {analyzing ? 'در حال تحلیل...' : 'ارزیابی اثر اطلاعیه‌ها'}
          </button>
        </div>
      </div>

      {msgError && (
        <div className="rounded-xl bg-[#EA5455]/10 p-3 text-xs text-[#EA5455] border border-[#EA5455]/20">
          {msgError}
        </div>
      )}

      {!loadingMsgs && messages.length === 0 && !msgError && (
        <div className="rounded-xl bg-[#17191D] p-3.5 text-xs text-[#A6ABB3] border border-white/5">
          پیام ناظر اخیری برای این نماد ثبت نشده است.
        </div>
      )}

      {messages.length > 0 && (
        <div className="max-h-60 space-y-2 overflow-y-auto pl-1">
          {messages.slice(0, 6).map((msg) => (
            <div
              key={msg.msg_id}
              className="rounded-xl bg-[#17191D] p-3.5 border border-white/5 space-y-1"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[#F5F5F5]">{msg.title}</span>
                <span className="text-[11px] text-[#FF8A00] tabular-nums">
                  {msg.date ? formatJalaliFromYYYYMMDD(msg.date) : '—'}
                </span>
              </div>
              {msg.description && (
                <p className="text-xs leading-6 text-[#A6ABB3] line-clamp-3">
                  {msg.description}
                </p>
              )}
            </div>
          ))}
        </div>
      )}

      {impactError && (
        <div className="flex items-start gap-2 rounded-xl bg-[#EA5455]/10 p-3 text-xs text-[#EA5455] border border-[#EA5455]/25">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{impactError}</span>
        </div>
      )}

      {impact && (
        <div className="rounded-xl bg-[#17191D] p-4 border border-[#FF8A00]/25 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#F5F5F5]">
              جمع‌بندی اثر اطلاعیه‌ها
            </span>
            <span
              className={`text-xs font-bold ${
                impact.overall_tone === 'مثبت'
                  ? 'text-[#16C784]'
                  : impact.overall_tone === 'منفی'
                    ? 'text-[#EA5455]'
                    : 'text-[#FF8A00]'
              }`}
            >
              برداشت کلی: {impact.overall_tone}
            </span>
          </div>

          <p className="text-xs leading-6 text-[#F5F5F5]">{impact.summary}</p>

          {impact.items.length > 0 && (
            <div className="space-y-2">
              {impact.items.map((it, idx) => (
                <div
                  key={idx}
                  className="rounded-lg bg-[#252930] p-3 text-xs border border-white/5 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#F5F5F5] flex items-center gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#FF8A00]" />
                      {it.headline}
                    </span>
                    <span className="shrink-0 text-[10px] text-[#A6ABB3]">{it.category}</span>
                  </div>
                  <p className="text-[11px] leading-5 text-[#A6ABB3]">{it.potential_impact}</p>
                </div>
              ))}
            </div>
          )}

          <div className="flex items-start gap-2 rounded-lg bg-[#FF8A00]/10 p-2.5 text-[11px] leading-5 text-[#A6ABB3]">
            <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-[#FF8A00] mt-0.5" />
            <span>{impact.risk_note}</span>
          </div>
        </div>
      )}
    </div>
  );
};
