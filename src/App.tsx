import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ExternalLink, Globe, RefreshCw } from 'lucide-react';
import type {
  JournalEntry,
  LanguageMode,
  MacroNewsContext,
  MarketSnapshot,
  PlatformInputs,
  PlatformTelemetryState,
  RiskProfile,
  SetupAnalysisResult,
} from './types';
import { COPY } from './i18n/copy';
import { PlatformCapturePanel } from './components/PlatformCapturePanel';
import { VerdictPanel } from './components/VerdictPanel';
import { LiveCandleChart } from './components/LiveCandleChart';
import { RiskGuardJournal } from './components/RiskGuardJournal';

type ActiveTab = 'decision' | 'context' | 'guard';

const DEFAULT_INPUTS: PlatformInputs = {
  snrState: 'fresh_zone',
  trendlineFibState: 'golden_confluence',
  orderflowState: 'absorption_flip',
  plannedSide: 'UNSURE',
  customLevelNote: '',
};

const DEFAULT_RISK: RiskProfile = {
  accountBalance: 500,
  riskPercent: 1,
  dailyLossLimitPercent: 3,
  maxLossesPerDay: 2,
  cooldownMinutes: 15,
};

const EMPTY_PLATFORM_STATE: PlatformTelemetryState = {
  connected: false,
  connectionMethod: 'NONE',
  lastSyncedAt: null,
  platformName: 'External Orderflow Platform',
  syncedLevels: [],
  latestOrderflow: null,
  latestTrendlineFib: null,
};

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('decision');
  const [language, setLanguage] = useState<LanguageMode>('si');
  const [market, setMarket] = useState<MarketSnapshot | null>(null);
  const [marketLoading, setMarketLoading] = useState<boolean>(true);
  const [marketError, setMarketError] = useState<string | null>(null);

  const [platformState, setPlatformState] = useState<PlatformTelemetryState>(
    EMPTY_PLATFORM_STATE
  );

  const [m15Image, setM15Image] = useState<string | null>(null);
  const [m5Image, setM5Image] = useState<string | null>(null);
  const [inputs, setInputs] = useState<PlatformInputs>(DEFAULT_INPUTS);

  const [analyzing, setAnalyzing] = useState(false);
  const [analysisResult, setAnalysisResult] =
    useState<SetupAnalysisResult | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  const [macroNews, setMacroNews] = useState<MacroNewsContext | null>(null);
  const [macroLoading, setMacroLoading] = useState(false);
  const [macroError, setMacroError] = useState<string | null>(null);

  const [chartTf, setChartTf] = useState<'15m' | '5m'>('5m');

  const [riskProfile, setRiskProfile] = useState<RiskProfile>(() => {
    try {
      const saved = localStorage.getItem('xau_guard_risk');
      return saved ? JSON.parse(saved) : DEFAULT_RISK;
    } catch {
      return DEFAULT_RISK;
    }
  });

  const [journal, setJournal] = useState<JournalEntry[]>(() => {
    try {
      const saved = localStorage.getItem('xau_guard_journal');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [cooldownUntil, setCooldownUntil] = useState<number>(() => {
    try {
      return Number(localStorage.getItem('xau_guard_cooldown') || 0);
    } catch {
      return 0;
    }
  });
  const [nowMs, setNowMs] = useState<number>(Date.now());

  useEffect(() => {
    localStorage.setItem('xau_guard_risk', JSON.stringify(riskProfile));
  }, [riskProfile]);

  useEffect(() => {
    localStorage.setItem('xau_guard_journal', JSON.stringify(journal));
  }, [journal]);

  useEffect(() => {
    localStorage.setItem('xau_guard_cooldown', String(cooldownUntil));
  }, [cooldownUntil]);

  useEffect(() => {
    if (cooldownUntil <= Date.now()) return;
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [cooldownUntil]);

  const fetchDirectPublicMarket = useCallback(async (): Promise<MarketSnapshot> => {
    const [spotRes, k5Res, k15Res] = await Promise.all([
      fetch('https://api.gold-api.com/price/XAU').then((r) => (r.ok ? r.json() : null)).catch(() => null),
      fetch('https://api.binance.com/api/v3/klines?symbol=PAXGUSDT&interval=5m&limit=48').then((r) => r.json()),
      fetch('https://api.binance.com/api/v3/klines?symbol=PAXGUSDT&interval=15m&limit=48').then((r) => r.json()),
    ]);

    const parseKlines = (rows: any[], offset: number) =>
      rows.map((k: any) => {
        const vol = Number(k[5]) || 0;
        const buyVol = Number(k[9]) || 0;
        return {
          time: Math.floor(Number(k[0]) / 1000),
          open: Number((Number(k[1]) + offset).toFixed(2)),
          high: Number((Number(k[2]) + offset).toFixed(2)),
          low: Number((Number(k[3]) + offset).toFixed(2)),
          close: Number((Number(k[4]) + offset).toFixed(2)),
          volume: vol,
          deltaProxy: Number((buyVol - Math.max(0, vol - buyVol)).toFixed(2)),
        };
      });

    const lastPaxg = Number(k5Res[k5Res.length - 1]?.[4] || 0);
    const spotPrice = spotRes?.price ? Number(Number(spotRes.price).toFixed(2)) : lastPaxg;
    const offset = spotPrice && lastPaxg ? spotPrice - lastPaxg : 0;

    const m5Candles = parseKlines(k5Res, offset);
    const m15Candles = parseKlines(k15Res, offset);

    const calcEma = (vals: number[], period: number) => {
      if (!vals.length) return 0;
      const k = 2 / (period + 1);
      let e = vals[0];
      for (let i = 1; i < vals.length; i++) e = vals[i] * k + e * (1 - k);
      return Number(e.toFixed(2));
    };

    const m15Close = m15Candles[m15Candles.length - 1]?.close ?? spotPrice;
    const m5Close = m5Candles[m5Candles.length - 1]?.close ?? spotPrice;
    const m15Ema20 = calcEma(m15Candles.map((c) => c.close), 20);
    const m15Ema50 = calcEma(m15Candles.map((c) => c.close), 50);
    const m5Ema20 = calcEma(m5Candles.map((c) => c.close), 20);
    const m5Ema50 = calcEma(m5Candles.map((c) => c.close), 50);

    const recent12 = k5Res.slice(-12);
    const totV = recent12.reduce((a: number, k: any) => a + (Number(k[5]) || 0), 0);
    const totB = recent12.reduce((a: number, k: any) => a + (Number(k[9]) || 0), 0);
    const netDeltaPercent = totV > 0 ? Number((((totB / totV) * 100 - 50) * 2).toFixed(1)) : 0;

    return {
      symbol: 'XAUUSD',
      spotPrice,
      futuresPrice: spotPrice,
      spreadNote: `Direct Spot XAU $${spotPrice.toFixed(2)} (Static Host Mode)`,
      updatedAt: spotRes?.updatedAt || new Date().toISOString(),
      session: {
        name: 'LONDON_NY_OVERLAP',
        volatilityRisk: 'NORMAL',
        guidance: 'Static host mode: live XAU spot & PAXG orderflow active.',
      },
      orderflowProxy: {
        netDeltaPercent,
        bias: netDeltaPercent > 12 ? 'BUY_AGGRESSION' : netDeltaPercent < -12 ? 'SELL_AGGRESSION' : 'BALANCED',
        last5mBuyRatio: totV > 0 ? Number(((totB / totV) * 100).toFixed(1)) : 50,
      },
      m15: {
        timeframe: '15m',
        bias: m15Close > m15Ema20 && m15Ema20 > m15Ema50 ? 'BULLISH' : m15Close < m15Ema20 && m15Ema20 < m15Ema50 ? 'BEARISH' : 'RANGING',
        structureNote: 'Live M15 EMA20/50 alignment.',
        ema20: m15Ema20,
        ema50: m15Ema50,
        atr: 3.5,
        lastClose: m15Close,
        candles: m15Candles,
      },
      m5: {
        timeframe: '5m',
        bias: m5Close > m5Ema20 && m5Ema20 > m5Ema50 ? 'BULLISH' : m5Close < m5Ema20 && m5Ema20 < m5Ema50 ? 'BEARISH' : 'RANGING',
        structureNote: 'Live M5 EMA20/50 alignment.',
        ema20: m5Ema20,
        ema50: m5Ema50,
        atr: 1.8,
        lastClose: m5Close,
        candles: m5Candles,
      },
      keyLevels: [
        {
          price: Number(Math.max(...m15Candles.map((c) => c.high)).toFixed(2)),
          type: 'session_high',
          label: 'Recent High',
          strength: 'strong',
        },
        {
          price: Number(Math.min(...m15Candles.map((c) => c.low)).toFixed(2)),
          type: 'session_low',
          label: 'Recent Low',
          strength: 'strong',
        },
      ],
    };
  }, []);

  const fetchMarket = useCallback(async () => {
    try {
      const res = await fetch('/api/market/xauusd');
      const isJson = res.headers.get('content-type')?.includes('application/json');
      if (res.status === 404 || !isJson) {
        const direct = await fetchDirectPublicMarket();
        setMarket(direct);
        setMarketError(null);
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to load market snapshot');
      }
      setMarket(data);
      setMarketError(null);
    } catch (err: any) {
      setMarketError(err?.message || 'Market feed unreachable');
    } finally {
      setMarketLoading(false);
    }
  }, [fetchDirectPublicMarket]);

  const fetchPlatformState = useCallback(async () => {
    try {
      const res = await fetch('/api/platform/state');
      const isJson = res.headers.get('content-type')?.includes('application/json');
      if (res.ok && isJson) {
        const data = await res.json();
        setPlatformState(data);
      }
    } catch {
      // ignore on static hosting
    }
  }, []);

  // Poll live XAUUSD ticks every 5 seconds & platform webhook state every 3 seconds
  useEffect(() => {
    fetchMarket();
    fetchPlatformState();
    const marketTimer = setInterval(fetchMarket, 5000);
    const stateTimer = setInterval(fetchPlatformState, 3000);
    return () => {
      clearInterval(marketTimer);
      clearInterval(stateTimer);
    };
  }, [fetchMarket, fetchPlatformState]);

  const fetchMacroNews = async () => {
    setMacroLoading(true);
    setMacroError(null);
    try {
      const res = await fetch('/api/market/news-context');
      const isJson = res.headers.get('content-type')?.includes('application/json');
      if (res.status === 404 || !isJson) {
        throw new Error(
          'Live macro news grounding requires the Node.js server (run `npm run dev` or host on Render/Railway/AI Studio).'
        );
      }
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to check macro news');
      }
      setMacroNews(data);
    } catch (err: any) {
      setMacroError(err?.message || 'Unable to fetch macro news');
    } finally {
      setMacroLoading(false);
    }
  };

  const handleAnalyze = useCallback(
    async (liveFrameBase64?: string | null) => {
      setAnalyzing(true);
      setAnalysisError(null);
      try {
        const res = await fetch('/api/analyze-setup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            liveFrameBase64: liveFrameBase64 ?? null,
            m15ImageBase64: m15Image,
            m5ImageBase64: m5Image,
            inputs,
            market,
            platformState,
            riskProfile,
            language,
          }),
        });
        const isJson = res.headers.get('content-type')?.includes('application/json');
        if (res.status === 404 || !isJson) {
          throw new Error(
            language === 'si'
              ? 'GitHub Pages wala Node.js backend nathi nisa AI chart analysis run wenne naha. Full AI + Webhook features ganna app eka Render/Railway wala ho AI Studio Shared URL eken open karanna.'
              : 'Static hosting (GitHub Pages) does not run the Node.js Gemini backend. Use the Shared App URL or deploy the Node server (Render/Railway) for AI chart reading & webhooks.'
          );
        }
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Analysis request failed');
        }
        setAnalysisResult(data);
        fetchPlatformState();
      } catch (err: any) {
        setAnalysisError(err?.message || 'Unable to analyze setup');
      } finally {
        setAnalyzing(false);
      }
    },
    [m15Image, m5Image, inputs, market, platformState, riskProfile, language, fetchPlatformState]
  );

  const handleAddPinnedLevel = async (lvl: {
    price: number;
    type: 'BUY_ZONE' | 'SELL_ZONE';
    source: 'MALAYSIAN_SNR' | 'TRENDLINE' | 'FIBONACCI' | 'ORDERFLOW_POC';
    timeframe: 'M15' | 'M5';
    label: string;
  }) => {
    try {
      const res = await fetch('/api/platform/levels', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(lvl),
      });
      const isJson = res.headers.get('content-type')?.includes('application/json');
      if (res.ok && isJson) {
        const next = await res.json();
        setPlatformState(next);
        return;
      }
    } catch {
      // fallback to local state when hosted statically
    }
    setPlatformState((prev) => ({
      ...prev,
      connected: true,
      connectionMethod: 'MANUAL',
      lastSyncedAt: new Date().toISOString(),
      syncedLevels: [
        {
          id: `local-${Date.now()}`,
          ...lvl,
          status: 'ACTIVE',
          recommendedAction: 'Watching live spot proximity',
        },
        ...prev.syncedLevels,
      ],
    }));
  };

  const handleDeleteLevel = async (id: string) => {
    try {
      const res = await fetch(`/api/platform/levels/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      const isJson = res.headers.get('content-type')?.includes('application/json');
      if (res.ok && isJson) {
        const next = await res.json();
        setPlatformState(next);
        return;
      }
    } catch {
      // fallback local
    }
    setPlatformState((prev) => ({
      ...prev,
      syncedLevels: prev.syncedLevels.filter((l) => l.id !== id),
    }));
  };

  const handleClearPlatformState = async () => {
    try {
      const res = await fetch('/api/platform/clear', { method: 'POST' });
      const isJson = res.headers.get('content-type')?.includes('application/json');
      if (res.ok && isJson) {
        const next = await res.json();
        setPlatformState(next);
        return;
      }
    } catch {
      // fallback local
    }
    setPlatformState(EMPTY_PLATFORM_STATE);
  };

  const handleNewCheck = () => {
    setM15Image(null);
    setM5Image(null);
    setInputs(DEFAULT_INPUTS);
    setAnalysisResult(null);
    setAnalysisError(null);
    setActiveTab('decision');
  };

  const todayKey = new Date().toISOString().split('T')[0];
  const todayEntries = useMemo(
    () => journal.filter((j) => j.timestamp.startsWith(todayKey)),
    [journal, todayKey]
  );
  const dailyPnl = useMemo(
    () => todayEntries.reduce((acc, row) => acc + (row.pnlUsd || 0), 0),
    [todayEntries]
  );
  const dailyLossCount = useMemo(
    () =>
      todayEntries.filter((row) => row.side !== 'SKIPPED' && row.pnlUsd < 0)
        .length,
    [todayEntries]
  );
  const dailyLossLimitUsd =
    (riskProfile.accountBalance * riskProfile.dailyLossLimitPercent) / 100;
  const cooldownRemainingSec = Math.max(
    0,
    Math.ceil((cooldownUntil - nowMs) / 1000)
  );

  let lockReason: string | null = null;
  if (dailyPnl <= -dailyLossLimitUsd) {
    lockReason = `Daily loss limit (-$${dailyLossLimitUsd.toFixed(
      2
    )}) hit. Step away from the chart to protect your capital.`;
  } else if (dailyLossCount >= riskProfile.maxLossesPerDay) {
    lockReason = `Max ${riskProfile.maxLossesPerDay} losses reached today. Stop trading for this session.`;
  } else if (cooldownRemainingSec > 0) {
    lockReason = `Post-loss cooldown active. Wait until the timer reaches zero before taking another entry.`;
  }
  const isAccountLocked = Boolean(lockReason);

  const addJournalEntry = (entry: Omit<JournalEntry, 'id' | 'timestamp'>) => {
    const newItem: JournalEntry = {
      ...entry,
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
    };
    setJournal((prev) => [newItem, ...prev]);
    if (entry.pnlUsd < 0) {
      setCooldownUntil(Date.now() + riskProfile.cooldownMinutes * 60 * 1000);
    }
  };

  const updateJournalPnl = (id: string, pnlUsd: number) => {
    setJournal((prev) =>
      prev.map((row) => (row.id === id ? { ...row, pnlUsd } : row))
    );
    if (pnlUsd < 0) {
      setCooldownUntil(Date.now() + riskProfile.cooldownMinutes * 60 * 1000);
    }
  };

  const deleteJournalEntry = (id: string) => {
    setJournal((prev) => prev.filter((row) => row.id !== id));
  };

  const t = COPY[language];

  return (
    <div className="min-h-screen bg-[#0B0E14] text-slate-100 flex flex-col">
      {/* Strict 3-Zone Top Navigation Bar */}
      <header className="border-b border-[#1E2636] bg-[#0E131D]">
        <div className="max-w-[1440px] mx-auto px-6 py-3.5 flex items-center justify-between gap-8">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('decision');
            }}
            className="text-base font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0"
          >
            XAUUSD Orderflow Guard
          </a>

          <nav className="flex items-center gap-6 text-sm font-medium overflow-x-auto">
            <button
              type="button"
              onClick={() => setActiveTab('decision')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'decision'
                  ? 'border-amber-400 text-slate-100'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              {t.navDecision}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('context')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'context'
                  ? 'border-amber-400 text-slate-100'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              {t.navContext}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('guard')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'guard'
                  ? 'border-amber-400 text-slate-100'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              {t.navGuard}
            </button>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={handleNewCheck}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#1A2233] border border-[#283247] text-slate-100 hover:bg-[#232D42] transition-colors whitespace-nowrap shrink-0"
            >
              {t.newCheck}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1440px] w-full mx-auto px-6 py-6 space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-100 tracking-tight">
              {t.heroTitle}
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 mt-1">{t.heroSub}</p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="flex items-center p-1 bg-[#121722] border border-[#1E2636] rounded-lg">
              <button
                type="button"
                onClick={() => setLanguage('si')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  language === 'si'
                    ? 'bg-amber-500 text-slate-950 font-semibold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Singlish
              </button>
              <button
                type="button"
                onClick={() => setLanguage('en')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  language === 'en'
                    ? 'bg-amber-500 text-slate-950 font-semibold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                English
              </button>
            </div>

            <button
              type="button"
              onClick={fetchMarket}
              disabled={marketLoading}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#1E2636] bg-[#121722] text-slate-200 hover:bg-[#1A2130] transition-colors whitespace-nowrap"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${marketLoading ? 'animate-spin' : ''}`}
              />
              Live Sync (5s)
            </button>
          </div>
        </div>

        {/* Real-Time XAUUSD Telemetry Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-px bg-[#1E2636] rounded-xl overflow-hidden border border-[#1E2636]">
          <div className="bg-[#121722] p-3.5">
            <div className="text-[11px] text-slate-400">Live XAUUSD Spot</div>
            <div className="text-lg font-mono font-bold text-amber-400 mt-0.5 tabular-nums">
              {market ? `$${market.spotPrice.toFixed(2)}` : marketError ? 'Offline' : '...'}
            </div>
          </div>
          <div className="bg-[#121722] p-3.5">
            <div className="text-[11px] text-slate-400">M15 Direction</div>
            <div
              className={`text-sm font-mono font-bold mt-1 ${
                market?.m15.bias === 'BULLISH'
                  ? 'text-emerald-400'
                  : market?.m15.bias === 'BEARISH'
                  ? 'text-rose-400'
                  : 'text-amber-300'
              }`}
            >
              {market ? market.m15.bias : '...'}
            </div>
          </div>
          <div className="bg-[#121722] p-3.5">
            <div className="text-[11px] text-slate-400">M5 Momentum</div>
            <div
              className={`text-sm font-mono font-bold mt-1 ${
                market?.m5.bias === 'BULLISH'
                  ? 'text-emerald-400'
                  : market?.m5.bias === 'BEARISH'
                  ? 'text-rose-400'
                  : 'text-amber-300'
              }`}
            >
              {market ? market.m5.bias : '...'}
            </div>
          </div>
          <div className="bg-[#121722] p-3.5">
            <div className="text-[11px] text-slate-400">Orderflow Proxy</div>
            <div
              className={`text-sm font-mono font-bold mt-1 tabular-nums ${
                (market?.orderflowProxy.netDeltaPercent ?? 0) >= 0
                  ? 'text-emerald-400'
                  : 'text-rose-400'
              }`}
            >
              {market
                ? `${market.orderflowProxy.netDeltaPercent > 0 ? '+' : ''}${market.orderflowProxy.netDeltaPercent}%`
                : '...'}
            </div>
          </div>
          <div className="bg-[#121722] p-3.5">
            <div className="text-[11px] text-slate-400">M5 / M15 ATR</div>
            <div className="text-sm font-mono font-semibold text-slate-200 mt-1 tabular-nums">
              {market
                ? `$${market.m5.atr.toFixed(2)} / $${market.m15.atr.toFixed(2)}`
                : '...'}
            </div>
          </div>
          <div className="bg-[#121722] p-3.5">
            <div className="text-[11px] text-slate-400">Platform Link</div>
            <div
              className={`text-xs font-mono font-semibold mt-1.5 truncate ${
                platformState.connected ? 'text-emerald-400' : 'text-slate-400'
              }`}
            >
              {platformState.connected
                ? `${platformState.syncedLevels.length} Levels Synced`
                : 'Not Synced'}
            </div>
          </div>
        </div>

        {marketError && (
          <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-300">
            Live feed warning: {marketError}
          </div>
        )}

        {activeTab === 'decision' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-6">
              <PlatformCapturePanel
                language={language}
                m15Image={m15Image}
                m5Image={m5Image}
                onSetM15Image={setM15Image}
                onSetM5Image={setM5Image}
                inputs={inputs}
                onChangeInputs={setInputs}
                onAnalyze={handleAnalyze}
                analyzing={analyzing}
                isAccountLocked={isAccountLocked}
                platformState={platformState}
                onAddPinnedLevel={handleAddPinnedLevel}
                onClearPlatformState={handleClearPlatformState}
              />
            </div>
            <div className="lg:col-span-6">
              <VerdictPanel
                language={language}
                liveSpotPrice={market?.spotPrice ?? null}
                result={analysisResult}
                analyzing={analyzing}
                error={analysisError}
                riskProfile={riskProfile}
                platformState={platformState}
                isAccountLocked={isAccountLocked}
                lockReason={lockReason}
                cooldownRemainingSec={cooldownRemainingSec}
                onDeleteLevel={handleDeleteLevel}
                onLogDecision={(entry) =>
                  addJournalEntry({ ...entry, pnlUsd: 0, followedGuardrail: true })
                }
              />
            </div>
          </div>
        )}

        {activeTab === 'context' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-8 rounded-xl border border-[#1E2636] bg-[#121722] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold text-slate-100">
                      Live XAUUSD Structure & Auto Liquidity Levels
                    </h2>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {market?.spreadNote || 'Synchronizing spot & futures basis...'}
                    </p>
                  </div>
                  <div className="flex items-center p-1 bg-[#0B0E14] border border-[#1E2636] rounded-lg">
                    <button
                      type="button"
                      onClick={() => setChartTf('15m')}
                      className={`px-3 py-1.5 text-xs font-mono font-medium rounded-md transition-colors ${
                        chartTf === '15m'
                          ? 'bg-[#1E2738] text-amber-300'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      M15 Context
                    </button>
                    <button
                      type="button"
                      onClick={() => setChartTf('5m')}
                      className={`px-3 py-1.5 text-xs font-mono font-medium rounded-md transition-colors ${
                        chartTf === '5m'
                          ? 'bg-[#1E2738] text-amber-300'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      M5 Execution
                    </button>
                  </div>
                </div>

                <LiveCandleChart
                  candles={
                    chartTf === '15m'
                      ? market?.m15.candles ?? []
                      : market?.m5.candles ?? []
                  }
                  keyLevels={market?.keyLevels ?? []}
                  spotPrice={market?.spotPrice ?? 0}
                  ema20={
                    chartTf === '15m'
                      ? market?.m15.ema20 ?? 0
                      : market?.m5.ema20 ?? 0
                  }
                  ema50={
                    chartTf === '15m'
                      ? market?.m15.ema50 ?? 0
                      : market?.m5.ema50 ?? 0
                  }
                  timeframe={chartTf}
                />
              </div>

              <div className="lg:col-span-4 space-y-4">
                <section className="rounded-xl border border-[#1E2636] bg-[#121722] p-5">
                  <h3 className="text-sm font-semibold text-slate-100 pb-3 mb-3 border-b border-[#1E2636]">
                    Auto-Detected M15 Key Levels
                  </h3>
                  <div className="divide-y divide-[#1E2636] text-xs">
                    {(market?.keyLevels ?? []).map((lvl, idx) => (
                      <div
                        key={idx}
                        className="py-2 flex items-center justify-between gap-2"
                      >
                        <span className="text-slate-300">{lvl.label}</span>
                        <span
                          className={`font-mono font-semibold tabular-nums ${
                            lvl.type === 'resistance' ||
                            lvl.type === 'session_high'
                              ? 'text-rose-400'
                              : 'text-emerald-400'
                          }`}
                        >
                          ${lvl.price.toFixed(2)}
                        </span>
                      </div>
                    ))}
                  </div>
                </section>

                <section className="rounded-xl border border-[#1E2636] bg-[#121722] p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-slate-100">
                      USD / Gold Macro Catalyst Check
                    </h3>
                    <button
                      type="button"
                      onClick={fetchMacroNews}
                      disabled={macroLoading}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#1E2738] border border-amber-500/40 text-amber-300 hover:bg-[#273349] transition-colors whitespace-nowrap"
                    >
                      <Globe className="w-3.5 h-3.5" />
                      {macroLoading ? t.macroLoading : t.macroCheckBtn}
                    </button>
                  </div>

                  {macroError && (
                    <p className="text-xs text-rose-300">{macroError}</p>
                  )}

                  {macroNews ? (
                    <div className="space-y-2.5 text-xs">
                      <div className="font-mono font-semibold text-amber-300">
                        Risk Status: {macroNews.riskLevel.replace(/_/g, ' ')}
                      </div>
                      <p className="text-slate-300 whitespace-pre-line leading-relaxed">
                        {macroNews.summary}
                      </p>
                      {macroNews.sources.length > 0 && (
                        <div className="pt-2 border-t border-[#1E2636] space-y-1">
                          {macroNews.sources.map((src, i) => (
                            <a
                              key={i}
                              href={src.uri}
                              target="_blank"
                              rel="noreferrer"
                              className="flex items-center gap-1.5 text-[11px] text-slate-400 hover:text-amber-300 truncate"
                            >
                              <ExternalLink className="w-3 h-3 shrink-0" />
                              <span className="truncate">{src.title}</span>
                            </a>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-400 leading-relaxed">
                      Run a live macro check before entering during London or New York opens to avoid sudden CPI/NFP/FOMC spikes.
                    </p>
                  )}
                </section>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'guard' && (
          <RiskGuardJournal
            language={language}
            riskProfile={riskProfile}
            onUpdateRiskProfile={setRiskProfile}
            journal={journal}
            onAddJournalEntry={addJournalEntry}
            onUpdatePnl={updateJournalPnl}
            onDeleteEntry={deleteJournalEntry}
            onTriggerCooldown={() =>
              setCooldownUntil(
                Date.now() + riskProfile.cooldownMinutes * 60 * 1000
              )
            }
            cooldownRemainingSec={cooldownRemainingSec}
            dailyPnl={dailyPnl}
            dailyLossCount={dailyLossCount}
          />
        )}
      </main>
    </div>
  );
}
