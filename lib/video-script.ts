/**
 * The spoken/on-screen script for the turning video, by second.
 *
 * The video must START and END facing the camera and holding still: those are the sharp,
 * true-front frames the measurement needs (see tests/video-script.spec.ts).
 */
export const COUNTDOWN = 5;
export const MIN_SECONDS = 10;
export const MAX_SECONDS = 18;

export interface Cue {
  at: number;
  text: string;
  speech: string;
}

export const SCRIPT: Cue[] = [
  { at: 0, text: 'Face the camera. Hold still.', speech: 'Face the camera. Hold still.' },
  { at: 3, text: 'Turn slowly to your side', speech: 'Now turn slowly to your side.' },
  { at: 6, text: 'Side view — arms relaxed', speech: 'Side view. Keep your arms relaxed.' },
  { at: 9, text: 'Keep turning — show your back', speech: 'Keep turning. Show your back.' },
  { at: 12, text: 'Come round to the other side', speech: 'Come around to the other side.' },
  { at: 15, text: 'Face the camera. Hold still.', speech: 'Face the camera again. Hold still.' },
];

export function cueAt(elapsed: number): Cue {
  const t = Number.isFinite(elapsed) ? elapsed : 0;
  let cue = SCRIPT[0];
  for (const c of SCRIPT) if (t >= c.at) cue = c;
  return cue;
}
