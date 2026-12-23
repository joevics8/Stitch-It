'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Loader2, Star } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { createClient } from '@/lib/supabase/client';

export function ReviewForm({ productId }: { productId: string }) {
  const router = useRouter();
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [rating, setRating] = useState(0);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    createClient()
      .auth.getUser()
      .then(({ data }) => setSignedIn(!!data.user));
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (rating < 1) return setError('Please choose a star rating.');
    setBusy(true);
    setError(null);
    const supabase = createClient();
    const { data } = await supabase.auth.getUser();
    if (!data.user) {
      setBusy(false);
      return setError('Please sign in to leave a review.');
    }
    const { error: insertError } = await supabase.from('product_reviews').insert({
      product_id: productId,
      user_id: data.user.id,
      rating,
      title: title.trim() || null,
      body: body.trim() || null,
    });
    setBusy(false);
    if (insertError) {
      setError(
        insertError.code === '23505'
          ? 'You have already reviewed this product.'
          : `We couldn’t post your review: ${insertError.message}`
      );
      return;
    }
    setDone(true);
    router.refresh();
  };

  if (signedIn === null) return null;
  if (!signedIn) {
    return (
      <p className="text-sm text-muted-foreground">
        <Link href={`/login?redirect=${encodeURIComponent(`/shop/${productId}`)}`} className="font-semibold text-[hsl(var(--verified))] underline">
          Sign in
        </Link>{' '}
        to write a review.
      </p>
    );
  }
  if (done) return <p className="text-sm font-medium text-[hsl(var(--verified))]">Thanks — your review is posted.</p>;

  return (
    <form onSubmit={submit} className="space-y-3 rounded-2xl bg-white shadow-sm border border-border p-4">
      <p className="text-sm font-semibold">Write a review</p>
      <div className="flex gap-1" role="radiogroup" aria-label="Rating">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" onClick={() => setRating(n)} aria-label={`${n} star${n > 1 ? 's' : ''}`}>
            <Star className={`h-7 w-7 ${n <= rating ? 'fill-[#E0A82E] text-[#E0A82E]' : 'text-muted-foreground/40'}`} />
          </button>
        ))}
      </div>
      <input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        maxLength={100}
        placeholder="Headline (optional)"
        className="w-full rounded-xl border border-border bg-white px-3 py-2 text-sm"
      />
      <textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        maxLength={1000}
        rows={3}
        placeholder="Tell others what you think (optional)"
        className="w-full rounded-xl border border-border bg-white px-3 py-2 text-sm"
      />
      {error && <p role="alert" className="text-sm text-[hsl(var(--rust))]">{error}</p>}
      <Button type="submit" disabled={busy}>
        {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
        Post review
      </Button>
    </form>
  );
}
