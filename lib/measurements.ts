export interface MeasurementProfile {
  id: string;
  user_id: string;
  name: string;
  source: 'manual' | 'photo';
  unit: 'cm' | 'in';
  body_height: number | null;
  head_circumference: number | null;
  neck: number | null;
  shoulder_width: number | null;
  chest_bust: number | null;
  arm_hole: number | null;
  arm_length: number | null;
  waist: number | null;
  hip: number | null;
  wrist_circumference: number | null;
  inseam: number | null;
  trouser_length: number | null;
  rise: number | null;
  thigh: number | null;
  ai_confidence: 'low' | 'medium' | 'high' | null;
  ai_notes: string | null;
  created_at: string;
  updated_at: string;
}

export const MEASUREMENT_FIELDS: { key: keyof MeasurementProfile; label: string }[] = [
  { key: 'body_height', label: 'Body Height' },
  { key: 'head_circumference', label: 'Head Circumference' },
  { key: 'neck', label: 'Neck' },
  { key: 'shoulder_width', label: 'Shoulder Width' },
  { key: 'chest_bust', label: 'Chest / Bust' },
  { key: 'arm_hole', label: 'Arm Hole' },
  { key: 'arm_length', label: 'Arm Length' },
  { key: 'waist', label: 'Waist Size' },
  { key: 'hip', label: 'Hip Measurement' },
  { key: 'wrist_circumference', label: 'Wrist Circumference' },
  { key: 'inseam', label: 'Lap Length / Inseam' },
  { key: 'trouser_length', label: 'Trouser Length / Outseam' },
  { key: 'rise', label: 'Rise' },
  { key: 'thigh', label: 'Thigh' },
];

/** "Chest 96 · Waist 80 · Hip 98 cm": enough to tell saved profiles apart. */
export function measurementSummary(p: MeasurementProfile): string {
  const parts = [
    p.chest_bust && `Chest ${p.chest_bust}`,
    p.waist && `Waist ${p.waist}`,
    p.hip && `Hip ${p.hip}`,
  ].filter(Boolean);
  return parts.length ? `${parts.join(', ')} ${p.unit}` : 'No chest, waist or hip recorded';
}

// Very wide adult-and-child ranges in cm: outside these is almost always a typo or wrong unit.
const USUAL_CM: Partial<Record<keyof MeasurementProfile, [number, number]>> = {
  body_height: [70, 215], neck: [20, 55], shoulder_width: [20, 65], chest_bust: [45, 160],
  waist: [40, 160], hip: [45, 170], arm_length: [20, 85], inseam: [20, 100], thigh: [25, 90],
};

/** Labels of values worth a second look. Empty when everything looks normal. */
export function unusualFields(values: Record<string, string>, unit: 'cm' | 'in'): string[] {
  return MEASUREMENT_FIELDS.filter((f) => {
    const range = USUAL_CM[f.key];
    const cm = Number(values[f.key]) * (unit === 'in' ? 2.54 : 1);
    return range && values[f.key] !== '' && (cm < range[0] || cm > range[1]);
  }).map((f) => f.label);
}
