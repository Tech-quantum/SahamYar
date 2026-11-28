import React, { useMemo, useState } from 'react';
import { formatAmount, formatJalaliFromYYYYMMDD } from '../services/api';

export interface ChartPoint {
  date: number;
  value: number;
  high?: number | null;
  low?: number | null;
  volume?: number | null;
  sma20?: number | null;
  sma50?: number | null;
}

interface PriceChartProps {
  title: string;
  unit?: string;
  points: ChartPoint[];
  showMovingAverages?: boolean;
}

const RANGES = [
  { days: 7, label: '۱ هفته' },
  { days: 30, label: '۱ ماه' },
  { days: 90, label: '۳ ماه' },
  { days: 180, label: '۶ ماه' },
  { days: 365, label: '۱ سال' },
];

export const PriceChart: React.FC<PriceChartProps> = ({
  title,
  unit = 'ریال',
  points,
  showMovingAverages = false,
}) => {
  const [range, setRange] = useState<number>(30);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [showSma, setShowSma] = useState<boolean>(showMovingAverages);

  const visiblePoints = useMemo(() => {
    const valid = points.filter((p) => Number.isFinite(p.value) && p.value > 0);
    return valid.slice(-range);
  }, [points, range]);

  const activeIdx =
    hoverIdx !== null && hoverIdx >= 0 && hoverIdx < visiblePoints.length
      ? hoverIdx
      : Math.max(0, visiblePoints.length - 1);

  const activePoint = visiblePoints[activeIdx] ?? null;

  const geometry = useMemo(() => {
    if (visiblePoints.length < 2) return null;
    const width = 760;
    const height = 240;
    const padL = 16;
    const padR = 16;
    const padT = 18;
    const padB = 26;
    const plotW = width - padL - padR;
    const plotH = height - padT - padB;

    const allVals: number[] = [];
    for (const p of visiblePoints) {
      allVals.push(p.value);
      if (showSma && p.sma20) allVals.push(p.sma20);
      if (showSma && p.sma50) allVals.push(p.sma50);
    }

    const minRaw = Math.min(...allVals);
    const maxRaw = Math.max(...allVals);
    const spread = Math.max(maxRaw - minRaw, maxRaw * 0.02, 1);
    const minVal = minRaw - spread * 0.08;
    const maxVal = maxRaw + spread * 0.08;

    const xAt = (i: number) => padL + (plotW * i) / (visiblePoints.length - 1);
    const yAt = (v: number) => padT + plotH - ((v - minVal) / (maxVal - minVal)) * plotH;

    const linePath = visiblePoints
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xAt(i).toFixed(2)} ${yAt(p.value).toFixed(2)}`)
      .join(' ');

    const areaPath = `${linePath} L ${xAt(visiblePoints.length - 1).toFixed(2)} ${(
      padT + plotH
    ).toFixed(2)} L ${xAt(0).toFixed(2)} ${(padT + plotH).toFixed(2)} Z`;

    const buildOptionalPath = (getter: (p: ChartPoint) => number | null | undefined) => {
      let path = '';
      let started = false;
      visiblePoints.forEach((p, i) => {
        const val = getter(p);
        if (val === null || val === undefined || !Number.isFinite(val)) {
          started = false;
          return;
        }
        path += `${started ? 'L' : 'M'} ${xAt(i).toFixed(2)} ${yAt(val).toFixed(2)} `;
        started = true;
      });
      return path.trim();
    };

    const sma20Path = showSma ? buildOptionalPath((p) => p.sma20) : '';
    const sma50Path = showSma ? buildOptionalPath((p) => p.sma50) : '';

    const gridLines = [0, 0.25, 0.5, 0.75, 1].map((t) => ({
      y: padT + plotH * t,
      val: maxVal - (maxVal - minVal) * t,
    }));

    return {
      width,
      height,
      padL,
      padR,
      padT,
      padB,
      plotW,
      plotH,
      xAt,
      yAt,
      linePath,
      areaPath,
      sma20Path,
      sma50Path,
      gridLines,
    };
  }, [visiblePoints, showSma]);

  const handlePointer = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!geometry || visiblePoints.length < 2) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * geometry.width;
    const clamped = Math.max(geometry.padL, Math.min(geometry.width - geometry.padR, relX));
    const ratio = (clamped - geometry.padL) / geometry.plotW;
    const idx = Math.round(ratio * (visiblePoints.length - 1));
    setHoverIdx(Math.max(0, Math.min(visiblePoints.length - 1, idx)));
  };

  return (
    <div className="rounded-2xl bg-[#252930] p-4 sm:p-5 border border-white/5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-[#F5F5F5]">{title}</h3>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-xl sm:text-2xl font-bold text-[#FF8A00]">
              {activePoint ? formatAmount(activePoint.value, unit === 'واحد' ? 2 : 0) : '—'}
            </span>
            {unit && <span className="text-xs text-[#A6ABB3]">{unit}</span>}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-[#A6ABB3]">
            <span>{activePoint ? formatJalaliFromYYYYMMDD(activePoint.date) : '—'}</span>
            {activePoint?.high != null && activePoint?.low != null && (
              <span>
                بازه: {formatAmount(activePoint.low)} تا {formatAmount(activePoint.high)}
              </span>
            )}
            {activePoint?.volume != null && (
              <span>حجم: {formatAmount(activePoint.volume)}</span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {showMovingAverages && (
            <button
              type="button"
              onClick={() => setShowSma((s) => !s)}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                showSma
                  ? 'bg-[#38BDF8]/20 text-[#38BDF8] border border-[#38BDF8]/40'
                  : 'bg-[#17191D] text-[#A6ABB3] border border-white/10 hover:text-white'
              }`}
            >
              SMA 20/50
            </button>
          )}
          {RANGES.map((r) => (
            <button
              key={r.days}
              type="button"
              onClick={() => {
                setRange(r.days);
                setHoverIdx(null);
              }}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                range === r.days
                  ? 'bg-[#FF8A00] text-black font-semibold'
                  : 'bg-[#17191D] text-[#A6ABB3] hover:text-white'
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {showSma && showMovingAverages && (
        <div className="mt-2.5 flex items-center gap-4 text-[11px] text-[#A6ABB3]">
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-2 w-2 rounded-full bg-[#FF8A00]" />
            قیمت پایانی
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-2 w-2 rounded-full bg-[#38BDF8]" />
            SMA 20
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-2 w-2 rounded-full bg-[#A855F7]" />
            SMA 50
          </span>
        </div>
      )}

      <div className="mt-4">
        {!geometry ? (
          <div className="flex h-48 items-center justify-center rounded-xl bg-[#17191D]/60 text-xs text-[#A6ABB3]">
            برای رسم نمودار، داده معتبر کافی در این بازه موجود نیست.
          </div>
        ) : (
          <svg
            viewBox={`0 0 ${geometry.width} ${geometry.height}`}
            className="h-56 w-full cursor-crosshair select-none"
            onMouseMove={handlePointer}
            onMouseLeave={() => setHoverIdx(null)}
          >
            <defs>
              <linearGradient id="sahamyarAreaGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#FF8A00" stopOpacity="0.28" />
                <stop offset="100%" stopColor="#FF8A00" stopOpacity="0.0" />
              </linearGradient>
            </defs>

            {geometry.gridLines.map((g, idx) => (
              <g key={idx}>
                <line
                  x1={geometry.padL}
                  x2={geometry.width - geometry.padR}
                  y1={g.y}
                  y2={g.y}
                  stroke="#363B44"
                  strokeDasharray="3 3"
                  strokeWidth="1"
                />
                <text
                  x={geometry.padL + 4}
                  y={g.y - 4}
                  fill="#8B929E"
                  fontSize="10"
                  textAnchor="start"
                >
                  {formatAmount(g.val, 0)}
                </text>
              </g>
            ))}

            <path d={geometry.areaPath} fill="url(#sahamyarAreaGrad)" />
            <path
              d={geometry.linePath}
              fill="none"
              stroke="#FF8A00"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {geometry.sma20Path && (
              <path
                d={geometry.sma20Path}
                fill="none"
                stroke="#38BDF8"
                strokeWidth="1.6"
                strokeDasharray="4 2"
              />
            )}
            {geometry.sma50Path && (
              <path
                d={geometry.sma50Path}
                fill="none"
                stroke="#A855F7"
                strokeWidth="1.6"
                strokeDasharray="4 2"
              />
            )}

            {activePoint && (
              <g>
                <line
                  x1={geometry.xAt(activeIdx)}
                  x2={geometry.xAt(activeIdx)}
                  y1={geometry.padT}
                  y2={geometry.padT + geometry.plotH}
                  stroke="#A6ABB3"
                  strokeOpacity="0.45"
                  strokeWidth="1"
                />
                <circle
                  cx={geometry.xAt(activeIdx)}
                  cy={geometry.yAt(activePoint.value)}
                  r="5.5"
                  fill="#FF8A00"
                />
                <circle
                  cx={geometry.xAt(activeIdx)}
                  cy={geometry.yAt(activePoint.value)}
                  r="2.5"
                  fill="#FFFFFF"
                />
              </g>
            )}
          </svg>
        )}
      </div>
    </div>
  );
};
