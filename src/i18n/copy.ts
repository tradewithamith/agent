import type { LanguageMode } from '../types';

export const COPY: Record<
  LanguageMode,
  {
    navDecision: string;
    navContext: string;
    navGuard: string;
    newCheck: string;
    heroTitle: string;
    heroSub: string;
    analyzeBtn: string;
    analyzingBtn: string;
    shareScreenBtn: string;
    stopScreenBtn: string;
    autoScanOn: string;
    autoScanOff: string;
    scanNowBtn: string;
    pasteHint: string;
    m15SlotTitle: string;
    m5SlotTitle: string;
    snrLabel: string;
    trendFibLabel: string;
    orderflowLabel: string;
    sideLabel: string;
    noteLabel: string;
    notePlaceholder: string;
    verdictEmptyTitle: string;
    verdictEmptyDesc: string;
    entryZoneTitle: string;
    exitZoneTitle: string;
    earlyCutLabel: string;
    targetsTitle: string;
    lotCalcTitle: string;
    m15ContextTitle: string;
    m5TriggerTitle: string;
    platformReadTitle: string;
    checklistTitle: string;
    accountLockedTitle: string;
    macroCheckBtn: string;
    macroLoading: string;
    syncedLevelsTitle: string;
  }
> = {
  si: {
    navDecision: 'Live Decision Desk',
    navContext: 'M15 / M5 Live Chart',
    navGuard: 'Account Guard',
    newCheck: 'Reset Feed',
    heroTitle: 'XAUUSD Live Orderflow & Key-Level Co-Pilot',
    heroSub: 'Obe orderflow platform eka connect karala key levels, Buy/Sell entry price saha real-time market direction live balanna.',
    analyzeBtn: 'Read Platform & Check Entry Now',
    analyzingBtn: 'Live Platform & Market Read Wenawa...',
    shareScreenBtn: 'Connect Orderflow Platform',
    stopScreenBtn: 'Disconnect Platform',
    autoScanOn: 'Auto-Read Active (15s)',
    autoScanOff: 'Enable Auto-Read (15s)',
    scanNowBtn: 'Read Live Frame Now',
    pasteHint: 'Live platform window eka connect karanna, nattam Webhook / Ctrl+V screenshot ekakin levels sync karanna',
    m15SlotTitle: '15 Min (M15) Chart Backup',
    m5SlotTitle: '5 Min (M5) Chart Backup',
    snrLabel: 'Malaysian SNR Level State',
    trendFibLabel: 'Auto Trendline & Fib',
    orderflowLabel: 'Orderflow / CVD Signal',
    sideLabel: 'Oya Balana Side Eka',
    noteLabel: 'Extra Level / Note (Optional)',
    notePlaceholder: 'Ex: 3652.50 fresh A-shape level eka...',
    verdictEmptyTitle: 'Obe Orderflow Platform Eka Connect Karanna',
    verdictEmptyDesc: '"Connect Orderflow Platform" click karala obe trading window eka select karanna (ho Webhook haraha key levels push karanna). Eeta passe meka live chart eka kiyawala Buy/No-Buy saha exact entry price denawa.',
    entryZoneTitle: 'Live Entry Price (Ganna Thena)',
    exitZoneTitle: 'Cut-Loss Exit (Galawanna Thena)',
    earlyCutLabel: 'Orderflow Flip Early Exit',
    targetsTitle: 'Targets (TP) & R:R',
    lotCalcTitle: 'Safe Lot Size (Account Protect)',
    m15ContextTitle: '15 Min (M15) Real Direction',
    m5TriggerTitle: '5 Min (M5) Execution Trigger',
    platformReadTitle: 'Synced Platform Reading',
    checklistTitle: 'Confluence Checklist',
    accountLockedTitle: 'Account Guard Lock Active',
    macroCheckBtn: 'Check Live USD / Gold News',
    macroLoading: 'Live macro news check wenawa...',
    syncedLevelsTitle: 'Platform Key Levels — Live Spot Distance',
  },
  en: {
    navDecision: 'Live Decision Desk',
    navContext: 'M15 / M5 Live Chart',
    navGuard: 'Account Guard',
    newCheck: 'Reset Feed',
    heroTitle: 'XAUUSD Live Orderflow & Key-Level Co-Pilot',
    heroSub: 'Connect your orderflow platform to read Malaysian SNR key levels, live Buy/No-Buy verdicts, and exact entry prices in real time.',
    analyzeBtn: 'Read Platform & Check Entry Now',
    analyzingBtn: 'Reading Live Platform & Market...',
    shareScreenBtn: 'Connect Orderflow Platform',
    stopScreenBtn: 'Disconnect Platform',
    autoScanOn: 'Auto-Read Active (15s)',
    autoScanOff: 'Enable Auto-Read (15s)',
    scanNowBtn: 'Read Live Frame Now',
    pasteHint: 'Connect your live orderflow window, push via Webhook API, or paste a chart screenshot with Ctrl+V',
    m15SlotTitle: '15 Min (M15) Chart Backup',
    m5SlotTitle: '5 Min (M5) Chart Backup',
    snrLabel: 'Malaysian SNR Level State',
    trendFibLabel: 'Auto Trendline & Fibonacci',
    orderflowLabel: 'Orderflow / CVD Signal',
    sideLabel: 'Planned Trade Side',
    noteLabel: 'Specific Price Level or Note',
    notePlaceholder: 'e.g., Fresh M15 A-shape resistance at 3652.50...',
    verdictEmptyTitle: 'Connect Your Orderflow Platform',
    verdictEmptyDesc: 'Click "Connect Orderflow Platform" to link your trading window (or push key levels via the Webhook API). The co-pilot will read your levels against live XAUUSD price action and output Buy/No-Buy and exact entry prices.',
    entryZoneTitle: 'Live Entry Price',
    exitZoneTitle: 'Invalidation / Cut-Loss Exit',
    earlyCutLabel: 'Orderflow Early Exit Trigger',
    targetsTitle: 'Targets & Risk:Reward',
    lotCalcTitle: 'Safe Position Size',
    m15ContextTitle: '15 Min (M15) Market Direction',
    m5TriggerTitle: '5 Min (M5) Entry Trigger',
    platformReadTitle: 'Synced Platform Reading',
    checklistTitle: 'Confluence Checklist',
    accountLockedTitle: 'Account Guard Lock Active',
    macroCheckBtn: 'Check Live USD / Gold News',
    macroLoading: 'Checking live macro drivers...',
    syncedLevelsTitle: 'Platform Key Levels — Live Spot Distance',
  },
};
