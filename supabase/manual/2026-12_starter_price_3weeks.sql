-- Live CMS updates (Supabase → SQL Editor → Run). Safe to re-run.
-- 1) Starter plan price → ₹29,999 (checkout charges this too — it reads the CMS price).
UPDATE site_content
SET value = jsonb_set(
      value, '{plans}',
      (SELECT jsonb_agg(CASE WHEN p->>'name' = 'Starter' THEN jsonb_set(p, '{price}', '"₹29,999"') ELSE p END ORDER BY ord)
         FROM jsonb_array_elements(value->'plans') WITH ORDINALITY AS t(p, ord))),
    updated_at = now()
WHERE key = 'pricing';

-- 2) "21 days" → "3 weeks" everywhere in the saved site content.
UPDATE site_content
SET value = replace(replace(replace(value::text, '~21 Days', '3 Weeks'), '21 Days', '3 Weeks'), '21 days', '3 weeks')::jsonb,
    updated_at = now()
WHERE value::text ~ '21 [Dd]ays';

-- Check: Starter price + any remaining "21 days" (expect ₹29,999 and 0).
SELECT (SELECT p->>'price' FROM site_content, jsonb_array_elements(value->'plans') p
         WHERE key = 'pricing' AND p->>'name' = 'Starter') AS starter_price,
       (SELECT count(*) FROM site_content WHERE value::text ~ '21 [Dd]ays') AS rows_still_saying_21_days;
