import type { SupabaseClient } from '@supabase/supabase-js';
import { compressImageFile } from '@/lib/image-compression';

/** "15,000", "₦15 000", "15000.50" → 15000 / 15000.5. Returns null if it isn't a usable number. */
export function parseMoney(input: string): number | null {
  const cleaned = input.replace(/[₦,\s]/g, '');
  if (cleaned === '') return null;
  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/** Plain, storage-safe file name (storage rejects spaces, brackets, accents, emoji in keys). */
export function safeFileName(name: string): string {
  const ext = (name.match(/\.([a-zA-Z0-9]{2,5})$/)?.[1] ?? 'jpg').toLowerCase();
  const base =
    name.replace(/\.[^.]*$/, '').replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'photo';
  return `${base}.${ext}`;
}

/** Supabase errors are plain objects, not Error instances — read the message from either. */
export function errorText(err: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (typeof err === 'string') return err;
  const e = err as { message?: string; details?: string; hint?: string } | null;
  const msg = e?.message?.trim();
  if (!msg) return fallback;
  if (/row-level security|permission denied/i.test(msg)) {
    return 'Permission denied — make sure you are signed in as an admin.';
  }
  return e?.details ? `${msg} (${e.details})` : msg;
}

/**
 * Uploads images to a public bucket under the admin's own folder and returns their URLs.
 * If the browser can't decode a photo (e.g. HEIC) the original is uploaded instead.
 */
export async function uploadPublicImages(
  supabase: SupabaseClient,
  bucket: 'styles' | 'products',
  userId: string,
  files: File[]
): Promise<string[]> {
  const urls: string[] = [];
  for (const file of files) {
    let toUpload: File = file;
    try {
      toUpload = await compressImageFile(file);
    } catch {
      if (file.size > 10 * 1024 * 1024) throw new Error(`"${file.name}" is too large (max 10 MB).`);
    }
    const path = `${userId}/${Date.now()}-${safeFileName(toUpload.name)}`;
    const { error } = await supabase.storage
      .from(bucket)
      .upload(path, toUpload, { contentType: toUpload.type || 'image/jpeg' });
    if (error) throw error;
    urls.push(supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl);
  }
  return urls;
}
