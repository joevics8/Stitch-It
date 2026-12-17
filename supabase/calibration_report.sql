-- Suggested correction factors for photo measurements.
-- Compares what the pipeline produced (ai_raw_measurements, always cm) with the
-- final saved values after the customer/tailor corrected them. Only meaningful
-- once you have a few dozen profiles where people checked against a tape.
-- Put results in MEASURE_CALIBRATION, e.g. {"chest":1.04,"waist":0.97}.
-- Saved values are in the profile's unit; inches are converted to cm here.
with p as (
  select
    case when unit = 'in' then 2.54 else 1 end as k,
    ai_raw_measurements as raw,
    shoulder_width, chest_bust, waist, hip, arm_length, inseam, neck,
    arm_hole, thigh, rise, trouser_length
  from measurement_profiles
  where source = 'photo' and ai_raw_measurements is not null
),
pairs as (
  select 'shoulder_width' as field, (raw->>'shoulder_width')::numeric as raw, shoulder_width * k as final from p
  union all select 'chest',          (raw->>'chest')::numeric,          chest_bust * k from p
  union all select 'waist',          (raw->>'waist')::numeric,          waist * k from p
  union all select 'hip',            (raw->>'hip')::numeric,            hip * k from p
  union all select 'sleeve_length',  (raw->>'sleeve_length')::numeric,  arm_length * k from p
  union all select 'inseam',         (raw->>'inseam')::numeric,         inseam * k from p
  union all select 'neck',           (raw->>'neck')::numeric,           neck * k from p
  union all select 'arm_hole',       (raw->>'arm_hole')::numeric,       arm_hole * k from p
  union all select 'thigh',          (raw->>'thigh')::numeric,          thigh * k from p
  union all select 'rise',           (raw->>'rise')::numeric,           rise * k from p
  union all select 'trouser_length', (raw->>'trouser_length')::numeric, trouser_length * k from p
)
select
  field,
  count(*)                                                            as n,
  round(avg(final / raw)::numeric, 3)                                 as suggested_factor,
  round(percentile_cont(0.5) within group (order by final / raw)::numeric, 3) as median_factor,
  round(avg(abs(final - raw))::numeric, 1)                            as mean_abs_error_cm
from pairs
where raw > 0 and final > 0
group by field
order by field;
