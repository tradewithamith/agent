import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Ban,
  CheckCircle2,
  Clock,
  ShieldAlert,
  Trash2,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import type {
  LanguageMode,
  PlatformTelemetryState,
  RiskProfile,
  SetupAnalysisResult,
} from '../types';
import { COPY } from '../i18n/copy';

interface VerdictPanelProps {
  language: LanguageMode;
  liveSpotPrice: number | null;
  result: SetupAnalysisResult | null;
  analyzing: boolean;
  error: string | null;
  riskProfile: RiskProfile;
  platformState: PlatformTelemetryState;
  isAccountLocked: boolean;
  lockReason: string | null;
  cooldownRemainingSec: number;
  onDeleteLevel: (id: string) => void;
  onLogDecision: (entry: {
    verdict: SetupAnalysisResult['verdict'];
    side: 'BUY' | 'SELL' | 'SKIPPED';
    entryPrice: string;
    exitPrice: string;
    lotSize: number;
    note: string;
  }) => void;
}

function playSoftChime(kind: 'signal' | 'alert') {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = kind === 'signal' ? 880 : 660;
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.26);
  } catch {
    // ignore audio restrictions
  }
}

export const VerdictPanel: React.FC<VerdictPanelProps> = ({
  language,
  liveSpotPrice,
  result,
  analyzing,
  error,
  riskProfile,
  platformState,
  isAccountLocked,
  lockReason,
  cooldownRemainingSec,
  onDeleteLevel,
  onLogDecision,
}) => {
  const t = COPY[language];

  const [calcEntry, setCalcEntry] = useState<string>('');
  const [calcSl, setCalcSl] = useState<string>('');
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const lastVerdictTimestampRef = useRef<string | null>(null);

  useEffect(() => {
    if (result?.executionPlan.entryPriceNumeric) {
      setCalcEntry(result.executionPlan.entryPriceNumeric.toFixed(2));
    }
    if (result?.executionPlan.invalidationExitPrice) {
      setCalcSl(result.executionPlan.invalidationExitPrice.toFixed(2));
    }
    if (
      soundEnabled &&
      result &&
      result.analyzedAt !== lastVerdictTimestampRef.current &&
      (result.verdict === 'ENTER_BUY' || result.verdict === 'ENTER_SELL')
    ) {
      lastVerdictTimestampRef.current = result.analyzedAt;
      playSoftChime('signal');
    }
  }, [result, soundEnabled]);

  const entryNum = parseFloat(calcEntry);
  const slNum = parseFloat(calcSl);
  const slDistance =
    !isNaN(entryNum) && !isNaN(slNum) ? Math.abs(entryNum - slNum) : 0;
  const maxRiskUsd = (riskProfile.accountBalance * riskProfile.riskPercent) / 100;
  const rawLots = slDistance > 0.2 ? maxRiskUsd / (slDistance * 100) : 0;
  const safeLots = Math.max(0.01, Math.floor(rawLots * 100) / 100);

  const liveDistanceToEntry = useMemo(() => {
    if (!liveSpotPrice || !result?.executionPlan.entryPriceNumeric) return null;
    const diff = liveSpotPrice - result.executionPlan.entryPriceNumeric;
    const abs = Math.abs(diff);
    return {
      abs,
      label:
        abs <= 0.6
          ? 'AT ENTRY PRICE NOW'
          : diff > 0
          ? `$${abs.toFixed(2)} above entry`
          : `$${abs.toFixed(2)} below entry`,
    };
  }, [liveSpotPrice, result]);

  const sortedSyncedLevels = useMemo(() => {
    const levels = platformState.syncedLevels ?? [];
    if (!liveSpotPrice) return levels;
    return [...levels].sort(
      (a, b) =>
        Math.abs(a.price - liveSpotPrice) - Math.abs(b.price - liveSpotPrice)
    );
  }, [platformState.syncedLevels, liveSpotPrice]);

  const verdictStyle = (verdict: SetupAnalysisResult['verdict']) => {
    switch (verdict) {
      case 'ENTER_BUY':
        return {
          bg: 'bg-emerald-500/12 border-emerald-500/40',
          text: 'text-emerald-400',
          badge: 'BUY ENTRY VALID',
          Icon: ArrowUpRight,
        };
      case 'ENTER_SELL':
        return {
          bg: 'bg-rose-500/12 border-rose-500/40',
          text: 'text-rose-400',
          badge: 'SELL ENTRY VALID',
          Icon: ArrowDownRight,
        };
      case 'WAIT':
        return {
          bg: 'bg-amber-500/12 border-amber-500/40',
          text: 'text-amber-300',
          badge: 'NO ENTRY YET — WAIT',
          Icon: Clock,
        };
      default:
        return {
          bg: 'bg-rose-600/15 border-rose-500/50',
          text: 'text-rose-300',
          badge: 'NO TRADE — STAY OUT',
          Icon: Ban,
        };
    }
  };

  return (
    <section className="rounded-xl border border-[#1E2636] bg-[#121722] p-5 flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#1E2636]">
        <h2 className="text-base font-semibold text-slate-100">
          02. Live Entry & Key-Level Verdict
        </h2>
        <div className="flex items-center gap-3">
          {result && (
            <span className="text-xs font-mono text-slate-400 tabular-nums">
              Confluence {result.confluenceScore}/100 ·{' '}
              {new Date(result.analyzedAt).toLocaleTimeString()}
            </span>
          )}
          <button
            type="button"
            onClick={() => setSoundEnabled((v) => !v)}
            aria-label="Toggle alert sound"
            className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded border transition-colors ${
              soundEnabled
                ? 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                : 'border-[#283247] text-slate-400'
            }`}
          >
            {soundEnabled ? (
              <Volume2 className="w-3.5 h-3.5" />
            ) : (
              <VolumeX className="w-3.5 h-3.5" />
            )}
            <span>{soundEnabled ? 'Alerts On' : 'Muted'}</span>
          </button>
        </div>
      </div>

      {/* Account Guard Lock Alert */}
      {isAccountLocked && (
        <div className="rounded-lg border border-rose-500/50 bg-rose-500/12 p-3.5 flex items-start gap-3">
          <ShieldAlert className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
          <div className="text-xs space-y-1">
            <div className="font-semibold text-rose-300">
              {t.accountLockedTitle}
            </div>
            <p className="text-rose-200/90">{lockReason}</p>
            {cooldownRemainingSec > 0 && (
              <p className="font-mono text-rose-300 tabular-nums">
                Cooldown remaining: {Math.floor(cooldownRemainingSec / 60)}m{' '}
                {String(cooldownRemainingSec % 60).padStart(2, '0')}s
              </p>
            )}
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-4 text-xs text-rose-300">
          {error}
        </div>
      )}

      {analyzing && !result && (
        <div className="space-y-3 py-6">
          <div className="h-16 rounded-lg bg-[#1A2130] animate-pulse" />
          <div className="grid grid-cols-3 gap-3">
            <div className="h-24 rounded-lg bg-[#1A2130] animate-pulse" />
            <div className="h-24 rounded-lg bg-[#1A2130] animate-pulse" />
            <div className="h-24 rounded-lg bg-[#1A2130] animate-pulse" />
          </div>
        </div>
      )}

      {!analyzing && !result && !error && (
        <div className="py-10 px-4 text-center flex flex-col items-center justify-center border border-dashed border-[#283247] rounded-lg bg-[#0E131D]">
          <ShieldAlert className="w-8 h-8 text-amber-400 mb-3" />
          <h3 className="text-sm font-semibold text-slate-200 mb-1.5">
            {t.verdictEmptyTitle}
          </h3>
          <p className="text-xs text-slate-400 max-w-md leading-relaxed">
            {t.verdictEmptyDesc}
          </p>
        </div>
      )}

      {result && (
        <div className="space-y-4">
          {/* Primary Verdict Banner */}
          {(() => {
            const style = verdictStyle(result.verdict);
            const Icon = style.Icon;
            return (
              <div className={`rounded-lg border p-4 ${style.bg}`}>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <div className="flex items-center gap-2">
                    <Icon className={`w-5 h-5 ${style.text}`} />
                    <span className={`text-sm font-bold tracking-wide ${style.text}`}>
                      {style.badge}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 text-xs font-mono text-slate-300 tabular-nums">
                    {analyzing && (
                      <span className="text-amber-300">Updating live...</span>
                    )}
                    <span>R:R {result.executionPlan.riskRewardRatio}</span>
                  </div>
                </div>
                <p className="text-sm font-semibold text-slate-100">
                  {result.verdictHeadline}
                </p>
                <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">
                  {result.plainActionSummary}
                </p>
              </div>
            );
          })()}

          {result.impulseGuardWarning && (
            <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <p className="text-xs text-amber-200 leading-relaxed">
                {result.impulseGuardWarning}
              </p>
            </div>
          )}

          {/* 3-Column Execution Blueprint */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="rounded-lg border border-[#1E2636] bg-[#0E131D] p-3.5">
              <div className="text-xs text-slate-400 mb-1">{t.entryZoneTitle}</div>
              <div className="text-base font-mono font-semibold text-emerald-400 tabular-nums">
                {result.executionPlan.entryZone}
              </div>
              {liveDistanceToEntry && (
                <div
                  className={`text-[11px] font-mono mt-1.5 tabular-nums ${
                    liveDistanceToEntry.abs <= 0.6
                      ? 'text-emerald-300 font-semibold'
                      : 'text-slate-400'
                  }`}
                >
                  Live: {liveDistanceToEntry.label}
                </div>
              )}
            </div>

            <div className="rounded-lg border border-rose-500/30 bg-[#0E131D] p-3.5">
              <div className="text-xs text-rose-300 mb-1">{t.exitZoneTitle}</div>
              <div className="text-base font-mono font-semibold text-rose-400 tabular-nums">
                {result.executionPlan.invalidationExitPrice !== null
                  ? `$${result.executionPlan.invalidationExitPrice.toFixed(2)}`
                  : 'Structure Break'}
              </div>
              <p className="text-[11px] text-slate-300 mt-1.5 leading-snug">
                {result.executionPlan.invalidationRule}
              </p>
            </div>

            <div className="rounded-lg border border-[#1E2636] bg-[#0E131D] p-3.5">
              <div className="text-xs text-slate-400 mb-1">{t.targetsTitle}</div>
              <div className="text-sm font-mono font-semibold text-slate-100 tabular-nums">
                TP1: {result.executionPlan.tp1}
              </div>
              <div className="text-xs font-mono text-slate-400 tabular-nums mt-0.5">
                TP2: {result.executionPlan.tp2}
              </div>
            </div>
          </div>

          {/* Early Orderflow Exit Trigger */}
          <div className="rounded-lg border border-[#1E2636] bg-[#0E131D] p-3.5">
            <div className="text-xs font-medium text-amber-300 mb-1">
              {t.earlyCutLabel}
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              {result.executionPlan.earlyCutOrderflowSignal}
            </p>
          </div>

          {/* Safe Position Size Calculator */}
          <div className="rounded-lg border border-[#1E2636] bg-[#0E131D] p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <span className="text-xs font-semibold text-slate-200">
                {t.lotCalcTitle}
              </span>
              <span className="text-xs font-mono text-slate-400 tabular-nums">
                Balance ${riskProfile.accountBalance.toLocaleString()} · Risk{' '}
                {riskProfile.riskPercent}% (${maxRiskUsd.toFixed(2)})
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2.5 items-end">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  Entry Price
                </label>
                <input
                  type="number"
                  step="0.1"
                  value={calcEntry}
                  onChange={(e) => setCalcEntry(e.target.value)}
                  placeholder="3650.00"
                  className="w-full px-2.5 py-1.5 text-xs font-mono rounded bg-[#121722] border border-[#283247] text-slate-100 tabular-nums focus:outline-none focus:border-amber-500/60"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  Cut-Loss (SL)
                </label>
                <input
                  type="number"
                  step="0.1"
                  value={calcSl}
                  onChange={(e) => setCalcSl(e.target.value)}
                  placeholder="3645.50"
                  className="w-full px-2.5 py-1.5 text-xs font-mono rounded bg-[#121722] border border-[#283247] text-slate-100 tabular-nums focus:outline-none focus:border-amber-500/60"
                />
              </div>
              <div className="rounded bg-[#161D2B] border border-[#283247] px-3 py-1.5 text-right">
                <div className="text-[11px] text-slate-400">Max Safe Lot</div>
                <div className="text-sm font-mono font-bold text-amber-400 tabular-nums">
                  {slDistance > 0.2 ? `${safeLots.toFixed(2)} lots` : '—'}
                </div>
              </div>
            </div>
            {slDistance > 0.2 && (
              <p className="text-[11px] font-mono text-slate-400 mt-2 tabular-nums">
                SL Distance: ${slDistance.toFixed(2)} ({Math.round(slDistance * 10)} pips) · Risk: ${(safeLots * slDistance * 100).toFixed(2)}
              </p>
            )}
          </div>

          {/* M15 vs M5 Alignment */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="rounded-lg border border-[#1E2636] bg-[#0E131D] p-3.5">
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="text-xs font-semibold text-slate-200">
                  {t.m15ContextTitle}
                </span>
                <span
                  className={`text-xs font-mono font-semibold ${
                    result.m15Context.direction === 'BULLISH'
                      ? 'text-emerald-400'
                      : result.m15Context.direction === 'BEARISH'
                      ? 'text-rose-400'
                      : 'text-amber-300'
                  }`}
                >
                  {result.m15Context.direction}
                </span>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                {result.m15Context.summary}
              </p>
            </div>

            <div className="rounded-lg border border-[#1E2636] bg-[#0E131D] p-3.5">
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="text-xs font-semibold text-slate-200">
                  {t.m5TriggerTitle}
                </span>
                <span
                  className={`text-xs font-mono font-semibold ${
                    result.m5Trigger.ready
                      ? 'text-emerald-400'
                      : 'text-amber-300'
                  }`}
                >
                  {result.m5Trigger.ready ? 'TRIGGER READY' : 'NOT READY'}
                </span>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                {result.m5Trigger.summary}
              </p>
            </div>
          </div>

          {/* Platform Readings + Checklist */}
          <div className="rounded-lg border border-[#1E2636] bg-[#0E131D] p-3.5 space-y-2">
            <div className="text-xs font-semibold text-slate-200">
              {t.platformReadTitle}
            </div>
            <div className="text-xs text-slate-300 space-y-1.5">
              <div>
                <span className="text-slate-400">Malaysian SNR: </span>
                {result.chartReadings.malaysianSnr}
              </div>
              <div>
                <span className="text-slate-400">Trendline & Fib: </span>
                {result.chartReadings.trendlineAndFib}
              </div>
              <div>
                <span className="text-slate-400">Orderflow / CVD: </span>
                {result.chartReadings.orderflowFootprint}
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-[#1E2636] bg-[#0E131D] p-3.5">
            <div className="text-xs font-semibold text-slate-200 mb-2">
              {t.checklistTitle}
            </div>
            <div className="divide-y divide-[#1E2636]">
              {result.checklist.map((item, idx) => (
                <div
                  key={idx}
                  className="py-2 first:pt-0 last:pb-0 flex items-start justify-between gap-3 text-xs"
                >
                  <div className="flex items-start gap-2">
                    {item.status === 'PASS' ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    ) : item.status === 'WARN' ? (
                      <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    ) : (
                      <XCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                    )}
                    <div>
                      <div className="font-medium text-slate-200">
                        {item.label}
                      </div>
                      <div className="text-slate-400 mt-0.5">{item.detail}</div>
                    </div>
                  </div>
                  <span
                    className={`font-mono text-[11px] font-semibold shrink-0 ${
                      item.status === 'PASS'
                        ? 'text-emerald-400'
                        : item.status === 'WARN'
                        ? 'text-amber-300'
                        : 'text-rose-400'
                    }`}
                  >
                    {item.status}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() =>
                onLogDecision({
                  verdict: result.verdict,
                  side: 'SKIPPED',
                  entryPrice: result.executionPlan.entryZone,
                  exitPrice: result.executionPlan.invalidationExitPrice?.toString() ?? '—',
                  lotSize: 0,
                  note: 'Skipped impulsive / unconfirmed setup per Guard',
                })
              }
              className="px-3 py-2 text-xs font-medium rounded-lg border border-[#283247] text-slate-300 hover:bg-[#1A2233] transition-colors whitespace-nowrap"
            >
              Log as Skipped (Saved Risk)
            </button>
            <button
              type="button"
              disabled={isAccountLocked}
              onClick={() =>
                onLogDecision({
                  verdict: result.verdict,
                  side: result.verdict === 'ENTER_SELL' ? 'SELL' : 'BUY',
                  entryPrice: calcEntry || result.executionPlan.entryZone,
                  exitPrice:
                    calcSl ||
                    result.executionPlan.invalidationExitPrice?.toString() ||
                    '—',
                  lotSize: slDistance > 0.2 ? safeLots : 0.01,
                  note: result.verdictHeadline,
                })
              }
              className="px-3 py-2 text-xs font-medium rounded-lg bg-[#1E293B] border border-amber-500/40 text-amber-300 hover:bg-[#27354D] disabled:opacity-40 transition-colors whitespace-nowrap"
            >
              Log Executed Trade
            </button>
          </div>
        </div>
      )}

      {/* Synced Platform Key Levels Live Proximity Radar */}
      {sortedSyncedLevels.length > 0 && (
        <div className="rounded-lg border border-[#1E2636] bg-[#0E131D] overflow-hidden">
          <div className="px-3.5 py-2.5 border-b border-[#1E2636] flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-200">
              {t.syncedLevelsTitle}
            </span>
            <span className="font-mono text-slate-400 tabular-nums">
              {platformState.connectionMethod.replace(/_/g, ' ')}
            </span>
          </div>
          <div className="divide-y divide-[#1E2636] text-xs">
            {sortedSyncedLevels.map((lvl) => {
              const dist =
                liveSpotPrice !== null ? Math.abs(lvl.price - liveSpotPrice) : null;
              const proximity =
                dist === null
                  ? 'SYNCED'
                  : dist <= 1.0
                  ? 'AT LEVEL'
                  : dist <= 2.5
                  ? 'NEAR'
                  : 'WATCHING';

              return (
                <div
                  key={lvl.id}
                  className="px-3.5 py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className={`font-mono font-bold tabular-nums ${
                          lvl.type === 'BUY_ZONE'
                            ? 'text-emerald-400'
                            : 'text-rose-400'
                        }`}
                      >
                        ${lvl.price.toFixed(2)}
                      </span>
                      <span className="font-medium text-slate-200 truncate">
                        {lvl.label}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5 truncate">
                      {lvl.timeframe} · {lvl.source.replace(/_/g, ' ')} ·{' '}
                      {lvl.recommendedAction}
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <div className="text-right font-mono tabular-nums">
                      <div
                        className={`text-[11px] font-semibold ${
                          proximity === 'AT LEVEL'
                            ? 'text-amber-300'
                            : proximity === 'NEAR'
                            ? 'text-emerald-300'
                            : 'text-slate-400'
                        }`}
                      >
                        {proximity}
                      </div>
                      {dist !== null && (
                        <div className="text-[11px] text-slate-500">
                          ${dist.toFixed(2)} away
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteLevel(lvl.id)}
                      aria-label="Remove level"
                      className="text-slate-500 hover:text-rose-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
};
