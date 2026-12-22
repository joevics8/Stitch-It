'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Loader2, AlertCircle, CheckCircle2, Paperclip } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card } from '@/components/ui/card';
import { createClient } from '@/lib/supabase/client';
import { compressImageFile } from '@/lib/image-compression';
import { LgaSelect } from '@/components/checkout/LgaSelect';
import { NIGERIA_STATES } from '@/lib/orders';

export function RequestStyleForm({ serviceLabel }: { serviceLabel?: string }) {
  const router = useRouter();
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imageLink, setImageLink] = useState('');
  const [gender, setGender] = useState<'male' | 'female' | 'kid' | ''>('');
  const [forSelf, setForSelf] = useState<'yes' | 'no' | ''>('');
  // Arriving from a homepage service (asoebi, uniforms…) starts the description with it.
  const [description, setDescription] = useState(serviceLabel ? `${serviceLabel}: ` : '');
  const [customization, setCustomization] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [phone, setPhone] = useState('');
  const [deliveryState, setDeliveryState] = useState('');
  const [deliveryArea, setDeliveryArea] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const submitRef = useRef<HTMLButtonElement>(null);

  // The submit button is at the bottom of a long form, so an error shown only at the top
  // is invisible and the button looks dead. Mirror it above the button and keep that in view.
  useEffect(() => {
    if (error) submitRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [error]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!description.trim()) {
      setError('Please describe the style you want.');
      return;
    }
    // Digits only, so "0803 123 4567" and "+234 803 123 4567" both pass.
    if (phone.replace(/\D/g, '').length < 10) {
      setError('Please enter a valid phone / WhatsApp number (at least 10 digits).');
      return;
    }
    const link = imageLink.trim();
    if (link && !/^https?:\/\//i.test(link)) {
      setError('The reference link must start with http:// or https://');
      return;
    }
    if (imageFile && !imageFile.type.startsWith('image/')) {
      setError('The reference file must be an image.');
      return;
    }
    const qty = Math.floor(Number(quantity));
    if (!Number.isFinite(qty) || qty < 1 || qty > 5000) {
      setError('Number of orders must be between 1 and 5000.');
      return;
    }
    setBusy(true);
    setError(null);

    const supabase = createClient();
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        router.push(`/login?redirect=${encodeURIComponent('/request-style')}`);
        return;
      }

      let image_url: string | null = null;
      if (imageFile) {
        setStatus('Uploading photo…');
        let toUpload: File = imageFile;
        try {
          toUpload = await compressImageFile(imageFile);
        } catch {
          // Some formats (e.g. HEIC) can't be decoded by the browser. Upload the original if it's small enough.
          if (imageFile.size > 10 * 1024 * 1024) {
            throw new Error('That image is too large. Please use one under 10 MB.');
          }
        }
        // Storage rejects many characters in keys (spaces, brackets, accents, emoji): keep it plain.
        const ext = (toUpload.name.match(/\.([a-zA-Z0-9]{2,5})$/)?.[1] ?? 'jpg').toLowerCase();
        const base = toUpload.name.replace(/\.[^.]*$/, '').replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'photo';
        const path = `${user.id}/${Date.now()}-${base}.${ext}`;
        const { error: uploadError } = await supabase.storage
          .from('style-requests')
          .upload(path, toUpload, { contentType: toUpload.type || 'image/jpeg' });
        if (uploadError) throw uploadError;
        // Store the file path; the admin page creates a fresh link each time it is viewed.
        image_url = path;
      }

      setStatus('Sending your request…');
      const { error: insertError } = await supabase.from('style_requests').insert({
        user_id: user.id,
        image_url,
        image_link: link || null,
        gender: gender || null,
        for_self: forSelf === 'yes' ? true : forSelf === 'no' ? false : null,
        description: description.trim(),
        customization: customization.trim() || null,
        quantity: qty,
        phone: phone.trim(),
        delivery_location: [deliveryArea.trim(), deliveryState].filter(Boolean).join(', ') || null,
      });

      if (insertError) throw insertError;
      setSuccess(true);
    } catch (err) {
      // Supabase returns plain objects, not Error instances, so read .message from either.
      const raw = (err as { message?: string } | null)?.message ?? '';
      console.error('Style request failed', err);
      if (/size|too large|exceeded/i.test(raw)) setError('That image is too large. Please use one under 10 MB.');
      else if (/mime|not supported|invalid.*type/i.test(raw)) setError('That file type isn\u2019t supported. Please attach a JPG, PNG or WebP image.');
      else setError(`We couldn\u2019t submit your request${raw ? `: ${raw}` : '. Check your connection and try again.'}`);
    } finally {
      setBusy(false);
      setStatus(null);
    }
  };

  if (success) {
    return (
      <div className="max-w-md mx-auto px-4 py-20 text-center">
        <CheckCircle2 className="h-10 w-10 text-[hsl(var(--verified))] mx-auto mb-4" />
        <h1 className="font-serif text-2xl font-semibold mb-2">Request submitted</h1>
        <p className="text-sm text-muted-foreground">
          We&rsquo;ll review your style and reach out on WhatsApp with a quote.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <Link href="/styles" className="rounded-sm bg-[hsl(var(--ink))] text-[hsl(var(--paper))] font-semibold px-5 py-2.5 hover:opacity-90">
            Browse styles
          </Link>
          <Link href="/" className="rounded-sm border border-border font-semibold px-5 py-2.5 hover:border-[hsl(var(--verified))]">
            Home
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-lg md:max-w-2xl mx-auto px-4 py-10 pb-32 md:pb-16">
      <p className="text-xs uppercase tracking-[0.14em] font-mono text-[hsl(var(--verified))] mb-2">
        Stitch-It
      </p>
      <h1 className="font-serif text-2xl md:text-3xl font-semibold mb-1">
        {serviceLabel ? `Get a quote: ${serviceLabel}` : 'Request a Style'}
      </h1>
      <p className="text-sm text-muted-foreground mb-8">
        {serviceLabel
          ? 'Tell us what you need — the style, how many people, and when. Set the quantity below and we\u2019ll reach out with a quote.'
          : 'Have a specific style you want to sew? Upload a picture below and fill out the form — we\u2019ll reach out with a quote.'}
      </p>

      <form onSubmit={handleSubmit} className="space-y-5">
        {error && (
          <div className="flex items-start gap-2 rounded-sm border border-[hsl(var(--rust))] bg-[hsl(var(--rust))]/5 p-3 text-sm text-[hsl(var(--rust))]">
            <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <Card className="p-4">
          <Label className="text-sm font-semibold text-[hsl(var(--verified))]">Reference image</Label>
          <div className="mt-2 flex items-center gap-2">
            <label className="flex items-center gap-2 rounded-sm border border-border px-3 py-2.5 text-sm font-medium cursor-pointer hover:border-[hsl(var(--verified))] transition-colors">
              <Paperclip className="h-4 w-4" />
              {imageFile ? imageFile.name : 'Attach image file'}
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => setImageFile(e.target.files?.[0] ?? null)}
              />
            </label>
          </div>
          <p className="text-xs text-muted-foreground mt-2 mb-3">— or —</p>
          <Input
            type="url"
            value={imageLink}
            onChange={(e) => setImageLink(e.target.value)}
            placeholder="Paste a Pinterest, Instagram, etc. link"
          />
        </Card>

        <div>
          <Label className="text-sm font-semibold">Is this for a Male, Female, or Kid?</Label>
          <div className="flex gap-2 mt-1.5">
            {(['female', 'male', 'kid'] as const).map((g) => (
              <button
                type="button"
                key={g}
                onClick={() => setGender(g)}
                className={`flex-1 rounded-sm border py-2.5 text-sm font-medium capitalize transition-colors ${
                  gender === g
                    ? 'border-[hsl(var(--verified))] bg-[hsl(var(--verified))]/10 text-[hsl(var(--verified))]'
                    : 'border-border'
                }`}
              >
                {g}
              </button>
            ))}
          </div>
        </div>

        <div>
          <Label className="text-sm font-semibold">Is this outfit for you?</Label>
          <div className="flex gap-2 mt-1.5">
            {(['yes', 'no'] as const).map((v) => (
              <button
                type="button"
                key={v}
                onClick={() => setForSelf(v)}
                className={`flex-1 rounded-sm border py-2.5 text-sm font-medium capitalize transition-colors ${
                  forSelf === v
                    ? 'border-[hsl(var(--verified))] bg-[hsl(var(--verified))]/10 text-[hsl(var(--verified))]'
                    : 'border-border'
                }`}
              >
                {v}
              </button>
            ))}
          </div>
        </div>

        <div>
          <Label htmlFor="description" className="text-sm font-semibold">
            Describe style
          </Label>
          <textarea
            id="description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            required
            rows={3}
            className="mt-1.5 w-full rounded-sm border border-border bg-background px-3 py-2.5 text-sm"
            placeholder="e.g. Off-shoulder lace gown, mermaid fit, floor-length..."
          />
        </div>

        <div>
          <Label htmlFor="customization" className="text-sm font-semibold">
            Any specific customization?
          </Label>
          <textarea
            id="customization"
            value={customization}
            onChange={(e) => setCustomization(e.target.value)}
            rows={2}
            className="mt-1.5 w-full rounded-sm border border-border bg-background px-3 py-2.5 text-sm"
            placeholder="Colors, fabric preferences, added details..."
          />
        </div>

        <div>
          <Label htmlFor="quantity" className="text-sm font-semibold">
            Number of orders
          </Label>
          <Input
            id="quantity"
            type="number"
            min={1}
            max={5000}
            inputMode="numeric"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            className="mt-1.5"
          />
        </div>

        <div>
          <Label htmlFor="phone" className="text-sm font-semibold">
            Phone / WhatsApp number
          </Label>
          <Input
            id="phone"
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            required
            placeholder="e.g. 0803 123 4567"
            className="mt-1.5"
          />
        </div>

        <div>
          <Label htmlFor="delivery" className="text-sm font-semibold">
            Where would this be delivered?
          </Label>
          <select
            id="delivery"
            value={deliveryState}
            onChange={(e) => {
              setDeliveryState(e.target.value);
              setDeliveryArea('');
            }}
            className="mt-1.5 w-full rounded-sm border border-border bg-background px-3 py-2.5 text-sm"
          >
            <option value="">Select State</option>
            {NIGERIA_STATES.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <LgaSelect key={deliveryState} state={deliveryState} value={deliveryArea} onChange={setDeliveryArea} />
        </div>

        {error && (
          <p role="alert" className="flex items-start gap-2 text-sm text-[hsl(var(--rust))]">
            <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
            <span>{error}</span>
          </p>
        )}
        <Button ref={submitRef} type="submit" className="w-full" disabled={busy}>
          {busy && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
          {busy ? status ?? 'Submitting…' : 'Submit Request'}
        </Button>
      </form>
    </div>
  );
}
