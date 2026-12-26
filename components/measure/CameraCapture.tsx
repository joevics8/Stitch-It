'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Camera, ImagePlus, RefreshCcw, X, Timer, Check, Sun, Flashlight, Volume2, VolumeX } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { measureBrightness } from '@/lib/lighting';
import { beep, shutter, speak, stopSpeaking, unlockAudio, isMuted, setMuted } from '@/lib/audio';
import { normalizeGravity, tiltDegrees, NEGLIGIBLE_TILT_DEG, MAX_CORRECTABLE_TILT_DEG, type TiltMeta } from '@/lib/tilt';

export type Slot = 'front' | 'side';

const SLOT_SPEECH: Record<Slot, string> = {
  front: 'Step back until your whole body fits the outline. Face the camera, arms slightly away from your sides. Hold still.',
  side: 'Turn ninety degrees to your side. Look straight ahead, arms hanging relaxed. Hold still.',
};

const SLOT_HINT: Record<Slot, string> = {
  front: '{SLOT_HINT[slot]} Face the camera.',
  side: 'Press start, then turn 90° to your side (either direction) so your body fills the side outline. Arms hanging straight down.',
};

const SLOT_LABEL: Record<Slot, string> = {
  front: 'Photo 1 of 2 · Face the camera',
  side: 'Photo 2 of 2 · Turn 90° sideways',
};

interface Props {
  /** A front photo taken earlier, shown as a thumbnail when starting on photo 2. */
  existingFront?: string | null;
  /** Which photo to start on. The camera stays open and moves on to the other one by itself. */
  startSlot: Slot;
  /**
   * Called for every photo taken or uploaded. meta is the camera's tilt at that moment
   * (undefined for uploads or devices without a motion sensor). The caller closes the
   * camera once the side photo arrives.
   */
  onCapture: (slot: Slot, dataUrl: string, meta?: TiltMeta) => void;
  onClose: () => void;
  /** Called when the camera can't be opened, so the caller can fall back to the file picker. */
  onUnavailable: () => void;
  /** One-photo mode (height): its own wording, the back camera, and as much resolution as the phone gives. */
  single?: { title: string; speech: string; hint: string; guide?: ReactNode };
}

const COUNTDOWN_SECONDS = 10;

/**
 * In-page camera with a self-timer and a body outline, so one person can
 * prop the phone up, press start, and step into position.
 */
export function CameraCapture({ startSlot, onCapture, onClose, onUnavailable, single, existingFront }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [facing, setFacing] = useState<'user' | 'environment'>(single ? 'environment' : 'user');
  const [count, setCount] = useState<number | null>(null);
  const [ready, setReady] = useState(false);
  const [slot, setSlot] = useState<Slot>(startSlot);
  const [frontThumb, setFrontThumb] = useState<string | null>(existingFront ?? null);
  const [banner, setBanner] = useState<string | null>(null);
  const uploadRef = useRef<HTMLInputElement>(null);
  const [muted, setMutedState] = useState(false);

  useEffect(() => {
    setMutedState(isMuted());
    return () => stopSpeaking();
  }, []);

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    setMutedState(next);
    if (!next) unlockAudio();
  };

  const startTimer = () => {
    unlockAudio(); // must happen inside the tap
    speak(single?.speech ?? SLOT_SPEECH[slot]);
    setCount(COUNTDOWN_SECONDS);
  };

  // Lighting: live brightness reading, plus exposure boost / torch where the camera supports them.
  const [brightness, setBrightness] = useState<number | null>(null);
  const [expRange, setExpRange] = useState<{ min: number; max: number } | null>(null);
  const [torchOk, setTorchOk] = useState(false);
  const [boosted, setBoosted] = useState(false);
  const [torchOn, setTorchOn] = useState(false);

  useEffect(() => {
    const id = setInterval(() => {
      const v = videoRef.current;
      if (v && v.videoWidth) setBrightness(measureBrightness(v));
    }, 700);
    return () => clearInterval(id);
  }, []);

  const applyAdvanced = async (c: Record<string, unknown>) => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return false;
    try {
      await track.applyConstraints({ advanced: [c as MediaTrackConstraintSet] });
      return true;
    } catch {
      return false;
    }
  };

  const toggleBoost = async () => {
    if (!expRange) return;
    const next = !boosted;
    // Roughly +1.5 stops, capped by what the camera allows.
    const ok = await applyAdvanced({ exposureCompensation: next ? Math.min(expRange.max, 1.5) : 0 });
    if (ok) setBoosted(next);
  };

  const toggleTorch = async () => {
    const next = !torchOn;
    if (await applyAdvanced({ torch: next })) setTorchOn(next);
  };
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
          video: { facingMode: facing, width: { ideal: single ? 3840 : 1920 }, height: { ideal: single ? 2160 : 1080 } },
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
          // Exposure and torch are only exposed on some Chromium/Android cameras.
          const track = stream.getVideoTracks()[0];
          const caps = (track.getCapabilities?.() ?? {}) as { exposureCompensation?: { min: number; max: number }; torch?: boolean };
          setExpRange(caps.exposureCompensation && caps.exposureCompensation.max > 0 ? caps.exposureCompensation : null);
          setTorchOk(Boolean(caps.torch));
          setBoosted(false);
          setTorchOn(false);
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

  // One photo has been taken (or uploaded): hand it over, then move straight to the
  // next one with the same camera still running — no page in between.
  const finishShot = useCallback(
    (dataUrl: string, meta?: TiltMeta) => {
      setCount(null);
      onCapture(slot, dataUrl, meta);
      if (slot === 'front' && !single) {
        setFrontThumb(dataUrl);
        setSlot('side');
        setBanner('Front photo saved. Now turn sideways for photo 2.');
        speak('Front photo saved. Now press start, then turn to your side.');
      }
    },
    [onCapture, slot, single]
  );

  const snap = useCallback(() => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0);
    shutter();
    finishShot(canvas.toDataURL('image/jpeg', 0.9), gravityRef.current ? { gravity: gravityRef.current, facing } : undefined);
  }, [finishShot, facing]);

  const onUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') finishShot(reader.result, undefined);
    };
    reader.readAsDataURL(file);
  };

  useEffect(() => {
    if (!banner) return;
    const t = setTimeout(() => setBanner(null), 3500);
    return () => clearTimeout(t);
  }, [banner]);

  useEffect(() => {
    if (count === null) return;
    if (count === 0) {
      snap();
      return;
    }
    if (count <= 3) beep(count === 1 ? 1175 : 880);
    const t = setTimeout(() => setCount((c) => (c === null ? null : c - 1)), 1000);
    return () => clearTimeout(t);
  }, [count, snap]);

  // Rendered on <body>: inside the page it gets stacked underneath the bottom nav.
  return createPortal(
    <div className="fixed inset-0 z-50 bg-black flex flex-col">
      <div className="flex items-center justify-between px-4 py-3 text-white">
        <p className="text-sm font-semibold">{single?.title ?? SLOT_LABEL[slot]}</p>
        <div className="flex items-center gap-4">
          <button aria-label={muted ? 'Turn sound on' : 'Turn sound off'} onClick={toggleMute}>
            {muted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
          </button>
          <button aria-label="Close camera" onClick={() => { stopSpeaking(); stop(); onClose(); }}>
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      <div className="relative flex-1 overflow-hidden">
        <video
          ref={videoRef}
          playsInline
          muted
          className={`absolute inset-0 w-full h-full object-contain ${facing === 'user' ? '-scale-x-100' : ''}`}
        />
        {single?.guide}
        {/* Body outline: head to feet, centred */}
        {!single?.guide && <svg
          viewBox="0 0 100 200"
          className="absolute inset-0 w-full h-full pointer-events-none"
          preserveAspectRatio="xMidYMid meet"
          aria-hidden
        >
          <g fill="none" stroke="white" strokeOpacity="0.7" strokeWidth="0.8" strokeDasharray="3 2">
            {slot === 'front' ? (
              <>
                {/* Facing the camera: arms slightly out, feet together */}
                <circle cx="50" cy="20" r="9"/><path d="M43 29 V34 M57 29 V34"/><path d="M36 38 Q50 33 64 38 L65 62 L63 106 H37 L35 62 Z"/><path d="M36 40 L25 108 L31 110 L38 62"/><path d="M64 40 L75 108 L69 110 L62 62"/><path d="M37 106 L39 190 H49 L50 114 L51 190 H61 L63 106"/>
              </>
            ) : (
              <>
                {/* Side profile (facing left): arm hanging, foot pointing forward */}
                <circle cx="49" cy="20" r="9"/><path d="M46 29 V34 M54 29 V34"/><path d="M45 36 Q57 34 59 44 L60 70 Q60 92 63 104 Q66 112 60 126 L58 188 H36 Q34 183 40 182 L47 180 L45 126 Q40 108 41 92 Q37 68 39 50 Z"/><path d="M50 42 Q56 74 52 106 L56 108"/>
              </>
            )}
          </g>
        </svg>}
        {frontThumb && slot === 'side' && (
          <div className="absolute top-2 left-2 w-16 rounded-full overflow-hidden border border-white/60 bg-black/60">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={frontThumb} alt="Front photo" className="w-full aspect-[3/4] object-cover" />
            <button
              type="button"
              onClick={() => { setSlot('front'); setFrontThumb(null); setCount(null); }}
              className="w-full text-[10px] text-white py-0.5 bg-black/70"
            >
              Retake
            </button>
          </div>
        )}
        {brightness !== null && brightness < 0.35 && (
          <div className="absolute bottom-12 left-1/2 -translate-x-1/2 rounded-full bg-amber-600/90 px-3 py-1 text-xs text-white whitespace-nowrap">
            {brightness < 0.22 ? 'Too dark — add light or face a window' : 'A bit dim — more light will be more accurate'}
          </div>
        )}
        {banner && (
          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-1.5 rounded-full bg-black/75 px-3 py-1.5 text-xs text-white whitespace-nowrap">
            <Check className="h-3.5 w-3.5 text-green-400" /> {banner}
          </div>
        )}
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
          {single?.hint ?? 'Prop the phone at chest height, press start, then step back so your whole body fits the outline.'}
        </p>
        {(expRange || torchOk) && (
          <div className="flex justify-center gap-2">
            {expRange && (
              <button
                type="button"
                onClick={toggleBoost}
                className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs ${boosted ? 'bg-white text-black' : 'text-white/80 border-white/40'}`}
              >
                <Sun className="h-3.5 w-3.5" /> Brighter
              </button>
            )}
            {torchOk && (
              <button
                type="button"
                onClick={toggleTorch}
                className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs ${torchOn ? 'bg-white text-black' : 'text-white/80 border-white/40'}`}
              >
                <Flashlight className="h-3.5 w-3.5" /> Light
              </button>
            )}
          </div>
        )}
        <input ref={uploadRef} type="file" accept="image/*" className="hidden" onChange={onUpload} />
        <div className="flex gap-2">
          <Button
            variant="outline"
            className="shrink-0"
            onClick={() => uploadRef.current?.click()}
            disabled={count !== null}
            aria-label="Upload a photo from your gallery"
          >
            <ImagePlus className="h-4 w-4" />
          </Button>
          {count === null ? (
            <>
              <Button className="flex-1" onClick={startTimer} disabled={!ready}>
                <Timer className="h-4 w-4 mr-2" /> Start {COUNTDOWN_SECONDS}s timer
              </Button>
              <Button variant="outline" className="shrink-0" onClick={snap} disabled={!ready} aria-label="Take photo now">
                <Camera className="h-4 w-4" />
              </Button>
            </>
          ) : (
            <Button variant="outline" className="flex-1" onClick={() => { stopSpeaking(); setCount(null); }}>
              Cancel timer
            </Button>
          )}
        </div>
        <div role="group" aria-label="Camera" className="mx-auto flex w-fit items-center gap-1 rounded-full border border-white/30 p-1">
          <RefreshCcw aria-hidden className="mx-1.5 h-3.5 w-3.5 text-white/60" />
          {(['user', 'environment'] as const).map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={facing === f}
              onClick={() => setFacing(f)}
              disabled={count !== null}
              className={`rounded-full px-3 py-1.5 text-xs disabled:opacity-40 ${facing === f ? 'bg-white font-semibold text-black' : 'text-white/80'}`}
            >
              {f === 'user' ? 'Front camera' : 'Back camera'}
            </button>
          ))}
        </div>
      </div>
    </div>,
    document.body
  );
}
