-- Portfolio: publication year from oakbridge.in (Specifications → Publication Year)
-- and saved newest first. Same-year titles are ordered by launch date / ISBN
-- sequence (later ISBN = published later). Also clears a broken "link" that
-- held keywords instead of a URL. Safe to re-run. (Supabase → SQL Editor → Run)

WITH m(title, yr, rk) AS (VALUES
  ('Nadumuttam - The Courtyard of Stories and Memories', '2026', 1),  -- launched 10 Nov 2026
  ('Who Controls Your Mind? Algorithms, Artificial Intelligence and the New Battle for Autonomy', '2026', 2),  -- launched 26 Oct 2026
  ('A Reasonable Man – A Story of Choices, Courage and the Cost of Playing It Safe', '2026', 3),  -- launched 15 Oct 2026
  ('Tales of Wagging Tails', '2025', 4),  -- ISBN 9788199305267
  ('Pet Care Made Easy', '2025', 5),  -- ISBN 9788199305236
  ('Guardians of the Boardroom: A Strategic Guide To Boardroom Excellence, Ethical Leadership, And Risk Oversight', '2025', 6),  -- ISBN 9788199305205
  ('Balance Sheet of the Soul (2/e)', '2025', 7),  -- ISBN 9788198874085, 2nd edition
  ('Unfiltered and Unapologetic', '2025', 8),  -- ISBN 9788198661135
  ('Yogi @ Corporate Street', '2025', 9),  -- ISBN 9788198348869
  ('Sheroes Amongst Us', '2025', 10),  -- ISBN 9788198348821
  ('The Journey To The Earth of A Star', '2024', 11),  -- ISBN 9788198751249
  ('Balance Sheet of the Soul', '2024', 12),  -- ISBN 9789391032951, 1st edition
  ('The Good Divorce', '2023', 13),  -- oakbridge.in: 2023
  ('Nautanki Saala and Other Stories', '2022', 14),  -- oakbridge.in: 2022
  ('Miracles do Happen', '2021', 15),  -- oakbridge.in: 2021
  ('Heroes Amongst Us', '2019', 16),  -- oakbridge.in: 2019
  ('Fairytales – A Poetry Anthology', '', 17)  -- not on oakbridge.in — add the year in Admin
),
items AS (
  SELECT e.item, e.ord, m.yr, COALESCE(m.rk, 100 + e.ord) AS rk
  FROM site_content s
  CROSS JOIN LATERAL jsonb_array_elements(s.value->'items') WITH ORDINALITY AS e(item, ord)
  LEFT JOIN m ON m.title = e.item->>'title'
  WHERE s.key = 'portfolio'
)
UPDATE site_content
SET value = jsonb_set(value, '{items}', (
      SELECT jsonb_agg(
               item
               || CASE WHEN COALESCE(yr, '') <> '' THEN jsonb_build_object('year', yr) ELSE '{}'::jsonb END
               || CASE WHEN COALESCE(item->>'linkUrl', '') <> '' AND item->>'linkUrl' !~ '^https?://'
                       THEN jsonb_build_object('linkUrl', '') ELSE '{}'::jsonb END
               ORDER BY rk)
      FROM items)),
    updated_at = now()
WHERE key = 'portfolio';

-- Check: titles in their new order with year (only Fairytales should be blank).
SELECT e.ord AS position, e.item->>'title' AS title, e.item->>'year' AS year
FROM site_content s
CROSS JOIN LATERAL jsonb_array_elements(s.value->'items') WITH ORDINALITY AS e(item, ord)
WHERE s.key = 'portfolio'
ORDER BY e.ord;
