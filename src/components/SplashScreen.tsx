import React, { useEffect, useRef, useState } from 'react';
import splashOpticsUrl from '../assets/images/rorn_splash_optics_1795356430692.jpg';
import {
  APP_DISPLAY_NAME,
  SPLASH_EXIT_FADE_MS,
} from '../engine/splashProgress';
import {
  runRealAppBoot,
  type BootResult,
} from '../engine/appBootLoader';
import type { MediaElementCache } from '../engine/compositor';
import { RornLogo } from './RornLogo';

interface SplashScreenProps {
  mediaCache?: MediaElementCache | null;
  onComplete: (result: BootResult) => void;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({ mediaCache, onComplete }) => {
  const [progress, setProgress] = useState<number>(1);
  const [stageLabel, setStageLabel] = useState<string>('Preparing studio workspace...');
  const [exiting, setExiting] = useState<boolean>(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  useEffect(() => {
    const controller = new AbortController();
    let exitTimer: ReturnType<typeof setTimeout> | null = null;
    let rafId = 0;
    let mounted = true;

    runRealAppBoot(
      (update) => {
        if (!mounted) return;
        setProgress(update.progress);
        setStageLabel(update.stageLabel);
      },
      controller.signal,
      mediaCache
    )
      .then((result) => {
        if (!mounted || controller.signal.aborted) return;
        setProgress(100);
        setStageLabel('Ready');
        rafId = requestAnimationFrame(() => {
          if (!mounted) return;
          setExiting(true);
          exitTimer = setTimeout(() => {
            if (mounted) onCompleteRef.current(result);
          }, SPLASH_EXIT_FADE_MS);
        });
      })
      .catch(() => {
        if (!mounted || controller.signal.aborted) return;
        setProgress(100);
        onCompleteRef.current({ ambientWavUrl: '', elapsedMs: 0, bytesRead: 0, filesLoaded: 0 });
      });

    return () => {
      mounted = false;
      controller.abort();
      if (rafId) cancelAnimationFrame(rafId);
      if (exitTimer) clearTimeout(exitTimer);
    };
  }, [mediaCache]);

  return (
    <div
      data-testid="rorn-splash-screen"
      data-progress={progress}
      aria-busy={progress < 100}
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center overflow-hidden bg-[#050811] px-6 py-8 transition-[opacity,transform] duration-300 ease-out ${
        exiting ? 'opacity-0 scale-[1.015] pointer-events-none' : 'opacity-100 scale-100'
      }`}
    >
      {/* Subtle atmospheric lens backdrop softly dissolved into obsidian darkness */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <img
          src={splashOpticsUrl}
          alt=""
          decoding="sync"
          loading="eager"
          className="h-full w-full object-cover object-center blur-[1px] rorn-splash-optics-breathe"
          style={{
            maskImage: 'radial-gradient(circle at 50% 42%, black 12%, transparent 72%)',
            WebkitMaskImage: 'radial-gradient(circle at 50% 42%, black 12%, transparent 72%)',
          }}
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 50% 44%, rgba(34,211,238,0.14) 0%, rgba(5,8,17,0.88) 52%, rgba(5,8,17,1) 85%)',
          }}
        />
      </div>

      {/* Centered Minimal Studio Brand & Single Precision Progress Track */}
      <div className="relative z-10 w-full max-w-[360px] flex flex-col items-center text-center">
        <div className="rorn-splash-emblem-in relative flex items-center justify-center rounded-[26px] p-4 bg-[#090E1B]/85 border border-cyan-300/25 shadow-[0_24px_70px_rgba(0,0,0,0.8)] backdrop-blur-xl">
          <div
            aria-hidden="true"
            className="rorn-splash-halo-pulse pointer-events-none absolute -inset-4 rounded-[36px] bg-cyan-400/15 blur-2xl"
          />
          <RornLogo size={64} animated className="relative z-10" />
        </div>

        <div className="rorn-splash-title-in mt-7">
          <h1 className="text-4xl sm:text-[46px] font-bold tracking-[0.34em] pl-[0.34em] rorn-wordmark-cool leading-none">
            {APP_DISPLAY_NAME}
          </h1>
        </div>
        <p className="rorn-splash-progress-in mt-2.5 text-[11px] font-medium tracking-[0.22em] uppercase text-slate-400">
          Cinema Video Studio
        </p>

        {/* Clean Single Progress Bar */}
        <div className="rorn-splash-progress-in mt-10 w-full space-y-2.5">
          <div
            role="progressbar"
            aria-label="Loading RORN"
            aria-valuemin={1}
            aria-valuemax={100}
            aria-valuenow={progress}
            aria-valuetext={`${progress}% — ${stageLabel}`}
            className="relative h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]"
          >
            <div
              data-testid="rorn-splash-fill"
              className="relative h-full rounded-full bg-gradient-to-r from-cyan-400 via-sky-400 to-indigo-400 transition-[width] duration-150 ease-out overflow-hidden"
              style={{ width: `${progress}%` }}
            >
              <div
                aria-hidden="true"
                className="rorn-splash-sweep absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/55 to-transparent"
              />
              <span
                aria-hidden="true"
                className="absolute right-0 top-1/2 -translate-y-1/2 w-2 h-2 rounded-full bg-white shadow-[0_0_8px_2px_rgba(103,232,249,0.9)]"
              />
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 text-[11px] px-0.5">
            <span className="text-slate-400 truncate text-left">{stageLabel}</span>
            <span
              data-testid="rorn-splash-percent"
              className="font-mono-tabular font-semibold text-cyan-300 shrink-0"
            >
              {progress}%
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
