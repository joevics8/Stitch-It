import { describe, expect, it } from 'vitest';
import { MAX_VIDEO_BYTES, checkVideoFile } from '@/lib/video-file';

describe('checkVideoFile', () => {
  it.each([
    ['video/mp4', 'a.mp4'],
    ['video/quicktime', 'IMG_1.MOV'],
    ['video/webm', 'rec.webm'],
    ['VIDEO/MP4', 'x'],
    ['', 'VID_2026.mp4'], // some Android pickers give no mime type
    ['', 'clip.MOV'],
    ['', 'clip.3gp'],
  ])('accepts %s %s', (type, name) => {
    expect(checkVideoFile({ type, name, size: 1000 }).ok).toBe(true);
  });
  it.each([
    ['image/jpeg', 'a.jpg'],
    ['application/pdf', 'a.pdf'],
    ['', 'notes.txt'],
    ['', ''],
    ['text/plain', 'a.mp4.txt'],
  ])('rejects %s %s', (type, name) => {
    expect(checkVideoFile({ type, name, size: 1000 }).ok).toBe(false);
  });
  it('rejects empty and oversized files', () => {
    expect(checkVideoFile({ type: 'video/mp4', name: 'a.mp4', size: 0 }).ok).toBe(false);
    expect(checkVideoFile({ type: 'video/mp4', name: 'a.mp4', size: MAX_VIDEO_BYTES + 1 }).ok).toBe(false);
    expect(checkVideoFile({ type: 'video/mp4', name: 'a.mp4', size: MAX_VIDEO_BYTES }).ok).toBe(true);
  });
  it('never throws on null/undefined/odd input', () => {
    expect(checkVideoFile(null).ok).toBe(false);
    expect(checkVideoFile(undefined).ok).toBe(false);
    expect(checkVideoFile({}).ok).toBe(false);
    expect(() => checkVideoFile({ name: 5 as unknown as string, type: 7 as unknown as string })).not.toThrow();
  });
});
