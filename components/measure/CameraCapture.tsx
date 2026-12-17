'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, RefreshCcw, X, Timer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { normalizeGravity, tiltDegrees, NEGLIGIBLE_TILT_DEG, MAX_CORRECTABLE_TILT_DEG, type TiltMeta } from '@/lib/tilt';

interface Props {
  label: string;
  /** meta is the camera's tilt at the moment of capture (undefined if the device has no motion sensor). */
  onCapture: (dataUrl: string, meta?: TiltMeta) => void;
  onClose: () => void;
  /** Called when the camera can't be opened, so the caller can fall back to the file picker. */
  onUnavailable: () => void;
}

const COUNTDOWN_SECONDS = 10;

/**
 * In-page camera with a self-timer and a body outline, so one person can
 * prop the phone up, press start, and step into position.
 */
export function CameraCapture({ label, onCapture, onClose, onUnavailable }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [facing, setFacing] = useState<'user' | 'environment'>('user');
  const [count, setCount] = useState<number | null>(null);
  const [ready, setReady] = useState(false);
  // Smoothed "up" direction in the device frame, from the accelerometer.
  // Tilt is measured, shown, and later corrected in the photo — never a blocker.
  const gravityRef = useRef<[number, number, number] | null>(null);
  const [tilt, setTilt] = useState<number | null>(null);

  useEffect(() => {
    const onMotion = (e: DeviceMotionEvent) => {
      const g = e.accelerationIncludingGravity;
      const u = g ? normalizeGravity({ x: g.x, y: g.y, z: g.z }) : null;
      if (!u) {
        gravityRef.current = null;
        setTilt(null);
        return;
      }
      const prev = gravityRef.current;
      const k = 0.2; // low-pass so hand tremor doesn't flicker the readout
      const sm: [number, number, number] = prev
        ? [prev[0] + k * (u[0] - prev[0]), prev[1] + k * (u[1] - prev[1]), prev[2] + k * (u[2] - prev[2])]
        : u;
      const n = Math.hypot(...sm);
      gravityRef.current = [sm[0] / n, sm[1] / n, sm[2] / n];
      setTilt(Math.round(tiltDegrees(gravityRef.current).total * 10) / 10);
    };
    window.addEventListener('devicemotion', onMotion);
    return () => window.removeEventListener('devicemotion', onMotion);
  }, []);

  const stop = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  useEffect(() => {
    let cancelled = false;
    setReady(false);
    (async () => {
      try {
        stop();
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: facing, width: { ideal: 1920 }, height: { ideal: 1080 } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
          setReady(true);
        }
      } catch {
        if (!cancelled) onUnavailable();
      }
    })();
    return () => {
      cancelled = true;
      stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [facing]);

  const snap = useCallback(() => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
    stop();
    onCapture(dataUrl, gravityRef.current ? { gravity: gravityRef.current, facing } : undefined);
  }, [onCapture, stop, facing]);

  useEffect(() => {
    if (count === null) return;
    if (count === 0) {
      snap();
      return;
    }
    const t = setTimeout(() => setCount((c) => (c === null ? null : c - 1)), 1000);
    return () => clearTimeout(t);
  }, [count, snap]);

  return (
    <div className="fixed inset-0 z-50 bg-black flex flex-col">
      <div className="flex items-center justify-between px-4 py-3 text-white">
        <p className="text-sm font-semibold">{label}</p>
        <button aria-label="Close camera" onClick={() => { stop(); onClose(); }}>
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="relative flex-1 overflow-hidden">
        <video
          ref={videoRef}
          playsInline
          muted
          className={`absolute inset-0 w-full h-full object-contain ${facing === 'user' ? '-scale-x-100' : ''}`}
        />
        {/* Body outline: head to feet, centred */}
        <svg
          viewBox="0 0 100 200"
          className="absolute inset-0 w-full h-full pointer-events-none"
          preserveAspectRatio="xMidYMid meet"
          aria-hidden
        >
          <g fill="none" stroke="white" strokeOpacity="0.7" strokeWidth="0.8" strokeDasharray="3 2">
            <circle cx="50" cy="20" r="9" />
            <path d="M34 36 H66 L72 100 H60 V190 H52 V110 H48 V190 H40 V100 H28 Z" />
          </g>
        </svg>
        {tilt !== null && (
          <div
            className={`absolute top-2 left-1/2 -translate-x-1/2 rounded-full px-3 py-1 text-xs font-mono text-white ${
              tilt < NEGLIGIBLE_TILT_DEG
                ? 'bg-green-600/80'
                : tilt <= MAX_CORRECTABLE_TILT_DEG
                ? 'bg-amber-600/90'
                : 'bg-red-600/90'
            }`}
          >
            {tilt < NEGLIGIBLE_TILT_DEG
              ? 'Level'
              : tilt <= MAX_CORRECTABLE_TILT_DEG
              ? `Tilt ${tilt.toFixed(1)}° — will be corrected`
              : `Tilt ${tilt.toFixed(0)}° — too steep to correct, please level`}
          </div>
        )}
        {count !== null && count > 0 && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <span className="text-white text-8xl font-bold drop-shadow-lg">{count}</span>
          </div>
        )}
      </div>

      <div className="px-4 pt-3 pb-6 space-y-2 bg-black safe-area-pb">
        <p className="text-xs text-white/70 text-center">
          Prop the phone at chest height, press start, then step back so your whole body fits the outline.
        </p>
        <div className="flex gap-2">
          <Button
            variant="outline"
            className="shrink-0"
            onClick={() => setFacing((f) => (f === 'user' ? 'environment' : 'user'))}
            disabled={count !== null}
            aria-label="Switch camera"
          >
            <RefreshCcw className="h-4 w-4" />
          </Button>
          {count === null ? (
            <>
              <Button className="flex-1" onClick={() => setCount(COUNTDOWN_SECONDS)} disabled={!ready}>
                <Timer className="h-4 w-4 mr-2" /> Start {COUNTDOWN_SECONDS}s timer
              </Button>
              <Button variant="outline" className="shrink-0" onClick={snap} disabled={!ready} aria-label="Take photo now">
                <Camera className="h-4 w-4" />
              </Button>
            </>
          ) : (
            <Button variant="outline" className="flex-1" onClick={() => setCount(null)}>
              Cancel timer
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
