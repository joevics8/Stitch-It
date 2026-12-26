'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, FileVideo, Loader2, Video, RotateCcw, Ruler, CheckCircle2, AlertCircle, AlertTriangle, ScanSearch, Upload, Save, RefreshCcw } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card } from '@/components/ui/card';
import {
  detectBody,
  prepareImage,
  assessCaptureQuality,
  preloadPoseModel,
  checkFullBodyFraming,
  checkPosePair,
  type NamedLandmark,
} from '@/lib/pose';
import { computeGeometricMeasurements } from '@/lib/body-geometry';
import { HeightMeter } from '@/components/measure/HeightMeter';
import { CameraCapture } from '@/components/measure/CameraCapture';
import { VideoCapture, type RecordedVideo } from '@/components/measure/VideoCapture';
import { ProcessingOverlay } from '@/components/measure/ProcessingOverlay';
import { checkVideoFile } from '@/lib/video-file';
import { analyzeVideo, VideoAnalysisError, type Progress as VideoProgress } from '@/lib/video-extract';
import { rectifyTilt, type TiltMeta } from '@/lib/tilt';
import { createClient } from '@/lib/supabase/client';

type Step = 'height' | 'front' | 'side' | 'analyzing' | 'review' | 'result';

interface CapturedShot {
  /** Image sent for measurement — tilt-corrected when a correction was applied. */
  dataUrl: string;
  /** What the user actually took, for the review screen. */
  previewUrl: string;
  landmarks: NamedLandmark[];
  hasCriticalIssue: boolean;
}

interface MeasurementResult {
  unit: 'cm' | 'in';
  measurements: Record<string, number>;
  confidence: 'low' | 'medium' | 'high';
  notes?: string;
  warnings?: string[];
  raw_measurements?: Record<string, number>;
  source?: 'geometry' | 'ai';
}

async function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export function MeasureFlow() {
  const router = useRouter();
  const [step, setStep] = useState<Step>('height');
  const [heightCm, setHeightCm] = useState('');
  const [heightMode, setHeightMode] = useState<'cm' | 'ft'>('cm');
  const [feet, setFeet] = useState('');
  const [inch, setInch] = useState('');
  const [measuringHeight, setMeasuringHeight] = useState(false);
  const [geometric, setGeometric] = useState<Record<string, number> | null>(null);
  const [displayUnit, setDisplayUnit] = useState<'cm' | 'in'>('cm');
  const [rawFrontDataUrl, setRawFrontDataUrl] = useState<string | null>(null);
  const [rawSideDataUrl, setRawSideDataUrl] = useState<string | null>(null);
  const [frontMeta, setFrontMeta] = useState<TiltMeta | undefined>(undefined);
  const [sideMeta, setSideMeta] = useState<TiltMeta | undefined>(undefined);
  // Shots we couldn't find a person in, so the user can see what the camera actually got.
  const [failedShots, setFailedShots] = useState<{ label: string; url: string }[]>([]);
  const [tiltNotes, setTiltNotes] = useState<string[]>([]);
  const [front, setFront] = useState<CapturedShot | null>(null);
  const [side, setSide] = useState<CapturedShot | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<MeasurementResult | null>(null);
  const [editedMeasurements, setEditedMeasurements] = useState<Record<string, string>>({});
  const [reviewedWarnings, setReviewedWarnings] = useState(false);
  const [profileName, setProfileName] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [savedProfileId, setSavedProfileId] = useState<string | null>(null);

  const cameraInputRef = useRef<HTMLInputElement>(null);
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const pendingSlot = useRef<'front' | 'side' | null>(null);
  const [cameraSlot, setCameraSlot] = useState<'front' | 'side' | null>(null);

  // Video route: one turning video instead of two photos.
  const [videoOpen, setVideoOpen] = useState(false);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  // Shown the instant a photo or video is picked, until the next screen takes over.
  const [working, setWorking] = useState<{ title: string; hint?: string } | null>(null);
  const [photoProgress, setPhotoProgress] = useState<VideoProgress | null>(null);
  const [videoProgress, setVideoProgress] = useState<VideoProgress | null>(null);
  const [videoAgreement, setVideoAgreement] = useState<{ level: 'high' | 'medium' | 'low'; text: string } | null>(null);
  const videoPool = useRef<{ front: CapturedShot[]; side: CapturedShot[] } | null>(null);
  const [videoIdx, setVideoIdx] = useState({ front: 0, side: 0 });

  // The error banner sits at the top of a long page: bring it into view so failures are never silent.
  useEffect(() => {
    if (error) errorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [error]);

  // Warm the pose model while the user is still entering their height.
  useEffect(() => {
    preloadPoseModel();
  }, []);

  const openCameraFor = (slot: 'front' | 'side') => {
    pendingSlot.current = slot;
    setFailedShots([]);
    // iOS only delivers motion data after a permission prompt tied to a tap.
    const DM = (typeof DeviceMotionEvent !== 'undefined' ? DeviceMotionEvent : null) as unknown as {
      requestPermission?: () => Promise<string>;
    } | null;
    if (DM && typeof DM.requestPermission === 'function') DM.requestPermission().catch(() => {});
    // Prefer the in-page camera (self-timer + outline); fall back to the
    // native camera picker where getUserMedia isn't available.
    if (typeof navigator !== 'undefined' && !!navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function') {
      setCameraSlot(slot);
    } else {
      cameraInputRef.current?.click();
    }
  };

  const acceptPhoto = useCallback((slot: 'front' | 'side', dataUrl: string, meta?: TiltMeta) => {
    if (slot === 'front') {
      setFrontMeta(meta);
      setRawFrontDataUrl(dataUrl);
      setStep('side');
    } else {
      setSideMeta(meta);
      setRawSideDataUrl(dataUrl);
      setStep('analyzing');
    }
  }, []);

  const openUploadFor = (slot: 'front' | 'side') => {
    pendingSlot.current = slot;
    uploadInputRef.current?.click();
  };

  // Capture only — no analysis here, so there's no wait between the two shots.
  const handleFileChange = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const slot = pendingSlot.current;
    e.target.value = ''; // allow re-selecting the same file later
    if (!file || !slot) return;

    setError(null);
    const started = Date.now();
    setWorking({ title: 'Uploading your photo…', hint: slot === 'front' ? 'Front photo' : 'Side photo' });
    try {
      const dataUrl = await fileToDataUrl(file);
      acceptPhoto(slot, dataUrl);
    } catch {
      setError('Something went wrong reading that photo. Please try again.');
    } finally {
      // Keep the message up long enough to be seen, even for a small file.
      setTimeout(() => setWorking(null), Math.max(0, 700 - (Date.now() - started)));
    }
  }, [acceptPhoto]);

  // Runs once both photos are in hand. Each photo is downscaled and
  // decoded through a canvas (which also normalizes EXIF orientation)
  // before MediaPipe runs on it.
  const analyzeBoth = useCallback(async () => {
    if (!rawFrontDataUrl || !rawSideDataUrl) return;
    setBusy(true);
    setError(null);
    try {
      setFailedShots([]);
      setPhotoProgress({ label: 'Preparing your photos…', pct: 12 });
      const [frontPrepared, sidePrepared] = await Promise.all([
        prepareImage(rawFrontDataUrl),
        prepareImage(rawSideDataUrl),
      ]);
      setPhotoProgress({ label: 'Finding your body in both photos…', pct: 40 });
      const [frontBody, sideBody] = await Promise.all([
        detectBody(frontPrepared.canvas),
        detectBody(sidePrepared.canvas),
      ]);
      setPhotoProgress({ label: 'Correcting tilt and lighting…', pct: 75 });
      // Re-project each photo to a level camera using the tilt recorded at capture.
      const frontFix = rectifyTilt(frontPrepared.canvas, frontBody.landmarks, frontBody.silhouette, frontMeta, 'front');
      const sideFix = rectifyTilt(sidePrepared.canvas, sideBody.landmarks, sideBody.silhouette, sideMeta, 'side');
      const frontLandmarks = frontFix.landmarks;
      const sideLandmarks = sideFix.landmarks;
      const notes: string[] = [];
      for (const [label, fix] of [['Front', frontFix], ['Side', sideFix]] as const) {
        if (fix.applied) notes.push(`${label} photo was tilted ${fix.tiltDeg.toFixed(1)}° — corrected.`);
        else if (fix.skipped === 'too_tilted') notes.push(`${label} photo was tilted ${fix.tiltDeg.toFixed(0)}° — too steep to correct; a level retake will be more accurate.`);
      }
      if (frontPrepared.lighting?.applied) notes.push('Front photo was dark — brightened for analysis.');
      if (sidePrepared.lighting?.applied) notes.push('Side photo was dark — brightened for analysis.');
      setTiltNotes(notes);

      if (frontLandmarks.length === 0 || sideLandmarks.length === 0) {
        setFailedShots([
          ...(frontLandmarks.length === 0 ? [{ label: 'Front', url: frontPrepared.dataUrl }] : []),
          ...(sideLandmarks.length === 0 ? [{ label: 'Side', url: sidePrepared.dataUrl }] : []),
        ]);
      }
      if (frontLandmarks.length === 0 && sideLandmarks.length === 0) {
        setError("Couldn't find a person in either photo. Stand 2–3m back so your head and feet are both in frame, in good light, then retake both.");
        setRawFrontDataUrl(null);
        setRawSideDataUrl(null);
        setStep('front');
        return;
      }
      if (frontLandmarks.length === 0) {
        setError("Couldn't detect a person in the front photo. Please retake it.");
        setRawFrontDataUrl(null);
        setStep('front');
        return;
      }
      if (sideLandmarks.length === 0) {
        setError("Couldn't detect a person in the side photo. Please retake it.");
        setRawSideDataUrl(null);
        setStep('side');
        return;
      }

      const frontFraming = checkFullBodyFraming(frontLandmarks);
      if (!frontFraming.ok) {
        setError(`Front photo: ${frontFraming.problem} Please retake it.`);
        setRawFrontDataUrl(null);
        setStep('front');
        return;
      }
      const sideFraming = checkFullBodyFraming(sideLandmarks);
      if (!sideFraming.ok) {
        setError(`Side photo: ${sideFraming.problem} Please retake it.`);
        setRawSideDataUrl(null);
        setStep('side');
        return;
      }
      const pair = checkPosePair(frontLandmarks, sideLandmarks);
      if (!pair.ok) {
        setError(`${pair.problem} Please retake both photos.`);
        setRawFrontDataUrl(null);
        setRawSideDataUrl(null);
        setStep('front');
        return;
      }

      // Silhouette-based measurements, computed here where the masks live.
      // If either mask is missing the server falls back to the AI estimate.
      const geo =
        frontFix.silhouette && sideFix.silhouette && heightCm
          ? computeGeometricMeasurements(
              { landmarks: frontLandmarks, silhouette: frontFix.silhouette },
              { landmarks: sideLandmarks, silhouette: sideFix.silhouette },
              Number(heightCm)
            )
          : null;
      setGeometric(geo);

      setFront({
        dataUrl: frontFix.applied ? frontFix.canvas.toDataURL('image/jpeg', 0.85) : frontPrepared.dataUrl,
        previewUrl: frontPrepared.dataUrl,
        landmarks: frontLandmarks,
        hasCriticalIssue: assessCaptureQuality(frontLandmarks).hasCriticalIssue,
      });
      setSide({
        dataUrl: sideFix.applied ? sideFix.canvas.toDataURL('image/jpeg', 0.85) : sidePrepared.dataUrl,
        previewUrl: sidePrepared.dataUrl,
        landmarks: sideLandmarks,
        hasCriticalIssue: assessCaptureQuality(sideLandmarks, 'side').hasCriticalIssue,
      });
      setStep('review');
    } catch {
      setError('Something went wrong analyzing your photos. Please try again.');
      setStep('review');
    } finally {
      setPhotoProgress(null);
      setBusy(false);
    }
  }, [rawFrontDataUrl, rawSideDataUrl, heightCm, frontMeta, sideMeta]);

  // Kick off analysis as soon as we enter the 'analyzing' step.
  useEffect(() => {
    if (step === 'analyzing' && rawFrontDataUrl && rawSideDataUrl && !front && !side) {
      analyzeBoth();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, rawFrontDataUrl, rawSideDataUrl]);

  const submitForMeasurement = async () => {
    if (!front || !side || !heightCm) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/measure', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          heightCm: Number(heightCm),
          front: { image: front.dataUrl, landmarks: front.landmarks },
          side: { image: side.dataUrl, landmarks: side.landmarks },
          geometric: geometric ?? undefined,
        }),
      });

      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error ?? 'Measurement request failed.');
      }

      const data: MeasurementResult = await res.json();
      setResult(data);
      const initialEdits: Record<string, string> = {};
      for (const [key, value] of Object.entries(data.measurements)) {
        initialEdits[key] = String(value);
        setDisplayUnit('cm');
      }
      setEditedMeasurements(initialEdits);
      setReviewedWarnings(false);
      setStep('result');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const hasWarnings = (result?.warnings?.length ?? 0) > 0;
  const canSave = profileName.trim() && (!hasWarnings || reviewedWarnings);

  const saveProfile = async () => {
    if (!result || !canSave) return;
    setSaving(true);
    setError(null);
    try {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        router.push('/login?redirect=/measure');
        return;
      }

      // Final values reflect any edits the user made; ai_raw_measurements
      // keeps exactly what the model said, untouched — the only way to
      // ever tell later whether the AI's estimate was actually right.
      const m = Object.fromEntries(
        Object.entries(editedMeasurements).map(([k, v]) => [k, Number(v)])
      );

      const { data: inserted, error: insertError } = await supabase
        .from('measurement_profiles')
        .insert({
          user_id: user.id,
          name: profileName.trim(),
          source: 'photo',
          unit: displayUnit,
          body_height: heightCm ? Number(round1(toDisplay(Number(heightCm), displayUnit))) : null,
          shoulder_width: m.shoulder_width ?? null,
          chest_bust: m.chest ?? null,
          waist: m.waist ?? null,
          hip: m.hip ?? null,
          arm_length: m.sleeve_length ?? null,
          inseam: m.inseam ?? null,
          neck: m.neck ?? null,
          arm_hole: m.arm_hole ?? null,
          thigh: m.thigh ?? null,
          rise: m.rise ?? null,
          trouser_length: m.trouser_length ?? null,
          ai_confidence: result.confidence,
          ai_notes: result.notes ?? null,
          ai_raw_measurements: result.raw_measurements ?? result.measurements,
        })
        .select('id')
        .single();

      if (insertError) throw insertError;
      setSavedProfileId(inserted?.id ?? null);
      setSaved(true);
    } catch {
      setError('Could not save this measurement. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const startOver = () => {
    videoPool.current = null;
    setVideoAgreement(null);
    setStep('height');
    setHeightCm('');
    setGeometric(null);
    setFeet('');
    setInch('');
    setDisplayUnit('cm');
    setRawFrontDataUrl(null);
    setRawSideDataUrl(null);
    setFrontMeta(undefined);
    setSideMeta(undefined);
    setTiltNotes([]);
    setFront(null);
    setSide(null);
    setResult(null);
    setEditedMeasurements({});
    setReviewedWarnings(false);
    setError(null);
    setProfileName('');
    setSaved(false);
    setSavedProfileId(null);
  };

  /** Wipe every photo/video and begin again at photo 1 (height is kept). */
  const startFresh = () => {
    videoPool.current = null;
    setVideoAgreement(null);
    setVideoProgress(null);
    setPhotoProgress(null);
    setWorking(null);
    setVideoOpen(false);
    setCameraSlot(null);
    setRawFrontDataUrl(null);
    setRawSideDataUrl(null);
    setFrontMeta(undefined);
    setSideMeta(undefined);
    setFront(null);
    setSide(null);
    setGeometric(null);
    setResult(null);
    setTiltNotes([]);
    setFailedShots([]);
    setError(null);
    setStep(heightCm ? 'front' : 'height');
  };

  /** "Upload video": pick a file from the gallery and go straight to analysis. */
  const handleVideoFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const check = checkVideoFile(file);
    if (!check.ok) {
      setError(check.error);
      return;
    }
    setError(null);
    setWorking({ title: 'Uploading your video…', hint: 'This can take a few seconds' });
    void handleVideo({ blob: file });
  };

  const handleVideo = async (video: RecordedVideo) => {
    setVideoOpen(false);
    if (!heightCm || !Number(heightCm)) {
      setWorking(null);
      setError('Please enter your height first.');
      setStep('height');
      return;
    }
    setError(null);
    setFront(null);
    setSide(null);
    setResult(null);
    setVideoProgress({ label: 'Opening your video…', pct: 2 });
    setStep('analyzing');
    setWorking(null);
    try {
      const out = await analyzeVideo(video.blob, {
        heightCm: Number(heightCm),
        meta: video.meta,
        durationHint: video.durationSec,
        onProgress: setVideoProgress,
      });
      videoPool.current = { front: [out.front, ...out.alternatives.front], side: [out.side, ...out.alternatives.side] };
      setVideoIdx({ front: 0, side: 0 });
      setVideoAgreement(out.agreement);
      setFront(out.front);
      setSide(out.side);
      setGeometric(out.geometric);
      setTiltNotes(out.notes);
      setStep('review');
    } catch (err) {
      console.error('Video analysis failed', err);
      if (err instanceof VideoAnalysisError && err.code === 'aborted') return;
      setError(
        err instanceof VideoAnalysisError
          ? err.message
          : 'We couldn’t process that video. Please try again, or use two photos instead.'
      );
      setStep('front');
    } finally {
      setVideoProgress(null);
    }
  };

  /** Swap in the next-best frame found in the video. */
  const swapVideoFrame = (kind: 'front' | 'side') => {
    const pool = videoPool.current?.[kind];
    if (!pool || pool.length < 2) return;
    const next = (videoIdx[kind] + 1) % pool.length;
    setVideoIdx((i) => ({ ...i, [kind]: next }));
    if (kind === 'front') setFront(pool[next]);
    else setSide(pool[next]);
  };

  const retakeBoth = () => {
    videoPool.current = null;
    setVideoAgreement(null);
    setRawFrontDataUrl(null);
    setRawSideDataUrl(null);
    setFrontMeta(undefined);
    setSideMeta(undefined);
    setTiltNotes([]);
    setFront(null);
    setSide(null);
    setError(null);
    setStep('front');
  };

  const ftInToCm = (Number(feet) * 12 + Number(inch || 0)) * 2.54;
  const effectiveHeightCm = heightMode === 'ft' ? ftInToCm : Number(heightCm);
  const heightValid = effectiveHeightCm >= 100 && effectiveHeightCm <= 230;

  const toDisplay = (cm: number, unit: 'cm' | 'in') => (unit === 'in' ? cm / 2.54 : cm);
  const round1 = (n: number) => String(Math.round(n * 10) / 10);

  const switchUnit = (next: 'cm' | 'in') => {
    if (next === displayUnit) return;
    setEditedMeasurements((prev) =>
      Object.fromEntries(
        Object.entries(prev).map(([k, v]) => {
          const n = Number(v);
          if (!Number.isFinite(n)) return [k, v];
          return [k, round1(next === 'in' ? n / 2.54 : n * 2.54)];
        })
      )
    );
    setDisplayUnit(next);
  };

  const captureIssue = front?.hasCriticalIssue || side?.hasCriticalIssue;

  return (
    <div className="max-w-md md:max-w-xl mx-auto px-4 py-10 pb-28 md:pb-16">
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={handleFileChange}
      />
      <input
        ref={uploadInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleFileChange}
      />

      <input ref={videoInputRef} type="file" accept="video/*" className="hidden" onChange={handleVideoFile} />

      {videoOpen && <VideoCapture onRecorded={handleVideo} onClose={() => setVideoOpen(false)} />}
      {working && <ProcessingOverlay title={working.title} hint={working.hint} />}

      {cameraSlot && (
        <CameraCapture
          startSlot={cameraSlot}
          existingFront={cameraSlot === 'side' ? rawFrontDataUrl : null}
          onCapture={(slot, dataUrl, meta) => {
            // The camera stays open between the two shots; it closes after the side photo.
            if (slot === 'side') setCameraSlot(null);
            acceptPhoto(slot, dataUrl, meta);
          }}
          onClose={() => setCameraSlot(null)}
          onUnavailable={() => {
            setCameraSlot(null);
            setError('Could not open the camera. Allow camera access, or upload a photo instead.');
          }}
        />
      )}

      <p className="text-xs uppercase tracking-[0.14em] font-mono text-[hsl(var(--verified))] mb-2">
        Stitch-It
      </p>
      <h1 className="font-serif text-2xl md:text-3xl font-semibold mb-1">Get your measurements</h1>
      <p className="text-sm text-muted-foreground mb-8">
        Two photos and your height — we&rsquo;ll estimate the rest.
      </p>

      {error && (
        <div ref={errorRef} role="alert" className="mb-6 rounded-xl border border-[hsl(var(--rust))] bg-[hsl(var(--rust))]/5 p-3 text-sm text-[hsl(var(--rust))]">
          <div className="flex items-start gap-2">
            <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
          {failedShots.length > 0 && (
            <div className="mt-3 flex gap-3">
              {failedShots.map((f) => (
                <div key={f.label} className="w-20">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={f.url} alt={`${f.label} photo we couldn't read`} className="w-full aspect-[3/4] object-cover rounded-xl border border-[hsl(var(--rust))]/40" />
                  <p className="mt-1 text-[10px] text-center">{f.label} photo</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {step === 'height' && measuringHeight && (
        <HeightMeter
          onClose={() => setMeasuringHeight(false)}
          onUse={(cm) => {
            setHeightMode('cm');
            setHeightCm(String(cm));
            setMeasuringHeight(false);
          }}
        />
      )}

      {step === 'height' && !measuringHeight && (
        <Card className="p-5">
          <div className="flex items-center justify-between">
            <Label htmlFor="height" className="text-sm font-semibold">
              Your height
            </Label>
            <div className="flex rounded-full border border-border overflow-hidden text-xs">
              {(['cm', 'ft'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setHeightMode(m)}
                  className={`px-3 py-1 ${heightMode === m ? 'bg-[hsl(var(--ink))] text-[hsl(var(--paper))]' : ''}`}
                >
                  {m === 'cm' ? 'cm' : 'ft / in'}
                </button>
              ))}
            </div>
          </div>
          <p className="text-xs text-muted-foreground mt-1 mb-3">
            This is how we scale pixel distances into real measurements.
          </p>
          {heightMode === 'cm' ? (
            <Input
              id="height"
              type="number"
              inputMode="decimal"
              placeholder="e.g. 172"
              value={heightCm}
              onChange={(e) => setHeightCm(e.target.value)}
              min={100}
              max={230}
            />
          ) : (
            <div className="flex gap-2">
              <Input id="height" type="number" inputMode="numeric" placeholder="ft" value={feet} onChange={(e) => setFeet(e.target.value)} />
              <Input type="number" inputMode="decimal" placeholder="in" value={inch} onChange={(e) => setInch(e.target.value)} />
            </div>
          )}
          <Button type="button" variant="outline" className="w-full mt-4" onClick={() => setMeasuringHeight(true)}>
            <Ruler className="h-4 w-4 mr-2" /> Not sure? Measure my height
          </Button>
          <Button
            className="w-full mt-2"
            disabled={!heightValid}
            onClick={() => {
              if (heightMode === 'ft') setHeightCm(String(Math.round(ftInToCm * 10) / 10));
              setStep('front');
            }}
          >
            Continue
          </Button>
        </Card>
      )}

      {(step === 'front' || step === 'side') && (
        <Card className="p-5 text-center">
          {step === 'side' && rawFrontDataUrl && (
            <div className="mb-4 flex items-center gap-3 rounded-xl border border-border bg-[hsl(var(--paper))] p-2 text-left">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={rawFrontDataUrl} alt="Your saved front photo" className="h-14 w-11 shrink-0 rounded-lg object-cover" />
              <div className="flex-1 text-xs">
                <p className="font-semibold">Photo 1 saved ✓</p>
                <button
                  type="button"
                  className="mt-0.5 font-medium text-[hsl(var(--verified))] underline"
                  onClick={() => {
                    setRawFrontDataUrl(null);
                    setFrontMeta(undefined);
                    setStep('front');
                  }}
                >
                  Retake photo 1
                </button>
              </div>
            </div>
          )}
          <div className="mx-auto mb-4 h-14 w-14 rounded-full bg-[hsl(var(--verified))]/10 flex items-center justify-center">
            <Camera className="h-6 w-6 text-[hsl(var(--verified))]" />
          </div>
          <h2 className="font-semibold mb-1">
            {step === 'front' ? 'Front-facing photo' : 'Side-facing photo'}
          </h2>
          <p className="text-xs text-muted-foreground mb-3">
            {step === 'front' ? 'Photo 1 of 2' : 'Photo 2 of 2'}
          </p>
          <ul className="text-xs text-muted-foreground text-left mt-1 mb-5 space-y-1.5 list-disc list-inside">
            <li>Prop your phone up and use the 10s timer — don&rsquo;t hold it yourself</li>
            <li>Stand 2–3m back, phone at chest height and level</li>
            <li>Wear fitted clothing — no baggy layers</li>
            <li>Plain background, full body in frame, in a bright room (don&rsquo;t stand with a window behind you)</li>
            {step === 'front' ? (
              <>
                <li>Face the camera directly, feet together</li>
                <li>Arms slightly away from your sides, palms facing in</li>
              </>
            ) : (
              <>
                <li>Turn a full 90° — either direction. Your shoulders should line up one behind the other</li>
                <li>Look straight ahead, stand tall, feet together</li>
                <li>Let your arms hang straight down, relaxed</li>
              </>
            )}
            <li>Turn the sound on — the camera will talk you through it</li>
          </ul>
          <Button className="w-full" onClick={() => openCameraFor(step)}>
            <Camera className="h-4 w-4 mr-2" />
            Open camera
          </Button>
          <Button variant="outline" className="w-full mt-2" onClick={() => openUploadFor(step)}>
            <Upload className="h-4 w-4 mr-2" />
            Upload from gallery
          </Button>
          {step === 'front' && (
            <div className="mt-5 rounded-2xl border border-[#D4AF6A]/60 bg-[#D4AF6A]/10 p-4 text-left">
              <p className="text-sm font-semibold">Or use one video instead of two photos</p>
              <p className="mb-3 mt-0.5 text-xs text-muted-foreground">
                Turn slowly for about 15 seconds. We pick the best frames for you.
              </p>
              <div className="grid grid-cols-2 gap-2">
                <Button className="bg-[#B8893A] text-white hover:bg-[#9A7430]" onClick={() => setVideoOpen(true)}>
                  <Video className="mr-1.5 h-4 w-4" />
                  Record video
                </Button>
                <Button
                  variant="outline"
                  className="border-[#B8893A]/60 bg-white text-[#9A7430] hover:border-[#B8893A]"
                  onClick={() => videoInputRef.current?.click()}
                >
                  <FileVideo className="mr-1.5 h-4 w-4" />
                  Upload video
                </Button>
              </div>
            </div>
          )}
          {(step === 'side' || front || side || rawFrontDataUrl || rawSideDataUrl) && (
            <button type="button" onClick={startFresh} className="mt-4 text-xs text-muted-foreground underline">
              Start fresh
            </button>
          )}
        </Card>
      )}

      {step === 'analyzing' && (
        <Card className="p-8 text-center">
          <div className="mx-auto mb-4 h-14 w-14 rounded-full bg-[hsl(var(--verified))]/10 flex items-center justify-center">
            <ScanSearch className="h-6 w-6 text-[hsl(var(--verified))] animate-pulse" />
          </div>
          <h2 className="font-semibold mb-1">{videoProgress ? 'Analyzing your video…' : 'Analyzing your photos…'}</h2>
          <p className="text-xs text-muted-foreground">
            {(videoProgress ?? photoProgress)?.label ?? 'Detecting body landmarks in both shots.'}
          </p>
          {videoProgress || photoProgress ? (
            <div className="mx-auto mt-4 h-1.5 w-full max-w-[220px] overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-[#D4AF6A] transition-all duration-300"
                style={{ width: `${(videoProgress ?? photoProgress)!.pct}%` }}
              />
            </div>
          ) : (
            <Loader2 className="h-4 w-4 animate-spin mx-auto mt-4 text-muted-foreground" />
          )}
        </Card>
      )}

      {step === 'review' && front && side && (
        <Card className="p-5">
          <h2 className="font-semibold mb-3">Review your photos</h2>

          {captureIssue && (
            <div className="mb-4 flex items-start gap-2 rounded-xl border border-[hsl(var(--seal))] bg-[hsl(var(--seal))]/10 p-3 text-sm text-[hsl(var(--ink))]">
              <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0 text-[hsl(var(--seal))]" />
              <span>
                Some key points (like a shoulder or hip) weren&rsquo;t clearly visible in{' '}
                {front.hasCriticalIssue && side.hasCriticalIssue ? 'either photo' : front.hasCriticalIssue ? 'the front photo' : 'the side photo'}.
                {front.hasCriticalIssue
                  ? 'You can continue, but a retake with arms slightly away from your body may be more accurate.'
                  : 'You can continue, but a retake turned fully sideways, standing tall with arms hanging straight down, may be more accurate.'}
              </span>
            </div>
          )}

          {tiltNotes.length > 0 && (
            <p className="mb-3 text-xs text-muted-foreground">{tiltNotes.join(' ')}</p>
          )}

          {videoAgreement && (
            <p className={`mb-3 text-xs font-medium ${videoAgreement.level === 'low' ? 'text-[hsl(var(--rust))]' : 'text-[hsl(var(--verified))]'}`}>
              {videoAgreement.text}
            </p>
          )}

          <div className="grid grid-cols-2 gap-3 mb-5">
            <div>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={front.previewUrl} alt="Front pose" className="rounded-xl border border-border w-full aspect-[3/4] object-contain bg-muted" />
              <p className="text-xs text-center mt-1 text-muted-foreground">Front</p>
              {(videoPool.current?.front.length ?? 0) > 1 && (
                <button type="button" onClick={() => swapVideoFrame('front')} className="mx-auto mt-1 block text-xs font-medium text-[hsl(var(--verified))] underline">
                  Try another frame
                </button>
              )}
            </div>
            <div>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={side.previewUrl} alt="Side pose" className="rounded-xl border border-border w-full aspect-[3/4] object-contain bg-muted" />
              <p className="text-xs text-center mt-1 text-muted-foreground">Side</p>
              {(videoPool.current?.side.length ?? 0) > 1 && (
                <button type="button" onClick={() => swapVideoFrame('side')} className="mx-auto mt-1 block text-xs font-medium text-[hsl(var(--verified))] underline">
                  Try another frame
                </button>
              )}
            </div>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" className="flex-1" onClick={retakeBoth} disabled={busy}>
              <RotateCcw className="h-4 w-4 mr-2" /> Retake
            </Button>
            <Button className="flex-1" onClick={submitForMeasurement} disabled={busy}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Ruler className="h-4 w-4 mr-2" />}
              {busy ? 'Measuring…' : 'Get measurements'}
            </Button>
          </div>
        </Card>
      )}

      {step === 'result' && result && (
        <Card className="p-5">
          <div className="flex items-center gap-2 mb-4">
            <CheckCircle2 className="h-5 w-5 text-[hsl(var(--verified))]" />
            <h2 className="font-semibold">Your estimated measurements</h2>
          </div>

          {hasWarnings && (
            <div className="mb-4 flex items-start gap-2 rounded-xl border border-[hsl(var(--rust))] bg-[hsl(var(--rust))]/5 p-3 text-sm text-[hsl(var(--rust))]">
              <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
              <div>
                <p className="font-medium mb-1">A few numbers look off — please double-check them:</p>
                <ul className="list-disc list-inside space-y-0.5">
                  {result.warnings!.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          <div className="flex items-center justify-between mb-2">
            <p className="text-xs text-muted-foreground">Tap any value to correct it.</p>
            <div className="flex rounded-full border border-border overflow-hidden text-xs">
              {(['cm', 'in'] as const).map((u) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => switchUnit(u)}
                  className={`px-3 py-1 ${displayUnit === u ? 'bg-[hsl(var(--ink))] text-[hsl(var(--paper))]' : ''}`}
                >
                  {u}
                </button>
              ))}
            </div>
          </div>
          <div className="divide-y divide-border">
            {Object.entries(editedMeasurements).map(([label, value]) => (
              <div key={label} className="flex items-center justify-between py-2 text-sm gap-3">
                <span className="capitalize text-muted-foreground">{label.replace(/_/g, ' ')}</span>
                <div className="flex items-center gap-1.5">
                  <Input
                    type="number"
                    inputMode="decimal"
                    value={value}
                    onChange={(e) =>
                      setEditedMeasurements((prev) => ({ ...prev, [label]: e.target.value }))
                    }
                    className="w-20 h-8 text-right font-mono text-sm px-2"
                  />
                  <span className="text-xs text-muted-foreground">{displayUnit}</span>
                </div>
              </div>
            ))}
          </div>
          <button
            type="button"
            className="flex items-center gap-1.5 text-xs text-muted-foreground mt-2 hover:text-foreground"
            onClick={() => {
              const reset: Record<string, string> = {};
              for (const [key, value] of Object.entries(result.measurements)) reset[key] = round1(toDisplay(value, displayUnit));
              setEditedMeasurements(reset);
            }}
          >
            <RefreshCcw className="h-3 w-3" /> Reset to AI estimate
          </button>

          <p className="text-xs text-muted-foreground mt-4">
            Confidence: <span className="capitalize font-medium">{result.confidence}</span>
            {result.notes ? ` — ${result.notes}` : ''}
          </p>

          {saved ? (
            <div className="mt-5 rounded-xl border border-[hsl(var(--verified))] bg-[hsl(var(--verified))]/5 p-3 text-sm text-[hsl(var(--verified))] flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              Saved as &ldquo;{profileName}&rdquo;
            </div>
          ) : (
            <div className="mt-5">
              {hasWarnings && (
                <label className="flex items-start gap-2 text-xs mb-3">
                  <input
                    type="checkbox"
                    checked={reviewedWarnings}
                    onChange={(e) => setReviewedWarnings(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span>I&rsquo;ve reviewed the flagged numbers above and corrected or confirmed them.</span>
                </label>
              )}
              <Label htmlFor="profileName" className="text-sm font-semibold">
                Save this as
              </Label>
              <Input
                id="profileName"
                value={profileName}
                onChange={(e) => setProfileName(e.target.value)}
                placeholder="e.g. Suit, Agbada, My Measurements"
                className="mt-1.5"
              />
              <Button className="w-full mt-3" disabled={!canSave || saving} onClick={saveProfile}>
                {saving ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Save className="h-4 w-4 mr-2" />}
                {saving ? 'Saving…' : 'Save Measurements'}
              </Button>
            </div>
          )}

          <div className="flex gap-2 mt-3">
            {saved && (
              <Button
                variant="outline"
                className="flex-1"
                onClick={() => router.push(savedProfileId ? `/styles?measurementId=${savedProfileId}` : '/measurements')}
              >
                Select a Style
              </Button>
            )}
            <Button variant="outline" className="flex-1" onClick={startOver}>
              <RotateCcw className="h-4 w-4 mr-2" /> Measure again
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
}
