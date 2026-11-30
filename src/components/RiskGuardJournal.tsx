import React, { useState } from 'react';
import { ShieldCheck, Timer, Trash2 } from 'lucide-react';
import type { JournalEntry, LanguageMode, RiskProfile } from '../types';

interface RiskGuardJournalProps {
  language: LanguageMode;
  riskProfile: RiskProfile;
  onUpdateRiskProfile: (next: RiskProfile) => void;
  journal: JournalEntry[];
  onAddJournalEntry: (entry: Omit<JournalEntry, 'id' | 'timestamp'>) => void;
  onUpdatePnl: (id: string, pnlUsd: number) => void;
  onDeleteEntry: (id: string) => void;
  onTriggerCooldown: () => void;
  cooldownRemainingSec: number;
  dailyPnl: number;
  dailyLossCount: number;
}

export const RiskGuardJournal: React.FC<RiskGuardJournalProps> = ({
  language,
  riskProfile,
  onUpdateRiskProfile,
  journal,
  onAddJournalEntry,
  onUpdatePnl,
  onDeleteEntry,
  onTriggerCooldown,
  cooldownRemainingSec,
  dailyPnl,
  dailyLossCount,
}) => {
  const [manualSide, setManualSide] = useState<'BUY' | 'SELL' | 'SKIPPED'>('BUY');
  const [manualEntry, setManualEntry] = useState('');
  const [manualExit, setManualExit] = useState('');
  const [manualLots, setManualLots] = useState('0.05');
  const [manualPnl, setManualPnl] = useState('');
  const [manualNote, setManualNote] = useState('');

  const dailyLossCapUsd =
    (riskProfile.accountBalance * riskProfile.dailyLossLimitPercent) / 100;
  const skippedCount = journal.filter((j) => j.side === 'SKIPPED').length;
  const executed = journal.filter((j) => j.side !== 'SKIPPED');
  const wins = executed.filter((j) => j.pnlUsd > 0).length;
  const winRate =
    executed.length > 0 ? Math.round((wins / executed.length) * 100) : 0;

  const handleManualAdd = (e: React.FormEvent) => {
    e.preventDefault();
    onAddJournalEntry({
      verdict:
        manualSide === 'BUY'
          ? 'ENTER_BUY'
          : manualSide === 'SELL'
          ? 'ENTER_SELL'
          : 'NO_TRADE',
      side: manualSide,
      entryPrice: manualEntry || '—',
      exitPrice: manualExit || '—',
      lotSize: manualSide === 'SKIPPED' ? 0 : parseFloat(manualLots) || 0.01,
      pnlUsd: manualSide === 'SKIPPED' ? 0 : parseFloat(manualPnl) || 0,
      followedGuardrail: true,
      note: manualNote || (manualSide === 'SKIPPED' ? 'Avoided impulsive entry' : 'Logged trade'),
    });
    setManualEntry('');
    setManualExit('');
    setManualPnl('');
    setManualNote('');
  };

  return (
    <div className="space-y-6">
      {/* Top Guardrail Summary Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-[#1E2636] bg-[#121722] p-4">
          <div className="text-xs text-slate-400">Daily P&L vs Cap</div>
          <div
            className={`text-xl font-mono font-bold mt-1 tabular-nums ${
              dailyPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {dailyPnl >= 0 ? '+' : ''}${dailyPnl.toFixed(2)}
          </div>
          <div className="text-xs font-mono text-slate-500 mt-1 tabular-nums">
            Max Daily Loss: -${dailyLossCapUsd.toFixed(2)}
          </div>
        </div>

        <div className="rounded-xl border border-[#1E2636] bg-[#121722] p-4">
          <div className="text-xs text-slate-400">Daily Losses Used</div>
          <div className="text-xl font-mono font-bold text-slate-100 mt-1 tabular-nums">
            {dailyLossCount} / {riskProfile.maxLossesPerDay}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Auto-locks when limit reached
          </div>
        </div>

        <div className="rounded-xl border border-[#1E2636] bg-[#121722] p-4">
          <div className="text-xs text-slate-400">Bad Setups Skipped</div>
          <div className="text-xl font-mono font-bold text-amber-400 mt-1 tabular-nums">
            {skippedCount}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {language === 'si'
              ? 'Hadissi nowi bera gaththa setups'
              : 'Impulsive entries avoided'}
          </div>
        </div>

        <div className="rounded-xl border border-[#1E2636] bg-[#121722] p-4">
          <div className="text-xs text-slate-400">Executed Win Rate</div>
          <div className="text-xl font-mono font-bold text-slate-100 mt-1 tabular-nums">
            {executed.length > 0 ? `${winRate}%` : '—'}
          </div>
          <div className="text-xs text-slate-500 mt-1 tabular-nums">
            {executed.length} executed trades logged
          </div>
        </div>
      </div>

      {/* Main Split: Risk Rules & Quick Logger */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-5 rounded-xl border border-[#1E2636] bg-[#121722] p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#1E2636]">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-amber-400" />
              <h2 className="text-base font-semibold text-slate-100">
                Account Blow-Protection Rules
              </h2>
            </div>
            <button
              type="button"
              onClick={onTriggerCooldown}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20 transition-colors whitespace-nowrap"
            >
              <Timer className="w-3.5 h-3.5" />
              {cooldownRemainingSec > 0
                ? `Cooldown ${Math.floor(cooldownRemainingSec / 60)}:${String(
                    cooldownRemainingSec % 60
                  ).padStart(2, '0')}`
                : `Start ${riskProfile.cooldownMinutes}m Cooldown`}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">
                Account Balance ($)
              </label>
              <input
                type="number"
                min="10"
                step="50"
                value={riskProfile.accountBalance}
                onChange={(e) =>
                  onUpdateRiskProfile({
                    ...riskProfile,
                    accountBalance: Math.max(10, Number(e.target.value) || 0),
                  })
                }
                className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#0B0E14] border border-[#1E2636] text-slate-100 tabular-nums focus:outline-none focus:border-amber-500/60"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">
                Risk Per Trade (%)
              </label>
              <input
                type="number"
                min="0.25"
                max="5"
                step="0.25"
                value={riskProfile.riskPercent}
                onChange={(e) =>
                  onUpdateRiskProfile({
                    ...riskProfile,
                    riskPercent: Math.min(10, Math.max(0.25, Number(e.target.value) || 1)),
                  })
                }
                className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#0B0E14] border border-[#1E2636] text-slate-100 tabular-nums focus:outline-none focus:border-amber-500/60"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">
                Max Daily Loss (%)
              </label>
              <input
                type="number"
                min="1"
                max="15"
                step="0.5"
                value={riskProfile.dailyLossLimitPercent}
                onChange={(e) =>
                  onUpdateRiskProfile({
                    ...riskProfile,
                    dailyLossLimitPercent: Math.max(1, Number(e.target.value) || 3),
                  })
                }
                className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#0B0E14] border border-[#1E2636] text-slate-100 tabular-nums focus:outline-none focus:border-amber-500/60"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">
                Max Losses / Day
              </label>
              <input
                type="number"
                min="1"
                max="6"
                step="1"
                value={riskProfile.maxLossesPerDay}
                onChange={(e) =>
                  onUpdateRiskProfile({
                    ...riskProfile,
                    maxLossesPerDay: Math.max(1, Number(e.target.value) || 2),
                  })
                }
                className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#0B0E14] border border-[#1E2636] text-slate-100 tabular-nums focus:outline-none focus:border-amber-500/60"
              />
            </div>
          </div>

          {riskProfile.riskPercent > 2 && (
            <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-lg p-3">
              {language === 'si'
                ? 'Risk eka 2% ta wada wadi! Account blow wena eka nawattanna 0.5% - 1.5% athara thiyaganna.'
                : 'Risk per trade exceeds 2%. Keep XAUUSD risk between 0.5% and 1.5% to eliminate account blowup risk.'}
            </p>
          )}
        </section>

        {/* Manual Trade / Discipline Log Form */}
        <section className="lg:col-span-7 rounded-xl border border-[#1E2636] bg-[#121722] p-5">
          <h2 className="text-base font-semibold text-slate-100 pb-3 mb-4 border-b border-[#1E2636]">
            Log Trade or Skipped Impulse
          </h2>
          <form onSubmit={handleManualAdd} className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Action</label>
              <select
                value={manualSide}
                onChange={(e) => setManualSide(e.target.value as any)}
                className="w-full px-3 py-2 text-xs rounded-lg bg-[#0B0E14] border border-[#1E2636] text-slate-100 focus:outline-none focus:border-amber-500/60"
              >
                <option value="BUY">BUY</option>
                <option value="SELL">SELL</option>
                <option value="SKIPPED">SKIPPED (Protected)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Entry Price</label>
              <input
                type="text"
                value={manualEntry}
                onChange={(e) => setManualEntry(e.target.value)}
                placeholder="3650.20"
                className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#0B0E14] border border-[#1E2636] text-slate-100 tabular-nums focus:outline-none focus:border-amber-500/60"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Exit / SL</label>
              <input
                type="text"
                value={manualExit}
                onChange={(e) => setManualExit(e.target.value)}
                placeholder="3646.00"
                className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#0B0E14] border border-[#1E2636] text-slate-100 tabular-nums focus:outline-none focus:border-amber-500/60"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Lot Size</label>
              <input
                type="number"
                step="0.01"
                value={manualLots}
                onChange={(e) => setManualLots(e.target.value)}
                disabled={manualSide === 'SKIPPED'}
                className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#0B0E14] border border-[#1E2636] text-slate-100 tabular-nums disabled:opacity-40 focus:outline-none focus:border-amber-500/60"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Result ($ P&L)</label>
              <input
                type="number"
                step="0.5"
                value={manualPnl}
                onChange={(e) => setManualPnl(e.target.value)}
                disabled={manualSide === 'SKIPPED'}
                placeholder="-25 or +60"
                className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-[#0B0E14] border border-[#1E2636] text-slate-100 tabular-nums disabled:opacity-40 focus:outline-none focus:border-amber-500/60"
              />
            </div>
            <div className="flex items-end">
              <button
                type="submit"
                className="w-full py-2 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap"
              >
                Save to Journal
              </button>
            </div>
            <div className="col-span-2 sm:col-span-3">
              <input
                type="text"
                value={manualNote}
                onChange={(e) => setManualNote(e.target.value)}
                placeholder="Reason (e.g., Fresh M15 Malaysian SNR + M5 positive absorption)"
                className="w-full px-3 py-2 text-xs rounded-lg bg-[#0B0E14] border border-[#1E2636] text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500/60"
              />
            </div>
          </form>
        </section>
      </div>

      {/* Discipline Journal Table */}
      <section className="rounded-xl border border-[#1E2636] bg-[#121722] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#1E2636] flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-100">
            Session Decision & Execution Log
          </h3>
          <span className="text-xs font-mono text-slate-400 tabular-nums">
            {journal.length} entries
          </span>
        </div>

        {journal.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400">
            No decisions logged yet. Use &quot;Log as Skipped&quot; or &quot;Log Executed Trade&quot; from the Decision Desk to track discipline.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#1E2636] text-slate-400 bg-[#0E131D]">
                  <th className="py-2.5 px-4 font-medium">Time</th>
                  <th className="py-2.5 px-4 font-medium">Side</th>
                  <th className="py-2.5 px-4 font-medium">Entry</th>
                  <th className="py-2.5 px-4 font-medium">SL / Exit</th>
                  <th className="py-2.5 px-4 font-medium text-right">Lots</th>
                  <th className="py-2.5 px-4 font-medium text-right">P&L ($)</th>
                  <th className="py-2.5 px-4 font-medium">Notes</th>
                  <th className="py-2.5 px-4 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E2636]">
                {journal.map((row) => (
                  <tr key={row.id} className="hover:bg-[#171E2C]/60">
                    <td className="py-2.5 px-4 font-mono text-slate-400 whitespace-nowrap tabular-nums">
                      {new Date(row.timestamp).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="py-2.5 px-4 font-mono font-semibold whitespace-nowrap">
                      <span
                        className={
                          row.side === 'BUY'
                            ? 'text-emerald-400'
                            : row.side === 'SELL'
                            ? 'text-rose-400'
                            : 'text-amber-300'
                        }
                      >
                        {row.side}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-200 tabular-nums">
                      {row.entryPrice}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-400 tabular-nums">
                      {row.exitPrice}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-right text-slate-300 tabular-nums">
                      {row.lotSize > 0 ? row.lotSize.toFixed(2) : '—'}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-right tabular-nums">
                      {row.side === 'SKIPPED' ? (
                        <span className="text-amber-300">Saved</span>
                      ) : (
                        <input
                          type="number"
                          step="1"
                          value={row.pnlUsd}
                          onChange={(e) =>
                            onUpdatePnl(row.id, parseFloat(e.target.value) || 0)
                          }
                          className={`w-20 text-right px-1.5 py-0.5 rounded bg-[#0B0E14] border border-[#283247] font-mono tabular-nums ${
                            row.pnlUsd >= 0 ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        />
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-slate-300 max-w-xs truncate">
                      {row.note}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => onDeleteEntry(row.id)}
                        aria-label="Delete journal entry"
                        className="text-slate-500 hover:text-rose-400 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5 inline" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
