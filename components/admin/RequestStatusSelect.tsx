'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { errorText } from '@/lib/admin-form';

const STATUSES = ['pending', 'quoted', 'cancelled'] as const;
type Status = (typeof STATUSES)[number];

export function RequestStatusSelect({ requestId, status }: { requestId: string; status: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [value, setValue] = useState<string>(status);

  const handleChange = async (next: Status) => {
    const previous = value;
    setValue(next);
    setBusy(true);
    const { error } = await createClient().from('style_requests').update({ status: next }).eq('id', requestId);
    setBusy(false);
    if (error) {
      alert(`Could not update the request: ${errorText(error)}`);
      setValue(previous);
      return;
    }
    router.refresh();
  };

  return (
    <div className="flex items-center gap-2">
      <select
        value={value}
        disabled={busy}
        onChange={(e) => handleChange(e.target.value as Status)}
        className="rounded-full border border-border bg-background px-2 py-1 text-xs capitalize disabled:opacity-50"
      >
        {STATUSES.map((s) => (
          <option key={s} value={s}>{s}</option>
        ))}
      </select>
      {busy && <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />}
    </div>
  );
}
