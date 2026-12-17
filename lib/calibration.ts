/**
 * Per-measurement correction factors fitted from real tape-measured people.
 * Override without a deploy via MEASURE_CALIBRATION='{"chest":1.04,"waist":0.97}'.
 * See supabase/calibration_report.sql for the query that suggests factors.
 */
const DEFAULT_FACTORS: Record<string, number> = {};

function loadFactors(): Record<string, number> {
  const factors = { ...DEFAULT_FACTORS };
  try {
    const env = process.env.MEASURE_CALIBRATION;
    if (env) {
      for (const [k, v] of Object.entries(JSON.parse(env) as Record<string, unknown>)) {
        if (typeof v === 'number' && v > 0.5 && v < 1.5) factors[k] = v;
      }
    }
  } catch {
    // ignore malformed override
  }
  return factors;
}

export function applyCalibration(measurements: Record<string, number>): Record<string, number> {
  const f = loadFactors();
  return Object.fromEntries(
    Object.entries(measurements).map(([k, v]) => [k, Math.round(v * (f[k] ?? 1) * 10) / 10])
  );
}
