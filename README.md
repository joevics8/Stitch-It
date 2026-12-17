# Stitch-It

Made-to-measure tailoring: get body measurements from two photos, pick a style, order.

Next.js (App Router) · Supabase · Tailwind · Paystack · MediaPipe + Gemini.

## Setup
1. `cp .env.example .env.local` and fill in the values.
2. Apply `supabase/migrations/*` to your Supabase project.
3. `npm install && npm run dev`

See `supabase/calibration_report.sql` for tuning photo-measurement accuracy.
