import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  ClipboardPaste,
  Copy,
  Link2,
  Monitor,
  MonitorOff,
  Play,
  Plus,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  LanguageMode,
  MalaysianSnrState,
  OrderflowState,
  PlannedSide,
  PlatformInputs,
  PlatformTelemetryState,
  TrendlineFibState,
} from '../types';
import { COPY } from '../i18n/copy';

interface PlatformCapturePanelProps {
  language: LanguageMode;
  m15Image: string | null;
  m5Image: string | null;
  onSetM15Image: (img: string | null) => void;
  onSetM5Image: (img: string | null) => void;
  inputs: PlatformInputs;
  onChangeInputs: (next: PlatformInputs) => void;
  onAnalyze: (liveFrameBase64?: string | null) => void;
  analyzing: boolean;
  isAccountLocked: boolean;
  platformState: PlatformTelemetryState;
  onAddPinnedLevel: (lvl: {
    price: number;
    type: 'BUY_ZONE' | 'SELL_ZONE';
    source: 'MALAYSIAN_SNR' | 'TRENDLINE' | 'FIBONACCI' | 'ORDERFLOW_POC';
    timeframe: 'M15' | 'M5';
    label: string;
  }) => void;
  onClearPlatformState: () => void;
}

export const PlatformCapturePanel: React.FC<PlatformCapturePanelProps> = ({
  language,
  m15Image,
  m5Image,
  onSetM15Image,
  onSetM5Image,
  inputs,
  onChangeInputs,
  onAnalyze,
  analyzing,
  isAccountLocked,
  platformState,
  onAddPinnedLevel,
  onClearPlatformState,
}) => {
  const t = COPY[language];
  const [connectMode, setConnectMode] = useState<'window' | 'webhook' | 'manual'>('window');
  const [pasteTarget, setPasteTarget] = useState<'m15' | 'm5'>('m5');
  const [streamActive, setStreamActive] = useState(false);
  const [autoMonitor, setAutoMonitor] = useState(false);
  const [autoCountdown, setAutoCountdown] = useState(15);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [copiedWebhook, setCopiedWebhook] = useState(false);

  // Quick-pin level state
  const [pinPrice, setPinPrice] = useState('');
  const [pinType, setPinType] = useState<'BUY_ZONE' | 'SELL_ZONE'>('BUY_ZONE');
  const [pinSource, setPinSource] = useState<'MALAYSIAN_SNR' | 'TRENDLINE' | 'FIBONACCI' | 'ORDERFLOW_POC'>('MALAYSIAN_SNR');
  const [pinLabel, setPinLabel] = useState('');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const analyzingRef = useRef(analyzing);
  analyzingRef.current = analyzing;

  const captureVideoFrame = useCallback((): string | null => {
    const video = videoRef.current;
    if (!video || !streamActive || video.videoWidth === 0) return null;
    const canvas = document.createElement('canvas');
    const maxW = 1440;
    const scale = Math.min(1, maxW / video.videoWidth);
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.88);
  }, [streamActive]);

  // Auto-read loop every 15 seconds when Live Window + Auto-Monitor are active
  useEffect(() => {
    if (!streamActive || !autoMonitor) {
      setAutoCountdown(15);
      return;
    }

    const tick = setInterval(() => {
      setAutoCountdown((prev) => {
        if (prev <= 1) {
          if (!analyzingRef.current && !document.hidden) {
            const frame = captureVideoFrame();
            if (frame) {
              onAnalyze(frame);
            }
          }
          return 15;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(tick);
  }, [streamActive, autoMonitor, captureVideoFrame, onAnalyze]);

  // Global Ctrl+V clipboard paste listener for chart screenshots
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (!file) continue;
          const reader = new FileReader();
          reader.onload = () => {
            if (typeof reader.result === 'string') {
              if (pasteTarget === 'm15') {
                onSetM15Image(reader.result);
              } else {
                onSetM5Image(reader.result);
              }
            }
          };
          reader.readAsDataURL(file);
          break;
        }
      }
    };

    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [pasteTarget, onSetM15Image, onSetM5Image]);

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((tr) => tr.stop());
      }
    };
  }, []);

  const startScreenShare = async () => {
    setStreamError(null);
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setStreamError(
        language === 'si'
          ? 'Me browser frame eke direct screen share block wela. Webhook tab eka ho Ctrl+V paste use karanna.'
          : 'Screen capture is blocked in this embedded frame. Use the Webhook API tab or Ctrl+V paste.'
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: 5 },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      stream.getVideoTracks()[0].onended = () => {
        setStreamActive(false);
        setAutoMonitor(false);
        streamRef.current = null;
      };
      setStreamActive(true);
      setAutoMonitor(true);
      setTimeout(() => {
        const frame = captureVideoFrame();
        if (frame) onAnalyze(frame);
      }, 600);
    } catch {
      setStreamError(
        language === 'si'
          ? 'Platform window eka select kare naha. Webhook Bridge ho Ctrl+V paste use karanna.'
          : 'Window selection was cancelled. You can also connect via the Webhook API tab or Ctrl+V paste.'
      );
    }
  };

  const stopScreenShare = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    setAutoMonitor(false);
    setStreamActive(false);
  };

  const handleScanNow = () => {
    if (streamActive) {
      const frame = captureVideoFrame();
      onAnalyze(frame);
    } else {
      onAnalyze(null);
    }
  };

  const handleFile = (file: File, target: 'm15' | 'm5') => {
    if (!file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        if (target === 'm15') onSetM15Image(reader.result);
        else onSetM5Image(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const webhookUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/api/platform/webhook`
      : '/api/platform/webhook';

  const sampleWebhookPayload = JSON.stringify(
    {
      platformName: 'My Orderflow Platform',
      trendlineFib: 'M15 Ascending TL + 0.618 Fib at 3648.50',
      orderflow: {
        cvdTrend: 'Bullish Absorption',
        deltaReading: '+420 contracts at 3648.50',
        imbalanceNote: 'Stacked Buy Imbalance 3649.00',
      },
      keyLevels: [
        {
          price: 3648.5,
          type: 'BUY_ZONE',
          source: 'MALAYSIAN_SNR',
          timeframe: 'M15',
          label: 'Fresh Malaysian V-Shape Support',
        },
        {
          price: 3658.2,
          type: 'SELL_ZONE',
          source: 'MALAYSIAN_SNR',
          timeframe: 'M15',
          label: 'M15 A-Shape Resistance',
        },
      ],
    },
    null,
    2
  );

  const copyWebhook = async () => {
    try {
      await navigator.clipboard.writeText(
        `fetch("${webhookUrl}", {\n  method: "POST",\n  headers: { "Content-Type": "application/json" },\n  body: JSON.stringify(${sampleWebhookPayload})\n});`
      );
      setCopiedWebhook(true);
      setTimeout(() => setCopiedWebhook(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleQuickPin = (e: React.FormEvent) => {
    e.preventDefault();
    const num = parseFloat(pinPrice);
    if (isNaN(num) || num <= 0) return;
    onAddPinnedLevel({
      price: num,
      type: pinType,
      source: pinSource,
      timeframe: 'M15',
      label: pinLabel.trim() || `${pinSource.replace('_', ' ')} @ ${num.toFixed(2)}`,
    });
    setPinPrice('');
    setPinLabel('');
  };

  const snrOptions: { value: MalaysianSnrState; label: string }[] = [
    { value: 'fresh_zone', label: 'Fresh A/V Zone' },
    { value: 'breakout_retest', label: 'Breakout & Retest' },
    { value: 'tested_multiple', label: 'Tested 3+ Times' },
    { value: 'mid_range', label: 'Mid-Range / Weak' },
  ];

  const trendFibOptions: { value: TrendlineFibState; label: string }[] = [
    { value: 'golden_confluence', label: 'Fib 0.5–0.618 + TL' },
    { value: 'trendline_bounce', label: 'Trendline Bounce' },
    { value: 'broken_extended', label: 'Extended / Late' },
    { value: 'conflicting', label: 'Conflicting' },
  ];

  const orderflowOptions: { value: OrderflowState; label: string }[] = [
    { value: 'absorption_flip', label: 'Absorption + Flip' },
    { value: 'stacked_imbalance', label: 'Stacked Imbalance' },
    { value: 'exhaustion_divergence', label: 'CVD Divergence' },
    { value: 'chasing_thin', label: 'Chasing / Thin Vol' },
  ];

  const sideOptions: { value: PlannedSide; label: string }[] = [
    { value: 'BUY', label: 'Buy' },
    { value: 'SELL', label: 'Sell' },
    { value: 'UNSURE', label: 'Auto Decide' },
  ];

  return (
    <section className="rounded-xl border border-[#1E2636] bg-[#121722] p-5 flex flex-col gap-5">
      {/* Header + Connection Mode Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#1E2636]">
        <div>
          <h2 className="text-base font-semibold text-slate-100">
            01. Orderflow Platform Connection
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">{t.pasteHint}</p>
        </div>

        <div className="flex items-center p-1 bg-[#0B0E14] border border-[#1E2636] rounded-lg">
          <button
            type="button"
            onClick={() => setConnectMode('window')}
            className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              connectMode === 'window'
                ? 'bg-[#1E2738] text-amber-300'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Live Window
          </button>
          <button
            type="button"
            onClick={() => setConnectMode('webhook')}
            className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              connectMode === 'webhook'
                ? 'bg-[#1E2738] text-amber-300'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Webhook / API
          </button>
          <button
            type="button"
            onClick={() => setConnectMode('manual')}
            className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              connectMode === 'manual'
                ? 'bg-[#1E2738] text-amber-300'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Screenshots
          </button>
        </div>
      </div>

      {/* Mode 1: Live Window Vision Connection */}
      {connectMode === 'window' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {streamActive ? (
              <div className="flex flex-wrap items-center gap-2 w-full justify-between">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setAutoMonitor((v) => !v)}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                      autoMonitor
                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                        : 'bg-[#171E2C] border-[#283247] text-slate-300'
                    }`}
                  >
                    {autoMonitor ? (
                      <Square className="w-3 h-3" />
                    ) : (
                      <Play className="w-3 h-3" />
                    )}
                    {autoMonitor
                      ? `${t.autoScanOn} · ${autoCountdown}s`
                      : t.autoScanOff}
                  </button>
                  <button
                    type="button"
                    onClick={handleScanNow}
                    disabled={analyzing}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 transition-colors whitespace-nowrap"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    {t.scanNowBtn}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={stopScreenShare}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-rose-500/40 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20 transition-colors whitespace-nowrap"
                >
                  <MonitorOff className="w-3.5 h-3.5" />
                  {t.stopScreenBtn}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={startScreenShare}
                className="w-full py-3 px-4 inline-flex items-center justify-center gap-2 text-xs font-semibold rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20 transition-colors"
              >
                <Monitor className="w-4 h-4" />
                {t.shareScreenBtn}
              </button>
            )}
          </div>

          {streamError && (
            <p className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg px-3 py-2">
              {streamError}
            </p>
          )}

          {/* Live Video Preview Frame */}
          <div
            className={`rounded-lg border border-[#1E2636] bg-[#0B0E14] overflow-hidden ${
              streamActive ? 'block' : 'hidden'
            }`}
          >
            <div className="px-3 py-1.5 bg-[#0E131D] border-b border-[#1E2636] flex items-center justify-between text-[11px] font-mono text-slate-400">
              <span>Connected Platform Live Feed</span>
              <span className="text-emerald-400">
                {autoMonitor ? `Auto-reading every 15s (${autoCountdown}s)` : 'Paused'}
              </span>
            </div>
            <video
              ref={videoRef}
              muted
              playsInline
              className="w-full max-h-56 object-contain bg-black"
            />
          </div>

          {!streamActive && (
            <div className="rounded-lg border border-dashed border-[#283247] bg-[#0E131D] p-4 text-xs text-slate-400 space-y-1.5">
              <div className="font-medium text-slate-200">
                {language === 'si'
                  ? 'Live Connect Wena Vidiha:'
                  : 'How Live Window Connection Works:'}
              </div>
              <p className="leading-relaxed">
                {language === 'si'
                  ? '"Connect Orderflow Platform" click karala oyage anith browser tab eka ho trading window eka select karanna. Meka auto 15s walata sarayak chart eke Malaysian SNR key levels, Trendline, Fib saha Orderflow kiyawala Buy/No-Buy saha exact entry price update karanawa.'
                  : 'Select your open orderflow trading tab or desktop window. Every 15 seconds, the co-pilot reads your Malaysian SNR key levels, trendlines, Fibs, and orderflow delta against live XAUUSD spot price.'}
              </p>
            </div>
          )}
        </div>
      )}

      {/* Mode 2: Direct Webhook / API Bridge + Quick Level Pin */}
      {connectMode === 'webhook' && (
        <div className="space-y-4">
          <div className="rounded-lg border border-[#1E2636] bg-[#0E131D] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                <Link2 className="w-3.5 h-3.5 text-amber-400" />
                <span>Live Webhook Endpoint (POST JSON)</span>
              </div>
              <button
                type="button"
                onClick={copyWebhook}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded border border-[#283247] text-slate-300 hover:bg-[#1A2233]"
              >
                {copiedWebhook ? (
                  <Check className="w-3 h-3 text-emerald-400" />
                ) : (
                  <Copy className="w-3 h-3" />
                )}
                {copiedWebhook ? 'Copied JS Snippet' : 'Copy JS Connector'}
              </button>
            </div>

            <div className="font-mono text-[11px] text-amber-300 bg-[#0B0E14] border border-[#1E2636] rounded px-2.5 py-1.5 break-all">
              POST {webhookUrl}
            </div>

            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>
                Status:{' '}
                <span
                  className={
                    platformState.connected
                      ? 'text-emerald-400 font-medium'
                      : 'text-slate-300'
                  }
                >
                  {platformState.connected
                    ? `${platformState.connectionMethod} (${platformState.syncedLevels.length} levels)`
                    : 'Waiting for payload'}
                </span>
              </span>
              {platformState.syncedLevels.length > 0 && (
                <button
                  type="button"
                  onClick={onClearPlatformState}
                  className="text-rose-400 hover:text-rose-300"
                >
                  Clear Synced Levels
                </button>
              )}
            </div>
          </div>

          {/* Quick-Pin a Key Level directly from their Orderflow Platform */}
          <form
            onSubmit={handleQuickPin}
            className="rounded-lg border border-[#1E2636] bg-[#0E131D] p-3.5 space-y-2.5"
          >
            <div className="text-xs font-semibold text-slate-200">
              Quick-Pin Key Level from Your Platform
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <input
                type="number"
                step="0.01"
                required
                value={pinPrice}
                onChange={(e) => setPinPrice(e.target.value)}
                placeholder="Price (3650.50)"
                className="px-2.5 py-1.5 text-xs font-mono rounded bg-[#0B0E14] border border-[#283247] text-slate-100 tabular-nums focus:outline-none focus:border-amber-500/60"
              />
              <select
                value={pinType}
                onChange={(e) => setPinType(e.target.value as any)}
                className="px-2 py-1.5 text-xs rounded bg-[#0B0E14] border border-[#283247] text-slate-100 focus:outline-none"
              >
                <option value="BUY_ZONE">BUY Zone (Support)</option>
                <option value="SELL_ZONE">SELL Zone (Resist)</option>
              </select>
              <select
                value={pinSource}
                onChange={(e) => setPinSource(e.target.value as any)}
                className="px-2 py-1.5 text-xs rounded bg-[#0B0E14] border border-[#283247] text-slate-100 focus:outline-none"
              >
                <option value="MALAYSIAN_SNR">Malaysian SNR</option>
                <option value="TRENDLINE">Auto Trendline</option>
                <option value="FIBONACCI">Auto Fibonacci</option>
                <option value="ORDERFLOW_POC">Orderflow POC</option>
              </select>
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1 px-3 py-1.5 text-xs font-semibold rounded bg-amber-500 hover:bg-amber-400 text-slate-950 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                Watch Level
              </button>
            </div>
            <input
              type="text"
              value={pinLabel}
              onChange={(e) => setPinLabel(e.target.value)}
              placeholder="Label (e.g., Fresh M15 A-Shape + 0.618 Fib)"
              className="w-full px-2.5 py-1.5 text-xs rounded bg-[#0B0E14] border border-[#283247] text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500/60"
            />
          </form>
        </div>
      )}

      {/* Mode 3: Screenshot / Ctrl+V Slots */}
      {connectMode === 'manual' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {(
            [
              ['m15', t.m15SlotTitle, m15Image, () => onSetM15Image(null)],
              ['m5', t.m5SlotTitle, m5Image, () => onSetM5Image(null)],
            ] as const
          ).map(([target, title, image, onClear]) => {
            const isActiveTarget = pasteTarget === target;
            return (
              <div
                key={target}
                onClick={() => setPasteTarget(target)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const file = e.dataTransfer.files?.[0];
                  if (file) handleFile(file, target);
                }}
                className={`rounded-lg border p-3 transition-colors cursor-pointer ${
                  isActiveTarget
                    ? 'border-amber-500/60 bg-[#141B29]'
                    : 'border-[#1E2636] bg-[#0E131D] hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-xs font-semibold text-slate-200 truncate">
                    {title}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <label
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded border border-[#283247] text-slate-300 hover:bg-[#1A2233] cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Upload
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) handleFile(file, target);
                        }}
                      />
                    </label>
                    {image && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onClear();
                        }}
                        className="p-1 text-slate-400 hover:text-rose-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                {image ? (
                  <img
                    src={image}
                    alt={title}
                    className="w-full h-32 object-cover rounded border border-[#1E2636]"
                  />
                ) : (
                  <div className="h-20 flex flex-col items-center justify-center text-center rounded border border-dashed border-[#283247] px-3 text-xs text-slate-400">
                    <ClipboardPaste className="w-4 h-4 mb-1 text-slate-500" />
                    <span>
                      {isActiveTarget
                        ? 'Ctrl+V to paste screenshot'
                        : 'Click to select for Ctrl+V'}
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Compact Platform State Selectors */}
      <div className="space-y-3 pt-1">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              {t.snrLabel}
            </label>
            <select
              value={inputs.snrState}
              onChange={(e) =>
                onChangeInputs({
                  ...inputs,
                  snrState: e.target.value as MalaysianSnrState,
                })
              }
              className="w-full px-3 py-2 text-xs rounded-lg bg-[#0B0E14] border border-[#1E2636] text-slate-100 focus:outline-none focus:border-amber-500/60"
            >
              {snrOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              {t.trendFibLabel}
            </label>
            <select
              value={inputs.trendlineFibState}
              onChange={(e) =>
                onChangeInputs({
                  ...inputs,
                  trendlineFibState: e.target.value as TrendlineFibState,
                })
              }
              className="w-full px-3 py-2 text-xs rounded-lg bg-[#0B0E14] border border-[#1E2636] text-slate-100 focus:outline-none focus:border-amber-500/60"
            >
              {trendFibOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              {t.orderflowLabel}
            </label>
            <select
              value={inputs.orderflowState}
              onChange={(e) =>
                onChangeInputs({
                  ...inputs,
                  orderflowState: e.target.value as OrderflowState,
                })
              }
              className="w-full px-3 py-2 text-xs rounded-lg bg-[#0B0E14] border border-[#1E2636] text-slate-100 focus:outline-none focus:border-amber-500/60"
            >
              {orderflowOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              {t.sideLabel}
            </label>
            <div className="grid grid-cols-3 gap-1 p-1 bg-[#0B0E14] rounded-lg border border-[#1E2636]">
              {sideOptions.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() =>
                    onChangeInputs({ ...inputs, plannedSide: opt.value })
                  }
                  className={`py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    inputs.plannedSide === opt.value
                      ? opt.value === 'BUY'
                        ? 'bg-emerald-600/25 text-emerald-300 border border-emerald-500/50'
                        : opt.value === 'SELL'
                        ? 'bg-rose-600/25 text-rose-300 border border-rose-500/50'
                        : 'bg-[#1E2738] text-amber-300 border border-amber-500/40'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div>
          <input
            type="text"
            value={inputs.customLevelNote}
            onChange={(e) =>
              onChangeInputs({ ...inputs, customLevelNote: e.target.value })
            }
            placeholder={t.notePlaceholder}
            className="w-full px-3 py-2 text-xs rounded-lg bg-[#0B0E14] border border-[#1E2636] text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500/60"
          />
        </div>
      </div>

      {/* Primary Action */}
      <button
        type="button"
        disabled={analyzing}
        onClick={handleScanNow}
        className={`w-full py-3 px-4 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
          analyzing
            ? 'bg-amber-500/40 text-slate-950 cursor-wait'
            : isAccountLocked
            ? 'bg-rose-600 hover:bg-rose-500 text-white'
            : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
        }`}
      >
        {analyzing ? t.analyzingBtn : t.analyzeBtn}
      </button>
    </section>
  );
};
