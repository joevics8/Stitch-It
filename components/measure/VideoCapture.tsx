'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Film, RefreshCcw, Square, Video, Volume2, VolumeX, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { beep, isMuted, setMuted, speak, stopSpeaking, unlockAudio } from '@/lib/audio';
import { normalizeGravity, tiltDegrees, type TiltMeta } from '@/lib/tilt';
import { COUNTDOWN, MAX_SECONDS, MIN_SECONDS, SCRIPT, cueAt } from '@/lib/video-script';

export interface RecordedVideo {
  blob: Blob;
  /** Seconds recorded; undefined for videos picked from the gallery. */
  durationSec?: number;
  meta?: TiltMeta;
}

interface Props {
  onRecorded: (video: RecordedVideo) => void;
  onClose: () => void;
}

function pickMimeType(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined;
  const candidates = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'];
  return candidates.find((c) => MediaRecorder.isTypeSupported(c));
}

export function VideoCapture({ onRecorded, onClose }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const gravityRef = useRef<[number, number, number] | null>(null);
  const uploadRef = useRef<HTMLInputElement>(null);
  const startedAtRef = useRef(0);

  const [facing, setFacing] = useState<'user' | 'environment'>('user');
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [phase, setPhase] = useState<'idle' | 'countdown' | 'recording'>('idle');
  const [count, setCount] = useState(COUNTDOWN);
  const [elapsed, setElapsed] = useState(0);
  const [tilt, setTilt] = useState<number | null>(null);
  const [muted, setMutedState] = useState(false);
  const canRecord = typeof window !== 'undefined' && typeof MediaRecorder !== 'undefined' && !!pickMimeType();

  useEffect(() => {
    setMutedState(isMuted());
    return () => stopSpeaking();
  }, []);

  // Camera
  const stopStream = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  useEffect(() => {
    let cancelled = false;
    setReady(false);
    (async () => {
      try {
        stopStream();
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
          audio: false,
        });
        if (cancelled) return stream.getTracks().forEach((t) => t.stop());
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
          setReady(true);
        }
      } catch {
        if (!cancelled) setError('We couldn’t open the camera. Allow camera access, or upload a video from your gallery instead.');
      }
    })();
    return () => {
      cancelled = true;
      stopStream();
    };
  }, [facing, stopStream]);

  // Phone tilt (same accelerometer approach as the photo camera)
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
      const sm: [number, number, number] = prev
        ? [prev[0] + 0.2 * (u[0] - prev[0]), prev[1] + 0.2 * (u[1] - prev[1]), prev[2] + 0.2 * (u[2] - prev[2])]
        : u;
      const n = Math.hypot(...sm);
      gravityRef.current = [sm[0] / n, sm[1] / n, sm[2] / n];
      setTilt(Math.round(tiltDegrees(gravityRef.current).total * 10) / 10);
    };
    window.addEventListener('devicemotion', onMotion);
    return () => window.removeEventListener('devicemotion', onMotion);
  }, []);

  // Recording
  const finish = useCallback(() => {
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') rec.stop();
  }, []);

  const startRecording = useCallback(() => {
    const stream = streamRef.current;
    if (!stream) return;
    const mimeType = pickMimeType();
    const rec = new MediaRecorder(stream, mimeType ? { mimeType, videoBitsPerSecond: 3_500_000 } : undefined);
    chunksRef.current = [];
    rec.ondataavailable = (e) => e.data.size > 0 && chunksRef.current.push(e.data);
    rec.onstop = () => {
      const seconds = (performance.now() - startedAtRef.current) / 1000;
      const blob = new Blob(chunksRef.current, { type: rec.mimeType || mimeType || 'video/webm' });
      stopSpeaking();
      beep(1175, 200);
      const gravity = gravityRef.current;
      onRecorded({ blob, durationSec: seconds, meta: gravity ? { gravity, facing } : undefined });
    };
    recorderRef.current = rec;
    startedAtRef.current = performance.now();
    rec.start(1000);
    setElapsed(0);
    setPhase('recording');
    speak(SCRIPT[0].speech);
  }, [facing, onRecorded]);

  const begin = () => {
    unlockAudio(); // sound needs a tap
    // iOS only delivers motion data after a permission prompt tied to a tap.
    const DM = (typeof DeviceMotionEvent !== 'undefined' ? DeviceMotionEvent : null) as unknown as {
      requestPermission?: () => Promise<string>;
    } | null;
    if (DM && typeof DM.requestPermission === 'function') DM.requestPermission().catch(() => {});
    speak('Place the phone upright and step back so your whole body is in view. Recording starts in five seconds.');
    setCount(COUNTDOWN);
    setPhase('countdown');
  };

  useEffect(() => {
    if (phase !== 'countdown') return;
    if (count <= 0) {
      startRecording();
      return;
    }
    if (count <= 3) beep(count === 1 ? 1175 : 880);
    const t = setTimeout(() => setCount((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [phase, count, startRecording]);

  useEffect(() => {
    if (phase !== 'recording') return;
    let lastCue = SCRIPT[0].at;
    const id = setInterval(() => {
      const s = (performance.now() - startedAtRef.current) / 1000;
      setElapsed(s);
      const cue = cueAt(s);
      if (cue.at !== lastCue) {
        lastCue = cue.at;
        speak(cue.speech);
      }
      if (s >= MAX_SECONDS) finish();
    }, 200);
    return () => clearInterval(id);
  }, [phase, finish]);

  const cancel = () => {
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      rec.onstop = null;
      rec.stop();
    }
    stopSpeaking();
    stopStream();
    onClose();
  };

  const onUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('video/')) return setError('Please choose a video file.');
    stopStream();
    onRecorded({ blob: file });
  };

  const cue = cueAt(elapsed);
  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    setMutedState(next);
    if (!next) unlockAudio();
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black">
      <div className="flex items-center justify-between px-4 py-3 text-white">
        <p className="text-sm font-semibold">Record a turning video</p>
        <div className="flex items-center gap-4">
          <button aria-label={muted ? 'Turn sound on' : 'Turn sound off'} onClick={toggleMute}>
            {muted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
          </button>
          <button aria-label="Close" onClick={cancel}>
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      <div className="relative flex-1 overflow-hidden">
        <video
          ref={videoRef}
          playsInline
          muted
          className={`absolute inset-0 h-full w-full object-contain ${facing === 'user' ? '-scale-x-100' : ''}`}
        />
        {/* Standing guide */}
        <svg viewBox="0 0 100 200" className="pointer-events-none absolute inset-0 h-full w-full" preserveAspectRatio="xMidYMid meet" aria-hidden>
          <g fill="none" stroke="white" strokeOpacity="0.55" strokeWidth="0.8" strokeDasharray="3 2" strokeLinejoin="round">
            <circle cx="50" cy="20" r="9" />
            <path d="M36 38 Q50 33 64 38 L65 62 L63 106 H37 L35 62 Z" />
            <path d="M37 106 L39 190 H49 L50 114 L51 190 H61 L63 106" />
          </g>
        </svg>

        {tilt !== null && phase !== 'recording' && (
          <div
            className={`absolute left-1/2 top-2 -translate-x-1/2 rounded-full px-3 py-1 font-mono text-xs text-white ${
              tilt < 1.5 ? 'bg-green-600/80' : tilt <= 25 ? 'bg-amber-600/90' : 'bg-red-600/90'
            }`}
          >
            {tilt < 1.5 ? 'Level' : tilt <= 25 ? `Tilt ${tilt.toFixed(1)}° — will be corrected` : `Tilt ${tilt.toFixed(0)}° — please level`}
          </div>
        )}

        {phase === 'countdown' && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2">
            <span className="text-8xl font-bold text-white drop-shadow-lg">{Math.max(count, 0)}</span>
            <span className="rounded-full bg-black/60 px-3 py-1 text-xs text-white">Step back and face the camera</span>
          </div>
        )}

        {phase === 'recording' && (
          <>
            <div className="absolute left-3 top-3 flex items-center gap-2 rounded-full bg-black/60 px-3 py-1 text-xs text-white">
              <span className="h-2 w-2 animate-pulse rounded-full bg-red-500" />
              {Math.floor(elapsed)}s
            </div>
            <div className="absolute inset-x-0 bottom-6 flex justify-center px-4">
              <p className="rounded-2xl bg-black/70 px-4 py-2 text-center text-base font-semibold text-white">{cue.text}</p>
            </div>
            <div className="absolute inset-x-0 bottom-0 h-1 bg-white/20">
              <div className="h-full bg-[#D4AF6A]" style={{ width: `${Math.min(100, (elapsed / MAX_SECONDS) * 100)}%` }} />
            </div>
          </>
        )}
      </div>

      <div className="space-y-2 bg-black px-4 pb-6 pt-3">
        {error && <p role="alert" className="text-center text-xs text-amber-300">{error}</p>}

        {phase === 'idle' && (
          <>
            <p className="text-center text-xs text-white/70">
              Prop the phone at chest height, 2–3 m away. Hold still facing the camera for 3 seconds, then turn slowly all the way
              round (about 15 seconds), and face the camera again at the end.
            </p>
            <input ref={uploadRef} type="file" accept="video/*" className="hidden" onChange={onUpload} />
            <div className="flex gap-2">
              <Button variant="outline" className="shrink-0" onClick={() => uploadRef.current?.click()} aria-label="Upload a video from your gallery">
                <Film className="h-4 w-4" />
              </Button>
              <Button className="flex-1" onClick={begin} disabled={!ready || !canRecord}>
                <Video className="mr-2 h-4 w-4" /> Start recording
              </Button>
              <Button
                variant="outline"
                className="shrink-0"
                onClick={() => setFacing((f) => (f === 'user' ? 'environment' : 'user'))}
                aria-label="Switch camera"
              >
                <RefreshCcw className="h-4 w-4" />
              </Button>
            </div>
            {!canRecord && (
              <p className="text-center text-xs text-amber-300">This browser can’t record video here. Upload a video from your gallery instead.</p>
            )}
          </>
        )}

        {phase === 'countdown' && (
          <Button variant="outline" className="w-full" onClick={() => { stopSpeaking(); setPhase('idle'); }}>
            Cancel
          </Button>
        )}

        {phase === 'recording' && (
          <Button className="w-full" onClick={finish} disabled={elapsed < MIN_SECONDS}>
            <Square className="mr-2 h-4 w-4" />
            {elapsed < MIN_SECONDS ? `Keep turning… (${Math.ceil(MIN_SECONDS - elapsed)}s)` : 'Finish'}
          </Button>
        )}
      </div>
    </div>
  );
}
