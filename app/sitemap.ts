import { MetadataRoute } from 'next';
import { createClient } from '@supabase/supabase-js';

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://stitch-it.app';

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const staticRoutes = ['', '/styles', '/shop', '/measure', '/about', '/contact', '/faq', '/privacy', '/terms'];
  const entries: MetadataRoute.Sitemap = staticRoutes.map((route) => ({
    url: `${siteUrl}${route}`,
    lastModified: new Date(),
    changeFrequency: 'weekly',
    priority: route === '' ? 1 : route === '/styles' || route === '/measure' ? 0.9 : 0.5,
  }));

  // Public catalogue pages, read with the anon key (RLS applies).
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (url && key) {
      const db = createClient(url, key, { auth: { persistSession: false } });
      const [styles, products] = await Promise.all([
        db.from('styles').select('id, slug, created_at').eq('is_active', true).limit(2000),
        db.from('products').select('id, slug, created_at').eq('is_active', true).limit(2000),
      ]);
      for (const s of styles.data ?? []) {
        entries.push({ url: `${siteUrl}/styles/${s.slug || s.id}`, lastModified: new Date(s.created_at), changeFrequency: 'weekly', priority: 0.7 });
      }
      for (const p of products.data ?? []) {
        entries.push({ url: `${siteUrl}/shop/${p.slug || p.id}`, lastModified: new Date(p.created_at), changeFrequency: 'weekly', priority: 0.6 });
      }
    }
  } catch {
    // Fall back to static routes if the catalogue can't be read.
  }
  return entries;
}
