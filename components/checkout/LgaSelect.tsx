'use client';

import { useState } from 'react';
import { Input } from '@/components/ui/input';
import { getAreasForState } from '@/lib/nigeria-locations';

const OTHER = '__other__';
const FIELD = 'mt-1 w-full rounded-sm border border-border bg-background px-3 py-2.5 text-sm disabled:opacity-50';

/** Dropdown of areas in the chosen state. Remount (key={state}) when the state changes. */
export function LgaSelect({ state, value, onChange }: { state: string; value: string; onChange: (v: string) => void }) {
  const [other, setOther] = useState(false);
  const areas = [...getAreasForState(state)].sort((a, b) => a.localeCompare(b));

  return (
    <>
      <select
        aria-label="LGA or area"
        value={other ? OTHER : value}
        disabled={!state}
        onChange={(e) => {
          const next = e.target.value;
          setOther(next === OTHER);
          onChange(next === OTHER ? '' : next);
        }}
        className={FIELD}
      >
        <option value="">{state ? 'Select LGA / area' : 'Select state first'}</option>
        {areas.map((a) => (
          <option key={a} value={a}>{a}</option>
        ))}
        {state && <option value={OTHER}>Other (type it)</option>}
      </select>
      {other && (
        <Input value={value} onChange={(e) => onChange(e.target.value)} placeholder="Type your LGA or area" className="mt-2" />
      )}
    </>
  );
}
