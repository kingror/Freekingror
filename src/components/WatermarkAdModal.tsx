import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Crown,
  Film,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  GOOGLE_ADMOB_REWARDED_VIDEO_TEST_ID,
  getGoogleTestAdUnit,
  loadGoogleImaSdk,
  recordVideoAdRewardCompleted,
} from '../engine/googleAds';

interface WatermarkAdModalProps {
  open: boolean;
  onClose: () => void;
  onAdCompleted: (adUnitId: string) => void;
}

const REWARDED_AD_DURATION_SEC = 5;

export const WatermarkAdModal: React.FC<WatermarkAdModalProps> = ({
  open,
  onClose,
  onAdCompleted,
}) => {
  const unit = getGoogleTestAdUnit('rewarded');
  const [countdown, setCountdown] = useState<number>(REWARDED_AD_DURATION_SEC);
  const [sdkStatus, setSdkStatus] = useState<'initializing' | 'ima-live' | 'vast-preview'>(
    'initializing'
  );
  const [muted, setMuted] = useState<boolean>(true);
  const [adFinished, setAdFinished] = useState<boolean>(false);

  const adContainerRef = useRef<HTMLDivElement | null>(null);
  const videoStubRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rewardClaimedRef = useRef(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    rewardClaimedRef.current = false;
    setSdkStatus('initializing');
    setCountdown(REWARDED_AD_DURATION_SEC);
    setAdFinished(false);

    let adsManager: { destroy?: () => void } | null = null;
    let adsLoader: { destroy?: () => void } | null = null;

    const initIma = async () => {
      const ok = await loadGoogleImaSdk(2200);
      if (cancelled) return;

      const googleObj = (
        window as unknown as {
          google?: {
            ima?: {
              AdDisplayContainer: new (container: HTMLElement, video: HTMLVideoElement) => {
                initialize: () => void;
              };
              AdsLoader: new (container: unknown) => {
                addEventListener: (
                  event: string,
                  cb: (ev: unknown) => void,
                  capture?: boolean
                ) => void;
                requestAds: (req: unknown) => void;
                destroy?: () => void;
              };
              AdsRequest: new () => {
                adTagUrl: string;
                linearAdSlotWidth: number;
                linearAdSlotHeight: number;
              };
              AdsManagerLoadedEvent: { Type: { ADS_MANAGER_LOADED: string } };
              AdErrorEvent: { Type: { AD_ERROR: string } };
              AdEvent: { Type: { COMPLETE: string; STARTED: string } };
              ViewMode: { NORMAL: number };
            };
          };
        }
      ).google;

      if (!ok || !googleObj?.ima || !adContainerRef.current || !videoStubRef.current) {
        setSdkStatus('vast-preview');
        return;
      }

      try {
        const ima = googleObj.ima;
        const slotW = Math.max(300, adContainerRef.current.clientWidth || 416);
        const slotH = Math.max(160, adContainerRef.current.clientHeight || 176);

        const displayContainer = new ima.AdDisplayContainer(
          adContainerRef.current,
          videoStubRef.current
        );
        displayContainer.initialize();
        const loader = new ima.AdsLoader(displayContainer);
        adsLoader = loader;

        loader.addEventListener(ima.AdsManagerLoadedEvent.Type.ADS_MANAGER_LOADED, (ev: unknown) => {
          if (cancelled) return;
          const loadedEv = ev as {
            getAdsManager: (v: HTMLVideoElement) => {
              init: (w: number, h: number, mode: number) => void;
              start: () => void;
              addEventListener: (t: string, cb: () => void) => void;
              destroy?: () => void;
            };
          };
          const mgr = loadedEv.getAdsManager(videoStubRef.current!);
          adsManager = mgr;
          mgr.addEventListener(ima.AdEvent.Type.STARTED, () => {
            if (!cancelled) setSdkStatus('ima-live');
          });
          mgr.addEventListener(ima.AdEvent.Type.COMPLETE, () => {
            if (!cancelled) {
              setCountdown(0);
              setAdFinished(true);
            }
          });
          mgr.init(slotW, slotH, ima.ViewMode.NORMAL);
          mgr.start();
          setSdkStatus('ima-live');
        });

        loader.addEventListener(ima.AdErrorEvent.Type.AD_ERROR, () => {
          if (!cancelled) setSdkStatus('vast-preview');
        });

        const req = new ima.AdsRequest();
        req.adTagUrl = `${unit.vastTagUrl}${Date.now()}`;
        req.linearAdSlotWidth = slotW;
        req.linearAdSlotHeight = slotH;
        loader.requestAds(req);
      } catch {
        setSdkStatus('vast-preview');
      }
    };

    initIma();

    return () => {
      cancelled = true;
      try {
        adsManager?.destroy?.();
        adsLoader?.destroy?.();
      } catch {
        // Ignore cleanup exceptions
      }
    };
  }, [open, unit.vastTagUrl]);

  // Strict video ad countdown: user must watch until 0s before removing RORN STUDIO logo
  useEffect(() => {
    if (!open || adFinished) return;
    const deadline = Date.now() + REWARDED_AD_DURATION_SEC * 1000;
    const timer = window.setInterval(() => {
      const rem = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setCountdown(rem);
      if (rem <= 0) {
        setAdFinished(true);
        window.clearInterval(timer);
      }
    }, 150);
    return () => window.clearInterval(timer);
  }, [open, adFinished]);

  // Smooth animated VAST video ad fallback preview
  useEffect(() => {
    if (!open || sdkStatus === 'ima-live') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    const start = performance.now();
    let lastDraw = 0;
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      if (now - lastDraw < 48) return;
      lastDraw = now;
      const t = (now - start) / 1000;
      const w = canvas.width;
      const h = canvas.height;

      const grad = ctx.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, '#090f1e');
      grad.addColorStop(0.5, '#13203b');
      grad.addColorStop(1, '#070a12');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = 'rgba(56, 189, 248, 0.42)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let x = 0; x <= w; x += 12) {
        const y = h * 0.56 + Math.sin(x * 0.025 + t * 3.1) * 18;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      ctx.fillStyle = '#f8fafc';
      ctx.font = '700 16px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('RORN STUDIO · Sponsored Rewarded Video', w / 2, h * 0.36);

      ctx.fillStyle = '#38bdf8';
      ctx.font = '600 11px "JetBrains Mono", monospace';
      ctx.fillText(GOOGLE_ADMOB_REWARDED_VIDEO_TEST_ID, w / 2, h * 0.54);

      ctx.fillStyle = '#fbbf24';
      ctx.font = '600 12px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(
        adFinished
          ? 'Reward Ready: Click below to remove RORN STUDIO logo'
          : `Watching Video Ad... ${countdown}s remaining`,
        w / 2,
        h * 0.74
      );
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [open, sdkStatus, countdown, adFinished]);

  useEffect(() => {
    if (!open || typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const progressPct = Math.min(
    100,
    Math.round(((REWARDED_AD_DURATION_SEC - countdown) / REWARDED_AD_DURATION_SEC) * 100)
  );

  const handleClaimLogoRemoval = () => {
    if (!adFinished || rewardClaimedRef.current) return;
    rewardClaimedRef.current = true;
    recordVideoAdRewardCompleted('rewarded', unit.adUnitId);
    onAdCompleted(unit.adUnitId);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Watch Video Ad to Remove RORN STUDIO Logo"
      data-testid="watermark-ad-modal"
    >
      <div className="w-full max-w-md rounded-2xl border border-cyan-500/35 bg-[#0B0F18] shadow-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Crown className="w-4 h-4 text-amber-400 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-white truncate">
                Remove RORN STUDIO Watermark
              </h2>
              <p className="text-[11px] text-zinc-400 truncate">
                Watch the full video ad to unlock logo-free videos for 24 hours.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Watermark Ad Modal"
            className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-zinc-400 hover:text-white hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          <div className="relative h-44 rounded-xl overflow-hidden border border-white/10 bg-black">
            <video
              ref={videoStubRef}
              muted={muted}
              playsInline
              className="absolute inset-0 w-full h-full object-cover"
            />
            <div ref={adContainerRef} className="absolute inset-0 z-10 w-full h-full" />
            {sdkStatus !== 'ima-live' && (
              <>
                <canvas
                  ref={canvasRef}
                  width={416}
                  height={176}
                  className="w-full h-full block"
                />
                <div className="absolute top-2.5 left-2.5 z-20 flex items-center gap-1.5 rounded-md bg-black/80 border border-white/10 px-2 py-0.5 text-[10px] font-mono-tabular text-zinc-200">
                  <Film className="w-3 h-3 text-cyan-400" />
                  <span>Rewarded Video Ad</span>
                </div>
              </>
            )}

            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              aria-label={muted ? 'Unmute Video Ad' : 'Mute Video Ad'}
              className="absolute top-2.5 right-2.5 z-20 p-1.5 rounded-md bg-black/80 border border-white/15 text-zinc-100 hover:bg-black"
            >
              {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
            </button>
          </div>

          {/* Dedicated dark progress footer outside video frame for crisp readability */}
          <div className="rounded-lg border border-white/10 bg-[#070A11] px-3 py-2 space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-mono-tabular">
              <span className="text-zinc-300">
                {adFinished
                  ? 'Ad Completed · Reward Unlocked'
                  : sdkStatus === 'ima-live'
                  ? 'Google IMA Video Ad Playing'
                  : 'Sponsored Video Ad Playing'}
              </span>
              <span
                data-testid="watermark-ad-countdown"
                className={
                  adFinished ? 'text-emerald-300 font-semibold' : 'text-amber-300 font-semibold'
                }
              >
                {adFinished ? '0s · Ready' : `${countdown}s`}
              </span>
            </div>
            <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
              <div
                style={{ width: `${progressPct}%` }}
                className={`h-full transition-all duration-150 ${
                  adFinished ? 'bg-emerald-400' : 'bg-cyan-400'
                }`}
              />
            </div>
          </div>

          <div className="flex items-center gap-2 pt-0.5">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] px-3.5 rounded-xl border border-white/15 bg-white/5 text-xs font-medium text-zinc-300 hover:bg-white/10 whitespace-nowrap"
            >
              Keep Watermark
            </button>
            <button
              type="button"
              data-testid="watermark-ad-claim-btn"
              disabled={!adFinished}
              onClick={handleClaimLogoRemoval}
              className={`flex-1 min-h-[40px] px-4 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-all whitespace-nowrap ${
                adFinished
                  ? 'bg-emerald-500 text-zinc-950 hover:bg-emerald-400 active:scale-[0.99]'
                  : 'bg-white/10 text-zinc-500 cursor-not-allowed'
              }`}
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>
                {adFinished
                  ? 'Remove RORN STUDIO Logo'
                  : `Watch Video Ad (${countdown}s)`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
