import React from 'react';
import { AlertCircle, ArrowUpRight, CheckCircle2, HelpCircle, ShieldAlert } from 'lucide-react';
import { LayerStatus } from '../types/market';

interface AnalysisLayerCardProps {
  title: string;
  layer: LayerStatus;
  onActionClick?: () => void;
  actionLabel?: string;
}

export function getLayerStatusBadge(status: string): {
  label: string;
  code: string;
  badgeClass: string;
  borderClass: string;
} {
  if (status === 'AVAILABLE') {
    return {
      label: 'داده کامل',
      code: 'AVAILABLE',
      badgeClass: 'bg-[#16C784]/15 text-[#16C784] border border-[#16C784]/30',
      borderClass: 'border-[#16C784]/20',
    };
  }
  if (status === 'PARTIAL') {
    return {
      label: 'داده جزئی',
      code: 'PARTIAL',
      badgeClass: 'bg-[#FF8A00]/15 text-[#FF8A00] border border-[#FF8A00]/30',
      borderClass: 'border-[#FF8A00]/25',
    };
  }
  if (status === 'NOT_SUPPORTED') {
    return {
      label: 'خارج از دامنه ابزار',
      code: 'NOT_SUPPORTED',
      badgeClass: 'bg-white/10 text-[#A6ABB3] border border-white/15',
      borderClass: 'border-white/10',
    };
  }
  return {
    label: 'داده ناکافی',
    code: 'INSUFFICIENT_DATA',
    badgeClass: 'bg-[#EA5455]/15 text-[#EA5455] border border-[#EA5455]/30',
    borderClass: 'border-[#EA5455]/25',
  };
}

export const AnalysisLayerCard: React.FC<AnalysisLayerCardProps> = ({
  title,
  layer,
  onActionClick,
  actionLabel,
}) => {
  const statusInfo = getLayerStatusBadge(layer.status);
  const isInsufficient = layer.status === 'INSUFFICIENT_DATA' || layer.status === 'UNAVAILABLE';
  const isPartial = layer.status === 'PARTIAL';
  const isNotSupported = layer.status === 'NOT_SUPPORTED';

  return (
    <div
      className={`rounded-xl bg-[#17191D] p-3.5 border flex flex-col justify-between gap-2.5 ${statusInfo.borderClass}`}
    >
      <div className="space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {layer.status === 'AVAILABLE' ? (
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#16C784]" />
            ) : isPartial ? (
              <AlertCircle className="h-3.5 w-3.5 shrink-0 text-[#FF8A00]" />
            ) : isNotSupported ? (
              <HelpCircle className="h-3.5 w-3.5 shrink-0 text-[#A6ABB3]" />
            ) : (
              <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-[#EA5455]" />
            )}
            <span className="text-xs font-bold text-[#F5F5F5]">{title}</span>
          </div>
          <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold shrink-0 ${statusInfo.badgeClass}`}>
            {statusInfo.label}
          </span>
        </div>

        <p className="text-[11px] leading-5 text-[#A6ABB3]">
          {layer.message ??
            (layer.status === 'AVAILABLE'
              ? `منبع: ${layer.source ?? 'TSETMC'}`
              : 'داده معتبر کافی برای این لایه دریافت نشده است.')}
        </p>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-[#A6ABB3]/80">
          <span>منبع: {layer.source ?? 'متصل نیست'}</span>
          {layer.confidence && <span>اطمینان: {layer.confidence}</span>}
        </div>

        {layer.missing_requirements && layer.missing_requirements.length > 0 && (
          <div className="rounded-lg bg-[#252930]/80 px-2.5 py-1.5 text-[10px] text-[#A6ABB3] space-y-0.5">
            <div className="font-semibold text-[#F5F5F5]/90">داده‌های موردنیاز:</div>
            <ul className="space-y-0.5">
              {layer.missing_requirements.slice(0, 3).map((req, idx) => (
                <li key={idx}>• {req}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {(layer.next_action || onActionClick) && (
        <div
          className={`rounded-lg px-2.5 py-2 text-[10px] leading-4 border ${
            isInsufficient
              ? 'bg-[#EA5455]/10 text-[#F5F5F5] border-[#EA5455]/25'
              : isPartial
                ? 'bg-[#FF8A00]/10 text-[#F5F5F5] border-[#FF8A00]/25'
                : 'bg-white/[0.03] text-[#A6ABB3] border-white/5'
          }`}
        >
          <span className="font-bold text-[#FF8A00]">راهنمای اقدام بعدی: </span>
          <span>{layer.next_action}</span>
          {onActionClick && actionLabel && (
            <button
              type="button"
              onClick={onActionClick}
              className="mt-1.5 inline-flex items-center gap-1 rounded-md bg-[#FF8A00] px-2 py-1 text-[10px] font-bold text-black hover:bg-[#ff9b26]"
            >
              <span>{actionLabel}</span>
              <ArrowUpRight className="h-3 w-3" />
            </button>
          )}
        </div>
      )}
    </div>
  );
};
