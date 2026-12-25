/** Is this picked file something we should try to read as a video? Phones often leave `type` empty. */
const VIDEO_EXT = /\.(mp4|m4v|mov|webm|3gp|3gpp|mkv|avi)$/i;
export const MAX_VIDEO_BYTES = 300 * 1024 * 1024;

export type VideoFileCheck = { ok: true } | { ok: false; error: string };

export function checkVideoFile(file: { name?: string; type?: string; size?: number } | null | undefined): VideoFileCheck {
  if (!file) return { ok: false, error: 'No file was selected.' };
  const type = typeof file.type === 'string' ? file.type.toLowerCase() : '';
  const name = typeof file.name === 'string' ? file.name : '';
  const looksVideo = type.startsWith('video/') || (type === '' && VIDEO_EXT.test(name));
  if (!looksVideo) return { ok: false, error: 'That doesn’t look like a video. Please choose a video file (MP4 or MOV).' };
  if (typeof file.size === 'number' && file.size <= 0) return { ok: false, error: 'That video file is empty.' };
  if (typeof file.size === 'number' && file.size > MAX_VIDEO_BYTES) {
    return { ok: false, error: 'That video is too large (over 300 MB). Record a shorter one of about 15 seconds.' };
  }
  return { ok: true };
}
