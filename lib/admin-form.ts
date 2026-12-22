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
 * Photos the browser can't decode (e.g. HEIC) are rejected rather than stored broken.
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
      // Storing an undecodable original (e.g. HEIC) would leave a broken image on the storefront.
      throw new Error(`"${file.name}" can't be read as an image. Please use a JPG, PNG or WebP.`);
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

/** One image slot in an admin form: either already saved (url) or newly picked (file). */
export type ImageItem = { id: string; url?: string; file?: File };

/** Uploads the new files in order and returns the final list of URLs, keeping the admin's ordering. */
export async function uploadImageItems(
  supabase: SupabaseClient,
  bucket: 'styles' | 'products',
  userId: string,
  items: ImageItem[]
): Promise<string[]> {
  const out: string[] = [];
  for (const item of items) {
    if (item.url) out.push(item.url);
    else if (item.file) out.push((await uploadPublicImages(supabase, bucket, userId, [item.file]))[0]);
  }
  return out;
}
