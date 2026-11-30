import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type {
  Candle,
  KeyLevel,
  MacroNewsContext,
  MarketSnapshot,
  NewsSource,
  PlatformTelemetryState,
  SetupAnalysisRequest,
  SetupAnalysisResult,
  SyncedKeyLevel,
  TimeframeAnalysis,
} from './src/types.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '18mb' }));

// --- In-memory cache & connected platform telemetry state ---
let cachedYahoo: {
  fetchedAt: number;
  m5: { candles: Candle[]; marketPrice: number };
  m15: { candles: Candle[]; marketPrice: number };
} | null = null;

let platformState: PlatformTelemetryState = {
  connected: false,
  connectionMethod: 'NONE',
  lastSyncedAt: null,
  platformName: 'External Orderflow Platform',
  syncedLevels: [],
  latestOrderflow: null,
  latestTrendlineFib: null,
};

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in the server environment.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

// --- Technical Calculation Helpers (Real OHLCV Math) ---
function computeEMA(values: number[], period: number): number {
  if (values.length === 0) return 0;
  const k = 2 / (period + 1);
  let ema = values[0];
  for (let i = 1; i < values.length; i++) {
    ema = values[i] * k + ema * (1 - k);
  }
  return Number(ema.toFixed(2));
}

function computeATR(candles: Candle[], period = 14): number {
  if (candles.length < 2) return 0;
  const trs: number[] = [];
  for (let i = 1; i < candles.length; i++) {
    const curr = candles[i];
    const prev = candles[i - 1];
    const tr = Math.max(
      curr.high - curr.low,
      Math.abs(curr.high - prev.close),
      Math.abs(curr.low - prev.close)
    );
    trs.push(tr);
  }
  const slice = trs.slice(-period);
  const avg = slice.reduce((a, b) => a + b, 0) / Math.max(1, slice.length);
  return Number(avg.toFixed(2));
}

function analyzeTimeframe(candles: Candle[], timeframe: '15m' | '5m'): TimeframeAnalysis {
  const closes = candles.map((c) => c.close);
  const ema20 = computeEMA(closes, 20);
  const ema50 = computeEMA(closes, 50);
  const atr = computeATR(candles, 14);
  const lastClose = closes[closes.length - 1] ?? 0;

  const recent = candles.slice(-16);
  const firstHalf = recent.slice(0, Math.floor(recent.length / 2));
  const secondHalf = recent.slice(Math.floor(recent.length / 2));

  const h1 = Math.max(...firstHalf.map((c) => c.high), 0);
  const h2 = Math.max(...secondHalf.map((c) => c.high), 0);
  const l1 = Math.min(...firstHalf.map((c) => c.low), Infinity);
  const l2 = Math.min(...secondHalf.map((c) => c.low), Infinity);

  let bias: 'BULLISH' | 'BEARISH' | 'RANGING' = 'RANGING';
  let structureNote = 'Sideways compression between recent swing extremes.';

  if (lastClose > ema20 && ema20 > ema50 && l2 >= l1 - atr * 0.25) {
    bias = 'BULLISH';
    structureNote =
      h2 > h1
        ? 'Higher highs & higher lows holding above EMA20/50.'
        : 'Price holding bullish above EMA20/50; testing prior swing high.';
  } else if (lastClose < ema20 && ema20 < ema50 && h2 <= h1 + atr * 0.25) {
    bias = 'BEARISH';
    structureNote =
      l2 < l1
        ? 'Lower lows & lower highs pressing below EMA20/50.'
        : 'Price weak below EMA20/50; testing prior swing low.';
  } else if (lastClose > ema20 && lastClose < ema50) {
    bias = 'RANGING';
    structureNote = 'Pullback inside higher-timeframe bearish EMA50 zone; wait for break.';
  } else if (lastClose < ema20 && lastClose > ema50) {
    bias = 'RANGING';
    structureNote = 'Pullback inside higher-timeframe bullish EMA50 zone; watch reaction.';
  }

  return {
    timeframe,
    bias,
    structureNote,
    ema20,
    ema50,
    atr,
    lastClose: Number(lastClose.toFixed(2)),
    candles: candles.slice(-48),
  };
}

function detectKeyLevels(m15Candles: Candle[], spotOffset: number): KeyLevel[] {
  if (m15Candles.length < 10) return [];
  const levels: KeyLevel[] = [];
  const adjusted = m15Candles.map((c) => ({
    ...c,
    high: c.high + spotOffset,
    low: c.low + spotOffset,
    close: c.close + spotOffset,
  }));

  const recent24h = adjusted.slice(-96);
  const sessionHigh = Math.max(...recent24h.map((c) => c.high));
  const sessionLow = Math.min(...recent24h.map((c) => c.low));

  levels.push({
    price: Number(sessionHigh.toFixed(2)),
    type: 'session_high',
    label: '24H Liquidity High',
    strength: 'strong',
  });
  levels.push({
    price: Number(sessionLow.toFixed(2)),
    type: 'session_low',
    label: '24H Liquidity Low',
    strength: 'strong',
  });

  for (let i = 2; i < adjusted.length - 2; i++) {
    const prev1 = adjusted[i - 1];
    const prev2 = adjusted[i - 2];
    const curr = adjusted[i];
    const next1 = adjusted[i + 1];
    const next2 = adjusted[i + 2];

    if (curr.high > prev1.high && curr.high > prev2.high && curr.high > next1.high && curr.high > next2.high) {
      levels.push({
        price: Number(curr.high.toFixed(2)),
        type: 'resistance',
        label: 'M15 Swing High (SNR)',
        strength: 'moderate',
      });
    }
    if (curr.low < prev1.low && curr.low < prev2.low && curr.low < next1.low && curr.low < next2.low) {
      levels.push({
        price: Number(curr.low.toFixed(2)),
        type: 'support',
        label: 'M15 Swing Low (SNR)',
        strength: 'moderate',
      });
    }
  }

  const deduped: KeyLevel[] = [];
  for (const lvl of levels.reverse()) {
    const exists = deduped.some((d) => Math.abs(d.price - lvl.price) < 2.5);
    if (!exists) deduped.push(lvl);
  }
  return deduped.slice(0, 8).sort((a, b) => b.price - a.price);
}

function getTradingSession(): MarketSnapshot['session'] {
  const now = new Date();
  const utcHour = now.getUTCHours();

  if (utcHour >= 12 && utcHour < 16) {
    return {
      name: 'LONDON_NY_OVERLAP',
      volatilityRisk: 'HIGH',
      guidance: 'London–NY overlap: peak institutional volume & liquidity sweeps. Never chase mid-candle.',
    };
  }
  if (utcHour >= 7 && utcHour < 12) {
    return {
      name: 'LONDON',
      volatilityRisk: 'NORMAL',
      guidance: 'London session: clean trend continuation & Asian range sweeps.',
    };
  }
  if (utcHour >= 16 && utcHour < 21) {
    return {
      name: 'NEW_YORK',
      volatilityRisk: 'NORMAL',
      guidance: 'New York afternoon: watch for profit-taking reversals at M15 key levels.',
    };
  }
  if (utcHour >= 0 && utcHour < 7) {
    return {
      name: 'ASIAN',
      volatilityRisk: 'LOW',
      guidance: 'Asian session: tight ranges and false breakouts. Trade only extreme fresh SNR edges.',
    };
  }
  return {
    name: 'LATE_NY',
    volatilityRisk: 'LOW',
    guidance: 'Rollover / Late NY: wider spreads and thin orderflow. Avoid fresh entries.',
  };
}

async function fetchYahooCandles(interval: '5m' | '15m', range: '1d' | '5d'): Promise<{ candles: Candle[]; marketPrice: number }> {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/GC=F?interval=${interval}&range=${range}`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; OrderflowGuard/1.0)' },
  });
  if (!res.ok) {
    throw new Error(`Yahoo Finance returned ${res.status}`);
  }
  const json: any = await res.json();
  const result = json?.chart?.result?.[0];
  if (!result) {
    throw new Error('Missing chart result from Yahoo Finance');
  }
  const timestamps: number[] = result.timestamp ?? [];
  const quote = result.indicators?.quote?.[0] ?? {};
  const candles: Candle[] = [];

  for (let i = 0; i < timestamps.length; i++) {
    const o = quote.open?.[i];
    const h = quote.high?.[i];
    const l = quote.low?.[i];
    const c = quote.close?.[i];
    const v = quote.volume?.[i] ?? 0;
    if (o != null && h != null && l != null && c != null) {
      candles.push({
        time: timestamps[i],
        open: Number(o.toFixed(2)),
        high: Number(h.toFixed(2)),
        low: Number(l.toFixed(2)),
        close: Number(c.toFixed(2)),
        volume: Number(v),
      });
    }
  }

  return {
    candles,
    marketPrice: Number((result.meta?.regularMarketPrice ?? candles[candles.length - 1]?.close ?? 0).toFixed(2)),
  };
}

async function getCandlesWithCache() {
  const now = Date.now();
  if (cachedYahoo && now - cachedYahoo.fetchedAt < 20_000) {
    return cachedYahoo;
  }
  const [m5, m15] = await Promise.all([
    fetchYahooCandles('5m', '1d'),
    fetchYahooCandles('15m', '5d'),
  ]);
  cachedYahoo = { fetchedAt: now, m5, m15 };
  return cachedYahoo;
}

// --- API Routes ---

app.get('/api/market/xauusd', async (_req, res) => {
  try {
    const [spotRes, yahooData, paxgRes] = await Promise.all([
      fetch('https://api.gold-api.com/price/XAU').then((r) => (r.ok ? r.json() : null)).catch(() => null),
      getCandlesWithCache(),
      fetch('https://api.binance.com/api/v3/klines?symbol=PAXGUSDT&interval=5m&limit=24')
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ]);

    const futuresPrice = yahooData.m5.marketPrice || yahooData.m15.marketPrice;
    const spotPrice = spotRes?.price ? Number(Number(spotRes.price).toFixed(2)) : futuresPrice;
    const spotOffset = spotPrice && futuresPrice ? spotPrice - futuresPrice : 0;

    const alignCandles = (list: Candle[]): Candle[] =>
      list.map((c) => ({
        ...c,
        open: Number((c.open + spotOffset).toFixed(2)),
        high: Number((c.high + spotOffset).toFixed(2)),
        low: Number((c.low + spotOffset).toFixed(2)),
        close: Number((c.close + spotOffset).toFixed(2)),
      }));

    const m5Aligned = alignCandles(yahooData.m5.candles);
    const m15Aligned = alignCandles(yahooData.m15.candles);

    let netDeltaPercent = 0;
    let last5mBuyRatio = 50;
    if (Array.isArray(paxgRes) && paxgRes.length > 0) {
      let totalVol = 0;
      let totalTakerBuy = 0;
      const recentPaxg = paxgRes.slice(-12);
      for (const k of recentPaxg) {
        const vol = Number(k[5]) || 0;
        const buyVol = Number(k[9]) || 0;
        totalVol += vol;
        totalTakerBuy += buyVol;
      }
      if (totalVol > 0) {
        const buyPct = (totalTakerBuy / totalVol) * 100;
        netDeltaPercent = Number(((buyPct - 50) * 2).toFixed(1));
      }
      const lastBar = paxgRes[paxgRes.length - 1];
      const lastVol = Number(lastBar[5]) || 0;
      const lastBuy = Number(lastBar[9]) || 0;
      if (lastVol > 0) {
        last5mBuyRatio = Number(((lastBuy / lastVol) * 100).toFixed(1));
      }

      const offsetIdx = Math.max(0, m5Aligned.length - paxgRes.length);
      for (let i = 0; i < paxgRes.length && offsetIdx + i < m5Aligned.length; i++) {
        const vol = Number(paxgRes[i][5]) || 0;
        const buyVol = Number(paxgRes[i][9]) || 0;
        const sellVol = Math.max(0, vol - buyVol);
        m5Aligned[offsetIdx + i].deltaProxy = Number((buyVol - sellVol).toFixed(2));
      }
    }

    const m15Analysis = analyzeTimeframe(m15Aligned, '15m');
    const m5Analysis = analyzeTimeframe(m5Aligned, '5m');
    const keyLevels = detectKeyLevels(yahooData.m15.candles, spotOffset);

    const snapshot: MarketSnapshot = {
      symbol: 'XAUUSD',
      spotPrice,
      futuresPrice,
      spreadNote: spotRes?.price
        ? `Spot XAU $${spotPrice.toFixed(2)} (GC=F basis ${spotOffset >= 0 ? '+' : ''}${spotOffset.toFixed(2)})`
        : `GC=F Gold Futures $${futuresPrice.toFixed(2)}`,
      updatedAt: spotRes?.updatedAt || new Date().toISOString(),
      session: getTradingSession(),
      orderflowProxy: {
        netDeltaPercent,
        bias: netDeltaPercent > 12 ? 'BUY_AGGRESSION' : netDeltaPercent < -12 ? 'SELL_AGGRESSION' : 'BALANCED',
        last5mBuyRatio,
      },
      m15: m15Analysis,
      m5: m5Analysis,
      keyLevels,
    };

    res.json(snapshot);
  } catch (err: any) {
    console.error('Market feed error:', err);
    res.status(502).json({
      error: err?.message || 'Unable to fetch live XAUUSD market data.',
    });
  }
});

// --- Connected Orderflow Platform Webhook & State Routes ---

app.get('/api/platform/state', (_req, res) => {
  res.json(platformState);
});

app.post('/api/platform/webhook', (req, res) => {
  try {
    const body = req.body || {};
    const incomingLevels: any[] = Array.isArray(body.keyLevels)
      ? body.keyLevels
      : Array.isArray(body.levels)
      ? body.levels
      : [];

    const normalizedLevels: SyncedKeyLevel[] = incomingLevels
      .filter((l) => l && typeof l.price === 'number' && !isNaN(l.price))
      .map((l, idx) => ({
        id: l.id || `lvl-${Date.now()}-${idx}`,
        price: Number(Number(l.price).toFixed(2)),
        zoneEnd: l.zoneEnd ? Number(Number(l.zoneEnd).toFixed(2)) : null,
        type:
          l.type === 'BUY_ZONE' || l.side === 'BUY' || l.kind === 'support'
            ? 'BUY_ZONE'
            : 'SELL_ZONE',
        source: l.source || 'MALAYSIAN_SNR',
        timeframe: l.timeframe === 'M5' || l.tf === '5m' ? 'M5' : 'M15',
        label: String(l.label || 'Platform Key Level'),
        status: 'ACTIVE',
        recommendedAction: String(
          l.recommendedAction || 'Wait for M5 orderflow confirmation at level'
        ),
      }));

    platformState = {
      connected: true,
      connectionMethod: 'WEBHOOK_API',
      lastSyncedAt: new Date().toISOString(),
      platformName: String(body.platformName || 'Orderflow Platform Webhook'),
      syncedLevels:
        normalizedLevels.length > 0
          ? normalizedLevels
          : platformState.syncedLevels,
      latestOrderflow: body.orderflow
        ? {
            cvdTrend: String(body.orderflow.cvdTrend || body.orderflow.cvd || 'Unknown'),
            deltaReading: String(body.orderflow.deltaReading || body.orderflow.delta || '—'),
            imbalanceNote: String(body.orderflow.imbalanceNote || body.orderflow.imbalance || '—'),
          }
        : platformState.latestOrderflow,
      latestTrendlineFib: body.trendlineFib
        ? String(body.trendlineFib)
        : platformState.latestTrendlineFib,
    };

    res.json({ ok: true, state: platformState });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Invalid webhook payload' });
  }
});

app.post('/api/platform/levels', (req, res) => {
  const { price, type, source, timeframe, label } = req.body || {};
  const numPrice = Number(price);
  if (isNaN(numPrice) || numPrice <= 0) {
    res.status(400).json({ error: 'Valid numeric price is required.' });
    return;
  }
  const newLevel: SyncedKeyLevel = {
    id: `manual-${Date.now()}`,
    price: Number(numPrice.toFixed(2)),
    type: type === 'SELL_ZONE' ? 'SELL_ZONE' : 'BUY_ZONE',
    source: source || 'MALAYSIAN_SNR',
    timeframe: timeframe === 'M5' ? 'M5' : 'M15',
    label: label || 'Pinned Platform Key Level',
    status: 'ACTIVE',
    recommendedAction: 'Watching live spot proximity & M5 orderflow trigger',
  };
  platformState = {
    ...platformState,
    connected: true,
    connectionMethod:
      platformState.connectionMethod === 'NONE'
        ? 'MANUAL'
        : platformState.connectionMethod,
    lastSyncedAt: new Date().toISOString(),
    syncedLevels: [newLevel, ...platformState.syncedLevels].slice(0, 14),
  };
  res.json(platformState);
});

app.delete('/api/platform/levels/:id', (req, res) => {
  platformState = {
    ...platformState,
    syncedLevels: platformState.syncedLevels.filter((l) => l.id !== req.params.id),
  };
  res.json(platformState);
});

app.post('/api/platform/clear', (_req, res) => {
  platformState = {
    connected: false,
    connectionMethod: 'NONE',
    lastSyncedAt: null,
    platformName: 'External Orderflow Platform',
    syncedLevels: [],
    latestOrderflow: null,
    latestTrendlineFib: null,
  };
  res.json(platformState);
});

app.get('/api/market/news-context', async (_req, res) => {
  try {
    const ai = getAiClient();
    const todayStr = new Date().toISOString().split('T')[0];

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Check today's (${todayStr}) live XAUUSD (Gold) macro context, US Dollar Index (DXY) direction, and any scheduled or just-released high-impact USD economic events (CPI, NFP, FOMC, PPI, Fed speeches, geopolitical safe-haven catalysts) affecting Gold right now. Provide a concise 4-line trader briefing stating whether today carries HIGH_IMPACT_EVENT, MODERATE, or NORMAL volatility risk for 5m/15m XAUUSD scalping.`,
      config: {
        tools: [{ googleSearch: {} }],
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });

    const text = response.text?.trim() || 'No live macro summary returned.';
    const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
    const sources: NewsSource[] = [];
    for (const chunk of chunks as any[]) {
      if (chunk?.web?.uri && chunk?.web?.title) {
        if (!sources.some((s) => s.uri === chunk.web.uri)) {
          sources.push({ title: chunk.web.title, uri: chunk.web.uri });
        }
      }
    }

    const upper = text.toUpperCase();
    const riskLevel: MacroNewsContext['riskLevel'] = upper.includes('HIGH_IMPACT_EVENT')
      ? 'HIGH_IMPACT_EVENT'
      : upper.includes('MODERATE')
      ? 'MODERATE'
      : 'NORMAL';

    const payload: MacroNewsContext = {
      summary: text,
      riskLevel,
      sources: sources.slice(0, 5),
      fetchedAt: new Date().toISOString(),
    };

    res.json(payload);
  } catch (err: any) {
    console.error('News context error:', err);
    const status = err?.status || 500;
    res.status(status).json({
      error: err?.message || 'Failed to fetch macro news context.',
    });
  }
});

function extractBase64Parts(dataUrl: string): { mimeType: string; data: string } | null {
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
  if (match) {
    return { mimeType: match[1], data: match[2] };
  }
  return null;
}

app.post('/api/analyze-setup', async (req, res) => {
  try {
    const body = req.body as SetupAnalysisRequest;
    const {
      liveFrameBase64,
      m15ImageBase64,
      m5ImageBase64,
      inputs,
      market,
      riskProfile,
      language,
    } = body;

    const ai = getAiClient();

    const langInstruction =
      language === 'si'
        ? `Write all human-readable explanations, verdictHeadline, summaries, invalidationRule, earlyCutOrderflowSignal, impulseGuardWarning, and plainActionSummary in clear, natural Sri Lankan Singlish (Romanized Sinhala mixed with standard English trading terms like "Malaysian SNR", "M15 structure", "orderflow delta", "SL", "entry", "candle close", e.g., "M15 eka thawama bearish nisa meka counter-trend buy ekak. Hadissi wenna epa — $3648.50 level eka gawa absorption aawoth witharak buy karanna."). Make it direct, crystal-clear, and protective.`
        : `Write all explanations in crisp, direct institutional trading English. Be blunt about bad setups and precise about entry and invalidation levels.`;

    const systemInstruction = `You are an elite real-time XAUUSD Orderflow & Malaysian SNR Co-Pilot directly connected to the trader's external Orderflow trading platform.
Their platform automatically renders:
1. Malaysian Support & Resistance (SNR) strong key levels (A-shape, V-shape, M-shape, W-shape, Gap levels, Breakout-Retest)
2. Auto Trendlines
3. Auto Fibonacci retracement/extension levels
4. Live Orderflow (CVD, Delta, Footprint Imbalances, Absorption)
They trade ONLY on 15-minute (M15 for direction/context) and 5-minute (M5 for entry/exit).

YOUR MISSION:
1. Read EVERY visible key price level, trendline, Fib level, and orderflow indicator from the attached live platform frame / screenshots AND combine them with the live XAUUSD spot price & synced webhook levels.
2. Answer directly:
   - Is a BUY or SELL entry suitable right now at the platform's key level, or NO ENTRY (WAIT / NO_TRADE)?
   - If YES (or pending limit/confirmation), give the EXACT numeric BUY/SELL Entry Price (\`entryPriceNumeric\` + \`entryZone\`) AND the EXACT Cut-Loss / Invalidation Exit Price (\`invalidationExitPrice\` + \`invalidationRule\`).
   - Extract up to 6 key levels visible on the platform (or active from synced levels) into \`extractedLevels\` with exact numeric \`price\`, \`type\` (\`BUY_ZONE\` or \`SELL_ZONE\`), \`source\` (\`MALAYSIAN_SNR\`, \`TRENDLINE\`, \`FIBONACCI\`, \`ORDERFLOW_POC\`), \`timeframe\` (\`M15\` or \`M5\`), \`label\`, and concise \`recommendedAction\`.
3. Protect the trader's account above all: reject mid-range gambling, counter-trend knife-catching, or < 1:1.5 R:R trades.
4. ${langInstruction}`;

    const marketSummary = market
      ? `LIVE XAUUSD REAL-TIME MARKET FEED (${market.updatedAt}):
- Spot XAUUSD: $${market.spotPrice.toFixed(2)} | ${market.spreadNote}
- Active Session: ${market.session.name} (${market.session.volatilityRisk} vol) — ${market.session.guidance}
- M15 Structure: ${market.m15.bias} | Last Close: ${market.m15.lastClose} | EMA20: ${market.m15.ema20} | EMA50: ${market.m15.ema50} | M15 ATR: $${market.m15.atr} | Note: ${market.m15.structureNote}
- M5 Momentum: ${market.m5.bias} | Last Close: ${market.m5.lastClose} | EMA20: ${market.m5.ema20} | EMA50: ${market.m5.ema50} | M5 ATR: $${market.m5.atr} | Note: ${market.m5.structureNote}
- Live Orderflow Proxy (PAXGUSDT 5m): Net Delta ${market.orderflowProxy.netDeltaPercent > 0 ? '+' : ''}${market.orderflowProxy.netDeltaPercent}% (${market.orderflowProxy.bias}), Last 5m Buyer Aggression: ${market.orderflowProxy.last5mBuyRatio}%
- Auto Market Swing Levels: ${market.keyLevels.map((l) => `${l.label}: $${l.price}`).join(' | ')}`
      : 'Live market feed unavailable — rely on attached chart frame and trader inputs.';

    const syncedStateText =
      platformState.syncedLevels.length > 0 || platformState.latestOrderflow
        ? `CONNECTED PLATFORM WEBHOOK / SYNCED LEVELS (${platformState.platformName}):
- Synced Levels: ${platformState.syncedLevels.map((l) => `${l.type} $${l.price} (${l.source} ${l.timeframe}: ${l.label})`).join(' | ') || 'None'}
- Platform Orderflow Telemetry: ${platformState.latestOrderflow ? `CVD=${platformState.latestOrderflow.cvdTrend}, Delta=${platformState.latestOrderflow.deltaReading}, Imbalance=${platformState.latestOrderflow.imbalanceNote}` : 'None'}
- Trendline/Fib Note: ${platformState.latestTrendlineFib || 'None'}`
        : 'No webhook telemetry pushed yet — extract levels directly from the live platform screen frame if attached.';

    const traderContext = `TRADER OVERRIDES & RISK PROFILE:
- Malaysian SNR State: ${inputs.snrState}
- Auto Trendline & Fib State: ${inputs.trendlineFibState}
- Orderflow / CVD Signal: ${inputs.orderflowState}
- Trader Planned Bias: ${inputs.plannedSide}
- Custom Price / Note: ${inputs.customLevelNote || 'None'}
- Account Balance: $${riskProfile.accountBalance} | Risk Per Trade: ${riskProfile.riskPercent}% ($${((riskProfile.accountBalance * riskProfile.riskPercent) / 100).toFixed(2)})`;

    const parts: any[] = [];

    if (liveFrameBase64) {
      const parsed = extractBase64Parts(liveFrameBase64);
      if (parsed) {
        parts.push({
          text: 'LIVE CONNECTED ORDERFLOW PLATFORM SCREEN FRAME (Read all prices on the Y-axis, Malaysian SNR horizontal zones, trendlines, Fib levels, and orderflow/delta indicators directly from this live view):',
        });
        parts.push({ inlineData: { mimeType: parsed.mimeType, data: parsed.data } });
      }
    }
    if (m15ImageBase64) {
      const parsed = extractBase64Parts(m15ImageBase64);
      if (parsed) {
        parts.push({ text: 'M15 STRUCTURE CHART SCREENSHOT:' });
        parts.push({ inlineData: { mimeType: parsed.mimeType, data: parsed.data } });
      }
    }
    if (m5ImageBase64) {
      const parsed = extractBase64Parts(m5ImageBase64);
      if (parsed) {
        parts.push({ text: 'M5 ENTRY & ORDERFLOW CHART SCREENSHOT:' });
        parts.push({ inlineData: { mimeType: parsed.mimeType, data: parsed.data } });
      }
    }

    parts.push({
      text: `${marketSummary}\n\n${syncedStateText}\n\n${traderContext}\n\nProvide the live Buy/Sell/Wait decision, exact numeric entry price, exact cut-loss price, and extract the visible key levels from the platform.`,
    });

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: { parts },
      config: {
        systemInstruction,
        thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            verdict: {
              type: Type.STRING,
              enum: ['ENTER_BUY', 'ENTER_SELL', 'WAIT', 'NO_TRADE'],
            },
            verdictHeadline: { type: Type.STRING },
            confluenceScore: { type: Type.INTEGER },
            m15Context: {
              type: Type.OBJECT,
              properties: {
                direction: { type: Type.STRING, enum: ['BULLISH', 'BEARISH', 'NEUTRAL'] },
                summary: { type: Type.STRING },
              },
              required: ['direction', 'summary'],
            },
            m5Trigger: {
              type: Type.OBJECT,
              properties: {
                ready: { type: Type.BOOLEAN },
                summary: { type: Type.STRING },
              },
              required: ['ready', 'summary'],
            },
            executionPlan: {
              type: Type.OBJECT,
              properties: {
                entryZone: { type: Type.STRING },
                entryPriceNumeric: { type: Type.NUMBER, nullable: true },
                invalidationExitPrice: { type: Type.NUMBER, nullable: true },
                invalidationRule: { type: Type.STRING },
                earlyCutOrderflowSignal: { type: Type.STRING },
                tp1: { type: Type.STRING },
                tp2: { type: Type.STRING },
                riskRewardRatio: { type: Type.STRING },
              },
              required: [
                'entryZone',
                'invalidationRule',
                'earlyCutOrderflowSignal',
                'tp1',
                'tp2',
                'riskRewardRatio',
              ],
            },
            chartReadings: {
              type: Type.OBJECT,
              properties: {
                malaysianSnr: { type: Type.STRING },
                trendlineAndFib: { type: Type.STRING },
                orderflowFootprint: { type: Type.STRING },
              },
              required: ['malaysianSnr', 'trendlineAndFib', 'orderflowFootprint'],
            },
            extractedLevels: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  price: { type: Type.NUMBER },
                  type: { type: Type.STRING, enum: ['BUY_ZONE', 'SELL_ZONE'] },
                  source: {
                    type: Type.STRING,
                    enum: ['MALAYSIAN_SNR', 'TRENDLINE', 'FIBONACCI', 'ORDERFLOW_POC'],
                  },
                  timeframe: { type: Type.STRING, enum: ['M15', 'M5'] },
                  label: { type: Type.STRING },
                  recommendedAction: { type: Type.STRING },
                },
                required: ['price', 'type', 'source', 'timeframe', 'label', 'recommendedAction'],
              },
            },
            impulseGuardWarning: { type: Type.STRING, nullable: true },
            checklist: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  label: { type: Type.STRING },
                  status: { type: Type.STRING, enum: ['PASS', 'WARN', 'FAIL'] },
                  detail: { type: Type.STRING },
                },
                required: ['label', 'status', 'detail'],
              },
            },
            plainActionSummary: { type: Type.STRING },
          },
          required: [
            'verdict',
            'verdictHeadline',
            'confluenceScore',
            'm15Context',
            'm5Trigger',
            'executionPlan',
            'chartReadings',
            'extractedLevels',
            'checklist',
            'plainActionSummary',
          ],
        },
      },
    });

    const rawText = (response.text ?? '{}').trim();
    const parsed = JSON.parse(rawText) as Omit<SetupAnalysisResult, 'analyzedAt'>;

    // Sync AI-extracted levels into live platformState when liveFrameBase64 or chart images were analyzed
    if (
      (liveFrameBase64 || m15ImageBase64 || m5ImageBase64) &&
      Array.isArray(parsed.extractedLevels) &&
      parsed.extractedLevels.length > 0
    ) {
      const enriched: SyncedKeyLevel[] = parsed.extractedLevels.map((lvl, idx) => ({
        ...lvl,
        id: `vision-${Date.now()}-${idx}`,
        status: 'ACTIVE',
      }));
      platformState = {
        ...platformState,
        connected: true,
        connectionMethod: liveFrameBase64 ? 'LIVE_WINDOW_VISION' : 'MANUAL',
        lastSyncedAt: new Date().toISOString(),
        syncedLevels: enriched,
        latestOrderflow: {
          cvdTrend: parsed.m15Context.direction,
          deltaReading: parsed.chartReadings.orderflowFootprint.slice(0, 80),
          imbalanceNote: parsed.executionPlan.earlyCutOrderflowSignal.slice(0, 80),
        },
        latestTrendlineFib: parsed.chartReadings.trendlineAndFib.slice(0, 100),
      };
    }

    res.json({
      ...parsed,
      analyzedAt: new Date().toISOString(),
    });
  } catch (err: any) {
    console.error('Setup analysis error:', err);
    const status = err?.status || 500;
    res.status(status).json({
      error: err?.message || 'Failed to analyze trading setup.',
    });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`XAUUSD Orderflow Guard listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
