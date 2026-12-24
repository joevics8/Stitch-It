'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Loader2, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { AddedToBag } from '@/components/cart/AddedToBag';
import { createClient } from '@/lib/supabase/client';
import { FITS, styleNotes } from '@/lib/styles';
import { addBagLine } from '@/lib/add-to-bag';
import { measurementSummary, type MeasurementProfile } from '@/lib/measurements';

const COLORS: { name: string; swatch: string }[] = [
  { name: 'Default', swatch: 'conic-gradient(#d4af6a, #0f7a6c, #0f1b33, #d4af6a)' },
  { name: 'Black', swatch: '#111111' },
  { name: 'Blue', swatch: '#1e4fa8' },
  { name: 'Red', swatch: '#b3261e' },
  { name: 'Green', swatch: '#1f7a45' },
  { name: 'Purple', swatch: '#6b3fa0' },
  { name: 'Yellow', swatch: '#e2b93b' },
  { name: 'Grey', swatch: '#8a8f98' },
];

const chip = (on: boolean) =>
  `rounded-full border px-4 py-2 text-sm transition-colors ${
    on ? 'border-[hsl(var(--ink))] bg-[hsl(var(--ink))] text-[hsl(var(--paper))]' : 'border-border'
  }`;

export function StyleOrderPanel({ styleId, materials }: { styleId: string; materials: string[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const [profiles, setProfiles] = useState<MeasurementProfile[] | null>(null);
  const [profileId, setProfileId] = useState('');
  const [material, setMaterial] = useState(materials[0] ?? '');
  const [color, setColor] = useState('Default');
  const [fit, setFit] = useState<string>('Regular');
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    createClient()
      .from('measurement_profiles')
      .select('*')
      .order('created_at', { ascending: false })
      .then(({ data }) => {
        const rows = (data ?? []) as MeasurementProfile[];
        setProfiles(rows);
        if (rows.length === 1) setProfileId(rows[0].id);
      });
  }, []);

  const choose = (set: (v: string) => void, value: string) => {
    set(value);
    setAdded(false);
    setError(null);
  };

  const add = async (buyNow: boolean) => {
    const supabase = createClient();
    setBusy(true);
    setError(null);
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      router.push(`/login?redirect=${encodeURIComponent(pathname)}`);
      return;
    }
    if (!profileId && profiles?.length) {
      setError('Choose which measurements we should sew to.');
      setBusy(false);
      return;
    }
    const ok = await addBagLine(
      supabase,
      { userId: user.id, styleId, color, notes: styleNotes(material, fit), measurementProfileId: profileId },
      !buyNow
    );
    if (!ok) {
      setError('Could not add this to your bag. Please try again.');
      setBusy(false);
      return;
    }
    if (buyNow) router.push('/checkout');
    else {
      setAdded(true);
      setBusy(false);
    }
  };

  return (
    <div className="space-y-7">
      <fieldset>
        <legend className="font-serif text-lg font-semibold">Whose measurements?</legend>
        {profiles === null ? (
          <p className="mt-2 text-sm text-muted-foreground">Loading your measurements…</p>
        ) : (
          <div className="mt-3 space-y-2">
            {profiles.map((p) => (
              <label
                key={p.id}
                className={`flex cursor-pointer items-center gap-3 rounded-lg border p-3 ${
                  profileId === p.id ? 'border-[hsl(var(--verified))] bg-[hsl(var(--verified))]/5' : 'border-border'
                }`}
              >
                <input
                  type="radio"
                  name="measurement"
                  checked={profileId === p.id}
                  onChange={() => choose(setProfileId, p.id)}
                  className="accent-[hsl(var(--verified))]"
                />
                <span className="min-w-0">
                  <span className="block text-sm font-medium">{p.name}</span>
                  <span className="block text-xs text-muted-foreground">{measurementSummary(p)}</span>
                </span>
              </label>
            ))}
            <Link
              href="/measurements"
              className="flex items-center gap-2 rounded-lg border border-dashed border-border p-3 text-sm font-medium text-[hsl(var(--verified))]"
            >
              <Plus className="h-4 w-4" />
              {profiles.length ? 'Add new measurements' : 'Add your measurements'}
            </Link>
          </div>
        )}
      </fieldset>

      {materials.length > 0 && (
        <fieldset>
          <legend className="font-serif text-lg font-semibold">Fabric</legend>
          <div className="mt-3 flex flex-wrap gap-2">
            {materials.map((m) => (
              <button key={m} type="button" aria-pressed={material === m} onClick={() => choose(setMaterial, m)} className={chip(material === m)}>
                {m}
              </button>
            ))}
          </div>
        </fieldset>
      )}

      <fieldset>
        <legend className="font-serif text-lg font-semibold">Fit</legend>
        <div className="mt-3 flex gap-2">
          {FITS.map((f) => (
            <button key={f} type="button" aria-pressed={fit === f} onClick={() => choose(setFit, f)} className={chip(fit === f)}>
              {f}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="font-serif text-lg font-semibold">
          Colour: <span className="font-normal">{color === 'Default' ? 'as pictured' : color}</span>
        </legend>
        <div className="mt-3 flex flex-wrap gap-3">
          {COLORS.map((c) => (
            <button
              key={c.name}
              type="button"
              aria-label={c.name === 'Default' ? 'As pictured' : c.name}
              aria-pressed={color === c.name}
              onClick={() => choose(setColor, c.name)}
              style={{ background: c.swatch }}
              className={`h-9 w-9 rounded-full ring-offset-2 ring-offset-[hsl(var(--paper))] ${
                color === c.name ? 'ring-2 ring-[hsl(var(--ink))]' : 'ring-1 ring-border'
              }`}
            />
          ))}
        </div>
      </fieldset>

      {error && (
        <p role="alert" className="text-sm text-[hsl(var(--rust))]">
          {error}
        </p>
      )}

      {added ? (
        <AddedToBag onAddAnother={() => setAdded(false)} />
      ) : (
        <div className="flex gap-2">
          <Button variant="outline" className="h-12 flex-1" disabled={busy || profiles === null} onClick={() => add(false)}>
            Add to bag
          </Button>
          <Button className="h-12 flex-1" disabled={busy || profiles === null} onClick={() => add(true)}>
            {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Buy now
          </Button>
        </div>
      )}
    </div>
  );
}
