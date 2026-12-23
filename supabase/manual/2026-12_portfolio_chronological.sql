-- Portfolio: publication year from oakbridge.in (Specifications → Publication Year)
-- and saved newest first. Same-year titles are ordered by launch date / ISBN
-- sequence (later ISBN = published later). Also clears a broken "link" that
-- held keywords instead of a URL, and adds a "Buy on OakBridge" link for every
-- title sold on oakbridge.in (all 16 checked: listed and in stock). Safe to re-run. (Supabase → SQL Editor → Run)

WITH m(title, yr, rk, buy) AS (VALUES
  ('Nadumuttam - The Courtyard of Stories and Memories', '2026', 1, 'https://www.oakbridge.in/books/9d5ad235-6f9c-46f9-92cd-46abec34255b'),  -- launched 10 Nov 2026
  ('Who Controls Your Mind? Algorithms, Artificial Intelligence and the New Battle for Autonomy', '2026', 2, 'https://www.oakbridge.in/books/07ba90c2-953a-45e4-aa31-674e7a65986e'),  -- launched 26 Oct 2026
  ('A Reasonable Man – A Story of Choices, Courage and the Cost of Playing It Safe', '2026', 3, 'https://www.oakbridge.in/books/cad840f3-13c6-4395-bd5a-0087b0491a17'),  -- launched 15 Oct 2026
  ('Tales of Wagging Tails', '2025', 4, 'https://www.oakbridge.in/books/dcf86542f46e42aaaae095ecdb53283c'),  -- ISBN 9788199305267
  ('Pet Care Made Easy', '2025', 5, 'https://www.oakbridge.in/books/27e501ed804c492788853e92246cb6e3'),  -- ISBN 9788199305236
  ('Guardians of the Boardroom: A Strategic Guide To Boardroom Excellence, Ethical Leadership, And Risk Oversight', '2025', 6, 'https://www.oakbridge.in/books/d55337e2ae6f4ee494cc59b3a2f13bef'),  -- ISBN 9788199305205
  ('Balance Sheet of the Soul (2/e)', '2025', 7, 'https://www.oakbridge.in/books/f03261878bfd41f6a74a3ba720aa897a'),  -- ISBN 9788198874085, 2nd edition
  ('Unfiltered and Unapologetic', '2025', 8, 'https://www.oakbridge.in/books/afabe5544901463f83fbec0273e4fb04'),  -- ISBN 9788198661135
  ('Yogi @ Corporate Street', '2025', 9, 'https://www.oakbridge.in/books/35b3eac0d91b48509bdeda58682811b8'),  -- ISBN 9788198348869
  ('Sheroes Amongst Us', '2025', 10, 'https://www.oakbridge.in/books/5cca031a8dfd4a318c030d6ed6fe4917'),  -- ISBN 9788198348821
  ('The Journey To The Earth of A Star', '2024', 11, 'https://www.oakbridge.in/books/0ac754871cc14482a235e7abbee61000'),  -- ISBN 9788198751249
  ('Balance Sheet of the Soul', '2024', 12, 'https://www.oakbridge.in/books/d82a58a8b5904cc488f8735462e462aa'),  -- ISBN 9789391032951, 1st edition
  ('The Good Divorce', '2023', 13, 'https://www.oakbridge.in/books/e8c7eb556c8447b298a549bbb0b14b24'),  -- oakbridge.in: 2023
  ('Nautanki Saala and Other Stories', '2022', 14, 'https://www.oakbridge.in/books/c196a421018d48409016bd8aac29cbc9'),  -- oakbridge.in: 2022
  ('Miracles do Happen', '2021', 15, 'https://www.oakbridge.in/books/7e0b2a8a37c64c44b10b886b7f7e780c'),  -- oakbridge.in: 2021
  ('Heroes Amongst Us', '2019', 16, 'https://www.oakbridge.in/books/53563683b67e42f7849ca6987bcb6bea'),  -- oakbridge.in: 2019
  ('Fairytales – A Poetry Anthology', '', 17, '')  -- not on oakbridge.in — add the year in Admin
),
items AS (
  SELECT e.item, e.ord, m.yr, m.buy, COALESCE(m.rk, 100 + e.ord) AS rk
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
               -- buy link on oakbridge.in where the title is sold there; otherwise
               -- keep a real URL already set, and clear anything that isn't a URL
               || CASE WHEN COALESCE(buy, '') <> '' THEN jsonb_build_object('linkUrl', buy)
                       WHEN COALESCE(item->>'linkUrl', '') <> '' AND item->>'linkUrl' !~ '^https?://'
                       THEN jsonb_build_object('linkUrl', '') ELSE '{}'::jsonb END
               ORDER BY rk)
      FROM items)),
    updated_at = now()
WHERE key = 'portfolio';

-- Check: titles in their new order with year (only Fairytales should be blank).
SELECT e.ord AS position, e.item->>'title' AS title, e.item->>'year' AS year, e.item->>'linkUrl' AS buy_link
FROM site_content s
CROSS JOIN LATERAL jsonb_array_elements(s.value->'items') WITH ORDINALITY AS e(item, ord)
WHERE s.key = 'portfolio'
ORDER BY e.ord;
