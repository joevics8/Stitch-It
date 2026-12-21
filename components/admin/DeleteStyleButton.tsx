'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { errorText } from '@/lib/admin-form';

export function DeleteStyleButton({ styleId, styleName }: { styleId: string; styleName: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  const handleDelete = async () => {
    if (!confirm(`Delete "${styleName}"? This can't be undone.`)) return;
    setBusy(true);
    const supabase = createClient();
    const { error } = await supabase.from('styles').delete().eq('id', styleId);
    setBusy(false);
    if (error) {
      alert(`Could not delete this style: ${errorText(error)}`);
      return;
    }
    router.refresh();
  };

  return (
    <button
      onClick={handleDelete}
      disabled={busy}
      className="text-[hsl(var(--rust))] font-medium disabled:opacity-50"
    >
      {busy ? 'Deleting…' : 'Delete'}
    </button>
  );
}
