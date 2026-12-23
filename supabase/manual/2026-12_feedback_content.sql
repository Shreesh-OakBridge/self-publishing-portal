-- Client feedback round (Bhupendra, Dec 2026) — GO-LIVE text changes.
-- Run ONLY after the client approves the preview. (Supabase → SQL Editor → Run)
-- Safe to re-run. Code-side changes (hide imprints / royalty calculator, FAQs,
-- portfolio rules, hero button → enquiry form) go live with the main deploy.

-- 1) Introduction text  +  2) hero button  +  3) "30+ Years Experience" card
UPDATE site_content
SET value = jsonb_set(
      jsonb_set(
        jsonb_set(value, '{subheading}',
          to_jsonb('At Cursive Publishing, we help authors turn their ideas and manuscripts into professionally published books. Backed by OakBridge Publishing''s years of industry experience, we provide end-to-end self-publishing solutions, guiding you through every step of the journey—from manuscript to finished book.'::text)),
        '{primaryCta}', to_jsonb('Start Your Publishing Journey Today'::text)),
      '{cards}',
      (SELECT jsonb_agg(
                CASE WHEN card->>'title' ~* '30\+?\s*years'
                     THEN jsonb_set(card, '{description}', to_jsonb('With decades of collective experience, our founders bring deep industry knowledge and publishing expertise to every project, ensuring your book receives the professional attention it deserves.'::text))
                     ELSE card END
                ORDER BY ord)
         FROM jsonb_array_elements(value->'cards') WITH ORDINALITY AS c(card, ord))),
    updated_at = now()
WHERE key = 'hero';

-- 4) How It Works: "60,000-word book" → "150-page book"; "typesetting" → "designing"
UPDATE site_content
SET value = replace(replace(replace(value::text,
              '60,000-word book', '150-page book'),
              '60000-word book', '150-page book'),
              'typesetting', 'designing')::jsonb,
    updated_at = now()
WHERE key = 'milestones';

-- 8c) Portfolio: one spelling for the category ("Non Fiction" → "Non-Fiction")
UPDATE site_content
SET value = replace(value::text, '"category": "Non Fiction"', '"category": "Non-Fiction"')::jsonb,
    updated_at = now()
WHERE key = 'portfolio';

-- Check (expect: new intro, new button text, new card text, 150-page, designing, 0 "Non Fiction")
SELECT
  (SELECT value->>'subheading' FROM site_content WHERE key = 'hero')                         AS intro,
  (SELECT value->>'primaryCta' FROM site_content WHERE key = 'hero')                         AS hero_button,
  (SELECT value->'cards'->0->>'description' FROM site_content WHERE key = 'hero')            AS experience_card,
  (SELECT value->>'subheading' FROM site_content WHERE key = 'milestones')                   AS how_it_works,
  (SELECT value->'steps'->2->>'desc' FROM site_content WHERE key = 'milestones')             AS step_3,
  (SELECT count(*) FROM site_content WHERE key = 'portfolio' AND value::text LIKE '%Non Fiction%') AS non_fiction_dupes;
