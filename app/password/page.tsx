'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

/** Change password while signed in; the email reset link also lands here. */
export default function PasswordPage() {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    createClient().auth.getUser().then(({ data }) => setSignedIn(!!data.user));
  }, []);

  const save = async () => {
    if (password.length < 8) return setMessage('Use at least 8 characters.');
    if (password !== again) return setMessage('The two passwords do not match.');
    setBusy(true);
    const { error } = await createClient().auth.updateUser({ password });
    setBusy(false);
    setMessage(error ? error.message : 'Password changed.');
    if (!error) { setPassword(''); setAgain(''); }
  };

  return (
    <div className="mx-auto max-w-sm space-y-3 px-4 py-10 pb-32">
      <h1 className="font-serif text-2xl font-semibold">Change password</h1>
      {signedIn === false && <p className="text-sm">Please <Link href="/login?redirect=/password" className="underline">sign in</Link> first.</p>}
      {signedIn && (
        <>
          <Input type="password" autoComplete="new-password" aria-label="New password" placeholder="New password" value={password} onChange={(e) => setPassword(e.target.value)} />
          <Input type="password" autoComplete="new-password" aria-label="Repeat new password" placeholder="Repeat new password" value={again} onChange={(e) => setAgain(e.target.value)} />
          <p role="status" className="text-sm">{message}</p>
          <Button className="w-full" disabled={busy} onClick={save}>Save password</Button>
        </>
      )}
    </div>
  );
}
