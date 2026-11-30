import React, { useMemo, useState } from 'react';
import type { Candle, KeyLevel } from '../types';

interface LiveCandleChartProps {
  candles: Candle[];
  keyLevels: KeyLevel[];
  spotPrice: number;
  ema20: number;
  ema50: number;
  timeframe: '15m' | '5m';
}

export const LiveCandleChart: React.FC<LiveCandleChartProps> = ({
  candles,
  keyLevels,
  spotPrice,
  ema20,
  ema50,
  timeframe,
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const visible = useMemo(() => candles.slice(-45), [candles]);

  const metrics = useMemo(() => {
    if (visible.length === 0) return null;
    const highs = visible.map((c) => c.high);
    const lows = visible.map((c) => c.low);
    const rawMax = Math.max(...highs, spotPrice);
    const rawMin = Math.min(...lows, spotPrice);
    const pad = Math.max((rawMax - rawMin) * 0.12, 1.5);
    const maxPrice = rawMax + pad;
    const minPrice = rawMin - pad;
    const maxDelta = Math.max(
      1,
      ...visible.map((c) => Math.abs(c.deltaProxy ?? 0))
    );

    return { maxPrice, minPrice, maxDelta };
  }, [visible, spotPrice]);

  if (!metrics || visible.length === 0) {
    return (
      <div className="h-[340px] flex items-center justify-center text-sm text-slate-400 border border-[#1E2636] rounded-lg bg-[#0E131D]">
        Loading live XAUUSD {timeframe.toUpperCase()} price action...
      </div>
    );
  }

  const width = 880;
  const height = 340;
  const priceHeight = 250;
  const deltaTop = 270;
  const deltaHeight = 52;
  const padLeft = 14;
  const padRight = 76;
  const plotW = width - padLeft - padRight;
  const step = plotW / visible.length;
  const candleW = Math.max(4, Math.min(11, step * 0.64));

  const yForPrice = (p: number) => {
    const ratio = (metrics.maxPrice - p) / (metrics.maxPrice - metrics.minPrice);
    return 14 + ratio * (priceHeight - 24);
  };

  // Compute running EMA20 series for polyline
  const ema20Points: string[] = [];
  let runningEma = visible[0].close;
  const k20 = 2 / 21;
  visible.forEach((c, idx) => {
    runningEma = idx === 0 ? c.close : c.close * k20 + runningEma * (1 - k20);
    const x = padLeft + idx * step + step / 2;
    ema20Points.push(`${x.toFixed(1)},${yForPrice(runningEma).toFixed(1)}`);
  });

  const hovered = hoverIdx !== null ? visible[hoverIdx] : visible[visible.length - 1];
  const spotY = yForPrice(spotPrice);

  // Filter key levels inside or near visible range
  const nearbyLevels = keyLevels.filter(
    (l) => l.price >= metrics.minPrice && l.price <= metrics.maxPrice
  );

  // Price grid ticks
  const gridTicks = 5;
  const ticks = Array.from({ length: gridTicks }, (_, i) => {
    const p =
      metrics.minPrice +
      ((metrics.maxPrice - metrics.minPrice) * i) / (gridTicks - 1);
    return Number(p.toFixed(2));
  });

  return (
    <div className="w-full rounded-lg border border-[#1E2636] bg-[#0E131D] p-3">
      {/* OHLC Readout Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-2 mb-2 border-b border-[#1E2636] text-xs font-mono">
        <div className="flex items-center gap-3 text-slate-300">
          <span className="font-semibold text-amber-400">
            XAUUSD · {timeframe.toUpperCase()}
          </span>
          <span>O {hovered.open.toFixed(2)}</span>
          <span>H {hovered.high.toFixed(2)}</span>
          <span>L {hovered.low.toFixed(2)}</span>
          <span
            className={
              hovered.close >= hovered.open
                ? 'text-emerald-400'
                : 'text-rose-400'
            }
          >
            C {hovered.close.toFixed(2)}
          </span>
        </div>
        <div className="flex items-center gap-4 text-slate-400">
          <span>EMA20 {ema20.toFixed(2)}</span>
          <span>EMA50 {ema50.toFixed(2)}</span>
          {hovered.deltaProxy !== undefined && (
            <span
              className={
                hovered.deltaProxy >= 0 ? 'text-emerald-400' : 'text-rose-400'
              }
            >
              Delta {hovered.deltaProxy >= 0 ? '+' : ''}
              {hovered.deltaProxy.toFixed(1)}
            </span>
          )}
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto select-none"
        onMouseLeave={() => setHoverIdx(null)}
      >
        {/* Horizontal price grid */}
        {ticks.map((t) => {
          const y = yForPrice(t);
          return (
            <g key={t}>
              <line
                x1={padLeft}
                x2={width - padRight}
                y1={y}
                y2={y}
                stroke="#182030"
                strokeWidth="1"
              />
              <text
                x={width - padRight + 8}
                y={y + 3}
                fill="#64748B"
                fontSize="10"
                fontFamily="JetBrains Mono, monospace"
              >
                {t.toFixed(2)}
              </text>
            </g>
          );
        })}

        {/* Auto-detected Key M15 SNR / Liquidity Levels */}
        {nearbyLevels.map((lvl, i) => {
          const y = yForPrice(lvl.price);
          const isRes =
            lvl.type === 'resistance' || lvl.type === 'session_high';
          const color = isRes ? '#F43F5E' : '#10B981';
          return (
            <g key={`${lvl.label}-${i}`}>
              <line
                x1={padLeft}
                x2={width - padRight}
                y1={y}
                y2={y}
                stroke={color}
                strokeWidth="1"
                strokeDasharray="4 4"
                opacity="0.65"
              />
              <text
                x={padLeft + 4}
                y={y - 4}
                fill={color}
                fontSize="9"
                fontFamily="JetBrains Mono, monospace"
                opacity="0.9"
              >
                {lvl.label} ({lvl.price.toFixed(2)})
              </text>
            </g>
          );
        })}

        {/* EMA20 curve */}
        <polyline
          fill="none"
          stroke="#F59E0B"
          strokeWidth="1.4"
          opacity="0.85"
          points={ema20Points.join(' ')}
        />

        {/* Candles */}
        {visible.map((c, idx) => {
          const xCenter = padLeft + idx * step + step / 2;
          const bull = c.close >= c.open;
          const color = bull ? '#16A34A' : '#DC2626';
          const yHigh = yForPrice(c.high);
          const yLow = yForPrice(c.low);
          const yOpen = yForPrice(c.open);
          const yClose = yForPrice(c.close);
          const bodyTop = Math.min(yOpen, yClose);
          const bodyH = Math.max(1.5, Math.abs(yClose - yOpen));

          return (
            <g
              key={c.time}
              onMouseEnter={() => setHoverIdx(idx)}
              className="cursor-crosshair"
            >
              {/* Invisible hover strip */}
              <rect
                x={padLeft + idx * step}
                y={0}
                width={step}
                height={height}
                fill={hoverIdx === idx ? 'rgba(255,255,255,0.03)' : 'transparent'}
              />
              <line
                x1={xCenter}
                x2={xCenter}
                y1={yHigh}
                y2={yLow}
                stroke={color}
                strokeWidth="1.2"
              />
              <rect
                x={xCenter - candleW / 2}
                y={bodyTop}
                width={candleW}
                height={bodyH}
                fill={color}
                rx="0.8"
              />
            </g>
          );
        })}

        {/* Current Live Spot Price Line */}
        <line
          x1={padLeft}
          x2={width - padRight}
          y1={spotY}
          y2={spotY}
          stroke="#FBBF24"
          strokeWidth="1"
          strokeDasharray="2 2"
        />
        <rect
          x={width - padRight + 2}
          y={spotY - 9}
          width={68}
          height={18}
          rx="3"
          fill="#D97706"
        />
        <text
          x={width - padRight + 36}
          y={spotY + 3.5}
          textAnchor="middle"
          fill="#0B0E14"
          fontSize="10"
          fontWeight="700"
          fontFamily="JetBrains Mono, monospace"
        >
          {spotPrice.toFixed(2)}
        </text>

        {/* Sub-pane: Orderflow Delta Proxy */}
        <line
          x1={padLeft}
          x2={width - padRight}
          y1={deltaTop + deltaHeight / 2}
          y2={deltaTop + deltaHeight / 2}
          stroke="#1E2636"
          strokeWidth="1"
        />
        <text
          x={padLeft}
          y={deltaTop - 4}
          fill="#64748B"
          fontSize="9"
          fontFamily="JetBrains Mono, monospace"
        >
          Orderflow Aggression Proxy (5m Net Taker Delta)
        </text>
        {visible.map((c, idx) => {
          const delta = c.deltaProxy ?? 0;
          if (delta === 0) return null;
          const xCenter = padLeft + idx * step + step / 2;
          const barH = Math.max(
            2,
            (Math.abs(delta) / metrics.maxDelta) * (deltaHeight / 2 - 2)
          );
          const midY = deltaTop + deltaHeight / 2;
          const y = delta >= 0 ? midY - barH : midY;
          return (
            <rect
              key={`delta-${c.time}`}
              x={xCenter - candleW / 2}
              y={y}
              width={candleW}
              height={barH}
              fill={delta >= 0 ? '#16A34A' : '#DC2626'}
              opacity="0.75"
              rx="0.8"
            />
          );
        })}
      </svg>
    </div>
  );
};
