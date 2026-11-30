export type LanguageMode = 'si' | 'en';

export interface Candle {
  time: number; // unix seconds
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  deltaProxy?: number; // positive = net buyer aggression, negative = net seller aggression
}

export interface KeyLevel {
  price: number;
  type: 'resistance' | 'support' | 'session_high' | 'session_low';
  label: string;
  strength: 'strong' | 'moderate';
}

export interface SyncedKeyLevel {
  id: string;
  price: number;
  zoneEnd?: number | null;
  type: 'BUY_ZONE' | 'SELL_ZONE';
  source: 'MALAYSIAN_SNR' | 'TRENDLINE' | 'FIBONACCI' | 'ORDERFLOW_POC';
  timeframe: 'M15' | 'M5';
  label: string;
  status: 'ACTIVE' | 'APPROACHING' | 'AT_LEVEL' | 'BROKEN';
  recommendedAction: string;
}

export interface PlatformTelemetryState {
  connected: boolean;
  connectionMethod: 'LIVE_WINDOW_VISION' | 'WEBHOOK_API' | 'MANUAL' | 'NONE';
  lastSyncedAt: string | null;
  platformName: string;
  syncedLevels: SyncedKeyLevel[];
  latestOrderflow: {
    cvdTrend: string;
    deltaReading: string;
    imbalanceNote: string;
  } | null;
  latestTrendlineFib: string | null;
}

export interface TimeframeAnalysis {
  timeframe: '15m' | '5m';
  bias: 'BULLISH' | 'BEARISH' | 'RANGING';
  structureNote: string;
  ema20: number;
  ema50: number;
  atr: number;
  lastClose: number;
  candles: Candle[];
}

export interface MarketSnapshot {
  symbol: string;
  spotPrice: number;
  futuresPrice: number;
  spreadNote: string;
  updatedAt: string;
  session: {
    name: 'ASIAN' | 'LONDON' | 'LONDON_NY_OVERLAP' | 'NEW_YORK' | 'LATE_NY';
    volatilityRisk: 'LOW' | 'NORMAL' | 'HIGH';
    guidance: string;
  };
  orderflowProxy: {
    netDeltaPercent: number; // -100 to +100
    bias: 'BUY_AGGRESSION' | 'SELL_AGGRESSION' | 'BALANCED';
    last5mBuyRatio: number; // 0 to 100
  };
  m15: TimeframeAnalysis;
  m5: TimeframeAnalysis;
  keyLevels: KeyLevel[];
}

export type MalaysianSnrState =
  | 'fresh_zone'
  | 'breakout_retest'
  | 'tested_multiple'
  | 'mid_range';

export type TrendlineFibState =
  | 'golden_confluence'
  | 'trendline_bounce'
  | 'broken_extended'
  | 'conflicting';

export type OrderflowState =
  | 'absorption_flip'
  | 'stacked_imbalance'
  | 'exhaustion_divergence'
  | 'chasing_thin';

export type PlannedSide = 'BUY' | 'SELL' | 'UNSURE';

export interface PlatformInputs {
  snrState: MalaysianSnrState;
  trendlineFibState: TrendlineFibState;
  orderflowState: OrderflowState;
  plannedSide: PlannedSide;
  customLevelNote: string;
}

export interface RiskProfile {
  accountBalance: number;
  riskPercent: number;
  dailyLossLimitPercent: number;
  maxLossesPerDay: number;
  cooldownMinutes: number;
}

export interface SetupAnalysisRequest {
  liveFrameBase64?: string | null;
  m15ImageBase64?: string | null;
  m5ImageBase64?: string | null;
  inputs: PlatformInputs;
  market: MarketSnapshot | null;
  platformState?: PlatformTelemetryState | null;
  riskProfile: RiskProfile;
  language: LanguageMode;
}

export type TradeVerdict = 'ENTER_BUY' | 'ENTER_SELL' | 'WAIT' | 'NO_TRADE';

export interface ChecklistItem {
  label: string;
  status: 'PASS' | 'WARN' | 'FAIL';
  detail: string;
}

export interface SetupAnalysisResult {
  verdict: TradeVerdict;
  verdictHeadline: string;
  confluenceScore: number;
  m15Context: {
    direction: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
    summary: string;
  };
  m5Trigger: {
    ready: boolean;
    summary: string;
  };
  executionPlan: {
    entryZone: string;
    entryPriceNumeric: number | null;
    invalidationExitPrice: number | null;
    invalidationRule: string;
    earlyCutOrderflowSignal: string;
    tp1: string;
    tp2: string;
    riskRewardRatio: string;
  };
  chartReadings: {
    malaysianSnr: string;
    trendlineAndFib: string;
    orderflowFootprint: string;
  };
  extractedLevels: SyncedKeyLevel[];
  impulseGuardWarning: string | null;
  checklist: ChecklistItem[];
  plainActionSummary: string;
  analyzedAt: string;
}

export interface NewsSource {
  title: string;
  uri: string;
}

export interface MacroNewsContext {
  summary: string;
  riskLevel: 'HIGH_IMPACT_EVENT' | 'MODERATE' | 'NORMAL';
  sources: NewsSource[];
  fetchedAt: string;
}

export interface JournalEntry {
  id: string;
  timestamp: string;
  verdict: TradeVerdict;
  side: 'BUY' | 'SELL' | 'SKIPPED';
  entryPrice: string;
  exitPrice: string;
  lotSize: number;
  pnlUsd: number;
  followedGuardrail: boolean;
  note: string;
}
