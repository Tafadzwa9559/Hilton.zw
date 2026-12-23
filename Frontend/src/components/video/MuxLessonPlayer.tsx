import { useEffect, useRef, useState } from 'react';
import { AlertCircle, Loader2, RefreshCw } from 'lucide-react';
import type { ApiAuthorizedPlayback } from '../../types/api';
import type { MuxPlayerElement } from '../../types/mux-player';
import { Button } from '../ui/Button';

const MUX_PLAYER_CDN_URL =
  'https://cdn.jsdelivr.net/npm/@mux/mux-player@3/dist/mux-player.mjs';

let muxElementLoadPromise: Promise<boolean> | null = null;

function ensureMuxPlayerElementLoaded(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.customElements?.get('mux-player')) {
    return Promise.resolve(true);
  }
  if (!muxElementLoadPromise) {
    muxElementLoadPromise = new Promise<boolean>((resolve) => {
      const existing = document.querySelector<HTMLScriptElement>(
        'script[data-hilton-mux-player="true"]',
      );
      if (existing) {
        existing.addEventListener('load', () => resolve(true), { once: true });
        existing.addEventListener('error', () => resolve(false), { once: true });
        return;
      }

      const script = document.createElement('script');
      script.type = 'module';
      script.src = MUX_PLAYER_CDN_URL;
      script.dataset.hiltonMuxPlayer = 'true';
      script.onload = () => resolve(true);
      script.onerror = () => resolve(false);
      document.head.appendChild(script);
    });
  }
  return muxElementLoadPromise;
}

export interface MuxLessonPlayerProps {
  lessonId: string;
  title: string;
  playback: ApiAuthorizedPlayback;
  initialPositionSeconds?: number;
  onRefreshToken?: () => Promise<ApiAuthorizedPlayback | null>;
  onPlayStateChange?: (playing: boolean) => void;
  onTimeUpdate?: (currentTimeSeconds: number, playbackRate: number) => void;
  onEnded?: () => void;
}

const PLAYBACK_RATES = [0.75, 1, 1.25, 1.5, 2];

/**
 * Responsive, signed-only Mux video player using the official <mux-player>
 * Web Component (adaptive HLS streaming, fullscreen, playback speed controls,
 * resume from saved position, and automatic short-lived JWT refresh for long videos).
 */
export function MuxLessonPlayer({
  lessonId,
  title,
  playback,
  initialPositionSeconds = 0,
  onRefreshToken,
  onPlayStateChange,
  onTimeUpdate,
  onEnded,
}: MuxLessonPlayerProps) {
  const [activePlayback, setActivePlayback] =
    useState<ApiAuthorizedPlayback>(playback);
  const [muxComponentAvailable, setMuxComponentAvailable] = useState<
    boolean | null
  >(() =>
    typeof window !== 'undefined' && Boolean(window.customElements?.get('mux-player'))
      ? true
      : null,
  );
  const [isReady, setIsReady] = useState(false);
  const [playerError, setPlayerError] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [fallbackRate, setFallbackRate] = useState<number>(1);

  const muxPlayerRef = useRef<MuxPlayerElement | null>(null);
  const fallbackVideoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    let active = true;
    void ensureMuxPlayerElementLoaded().then((loaded) => {
      if (active) setMuxComponentAvailable(loaded);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    setActivePlayback(playback);
    setPlayerError(null);
  }, [playback]);

  // Keep <mux-player> tokens synchronized seamlessly when refreshed mid-video.
  useEffect(() => {
    const el = muxPlayerRef.current;
    if (!el || !muxComponentAvailable) return;
    el.tokens = {
      playback: activePlayback.playback_token,
      thumbnail: activePlayback.thumbnail_token,
      storyboard: activePlayback.storyboard_token,
    };
  }, [activePlayback, muxComponentAvailable]);

  // Attach native media events to <mux-player>.
  useEffect(() => {
    const el = muxPlayerRef.current;
    if (!el || !muxComponentAvailable) return;

    const handleLoaded = () => setIsReady(true);
    const handlePlay = () => onPlayStateChange?.(true);
    const handlePause = () => onPlayStateChange?.(false);
    const handleEnded = () => {
      onPlayStateChange?.(false);
      onEnded?.();
    };
    const handleTime = () => {
      const current = Number(el.currentTime ?? 0);
      const rate = Number(el.playbackRate ?? 1);
      if (Number.isFinite(current)) {
        onTimeUpdate?.(current, Number.isFinite(rate) ? rate : 1);
      }
    };
    const handleError = () => {
      setIsReady(true);
      setPlayerError(
        'Your playback token may have expired or encountered a network error. Refresh signed playback access to resume.',
      );
    };

    el.addEventListener('loadeddata', handleLoaded);
    el.addEventListener('canplay', handleLoaded);
    el.addEventListener('play', handlePlay);
    el.addEventListener('pause', handlePause);
    el.addEventListener('ended', handleEnded);
    el.addEventListener('timeupdate', handleTime);
    el.addEventListener('error', handleError);

    return () => {
      el.removeEventListener('loadeddata', handleLoaded);
      el.removeEventListener('canplay', handleLoaded);
      el.removeEventListener('play', handlePlay);
      el.removeEventListener('pause', handlePause);
      el.removeEventListener('ended', handleEnded);
      el.removeEventListener('timeupdate', handleTime);
      el.removeEventListener('error', handleError);
    };
  }, [muxComponentAvailable, onEnded, onPlayStateChange, onTimeUpdate]);

  // Proactive short-lived JWT refresh so long lessons never expire mid-playback.
  useEffect(() => {
    if (!onRefreshToken || !activePlayback.refresh_after_seconds) return;

    const refreshMs = Math.max(30_000, activePlayback.refresh_after_seconds * 1000);
    const timer = window.setTimeout(() => {
      void onRefreshToken()
        .then((next) => {
          if (next) {
            setActivePlayback(next);
          }
        })
        .catch(() => {
          // Will prompt manual retry on error if token subsequently expires.
        });
    }, refreshMs);

    return () => window.clearTimeout(timer);
  }, [activePlayback, onRefreshToken]);

  const handleManualRetry = async () => {
    setPlayerError(null);
    if (!onRefreshToken) return;
    setIsRefreshing(true);
    try {
      const next = await onRefreshToken();
      if (next) {
        setActivePlayback(next);
      }
    } catch (err) {
      setPlayerError(
        err instanceof Error
          ? err.message
          : 'Unable to refresh signed playback token.',
      );
    } finally {
      setIsRefreshing(false);
    }
  };

  if (playerError) {
    return (
      <div className="relative min-h-[230px] sm:min-h-0 aspect-video w-full bg-[#10243A] text-white flex flex-col items-center justify-center gap-3 p-4 text-center">
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-red-500/15 text-red-300">
          <AlertCircle className="h-6 w-6" aria-hidden="true" />
        </span>
        <div className="space-y-1 max-w-md">
          <p className="text-sm sm:text-base font-semibold">
            Playback could not be loaded
          </p>
          <p className="text-xs text-slate-300 break-words">{playerError}</p>
        </div>
        {onRefreshToken && (
          <Button
            variant="primary"
            size="sm"
            isLoading={isRefreshing}
            onClick={() => void handleManualRetry()}
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Refresh Playback Access
          </Button>
        )}
      </div>
    );
  }

  return (
    <div className="relative aspect-video w-full overflow-hidden bg-[#10243A]">
      {(!isReady || muxComponentAvailable === null) && (
        <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-[#10243A]/75 text-white">
          <Loader2
            className="h-6 w-6 animate-spin text-[#60A5FA]"
            aria-hidden="true"
          />
          <span className="text-xs font-medium text-slate-200">
            Loading private Mux lesson stream...
          </span>
        </div>
      )}

      {muxComponentAvailable !== false ? (
        <mux-player
          ref={muxPlayerRef}
          stream-type="on-demand"
          playback-id={activePlayback.playback_id}
          playback-token={activePlayback.playback_token}
          thumbnail-token={activePlayback.thumbnail_token}
          storyboard-token={activePlayback.storyboard_token}
          start-time={initialPositionSeconds > 1 ? initialPositionSeconds : undefined}
          playback-rates="0.75 1 1.25 1.5 2"
          accent-color="#2563EB"
          primary-color="#FFFFFF"
          secondary-color="#10243A"
          metadata-video-id={lessonId}
          metadata-video-title={title}
          preload="metadata"
          className="block h-full w-full"
          style={{ width: '100%', height: '100%', aspectRatio: '16 / 9' }}
        />
      ) : (
        <div className="relative h-full w-full">
          <video
            ref={fallbackVideoRef}
            src={activePlayback.hls_url}
            poster={activePlayback.thumbnail_url}
            controls
            playsInline
            preload="metadata"
            className="h-full w-full object-contain bg-[#10243A]"
            onLoadedMetadata={(e) => {
              setIsReady(true);
              if (initialPositionSeconds > 1) {
                e.currentTarget.currentTime = initialPositionSeconds;
              }
            }}
            onPlay={() => onPlayStateChange?.(true)}
            onPause={() => onPlayStateChange?.(false)}
            onEnded={() => {
              onPlayStateChange?.(false);
              onEnded?.();
            }}
            onTimeUpdate={(e) => {
              onTimeUpdate?.(
                e.currentTarget.currentTime,
                e.currentTarget.playbackRate,
              );
            }}
            onError={() => {
              setIsReady(true);
              setPlayerError(
                'Unable to load the private HLS stream in this browser. Refresh signed access or check your connection.',
              );
            }}
          />
          <div className="absolute right-3 top-3 z-20">
            <select
              aria-label="Playback speed"
              value={fallbackRate}
              onChange={(e) => {
                const nextRate = Number(e.target.value);
                setFallbackRate(nextRate);
                if (fallbackVideoRef.current) {
                  fallbackVideoRef.current.playbackRate = nextRate;
                }
              }}
              className="rounded-md bg-[#10243A]/85 px-2 py-1 text-xs font-medium text-white border border-white/20"
            >
              {PLAYBACK_RATES.map((rate) => (
                <option key={rate} value={rate}>
                  {rate}x
                </option>
              ))}
            </select>
          </div>
        </div>
      )}
    </div>
  );
}
