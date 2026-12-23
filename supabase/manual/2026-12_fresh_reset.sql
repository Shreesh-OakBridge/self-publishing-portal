/*
  FRESH START — permanently deletes all test CUSTOMER ACTIVITY + COUPONS.
  ⚠ Cannot be undone. Run STEP 1 first, check the numbers, then run STEP 2.

  DELETES (every row):
    orders (+ invoice numbers restart at 1), project_messages, project_proofs,
    project_notes, project_reads, support_requests, notifications, manuscripts,
    quotes, book_customizations, royalty_calculations, author_books, referrals,
    activity_log, email_otps, coupons

  KEEPS:
    author & admin logins, admin_users, publishing_leads, newsletter_subscribers,
    site_content (all CMS / plans / navigation), blog_posts, media, and all
    files in Storage (uploaded files are not removed).
*/

-- ─────────────────────────────────────────────────────────────
-- STEP 1 — PREVIEW (read-only). Run this alone and check the counts.
-- ─────────────────────────────────────────────────────────────
SELECT t AS "table", (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from public.%I', t), false, true, '')))[1]::text::int AS rows_to_delete
FROM unnest(ARRAY[
  'orders','project_messages','project_proofs','project_notes','project_reads',
  'support_requests','notifications','manuscripts','quotes','book_customizations',
  'royalty_calculations','author_books','referrals','activity_log','email_otps','coupons'
]) AS t
WHERE to_regclass('public.' || t) IS NOT NULL
ORDER BY 1;


-- ─────────────────────────────────────────────────────────────
-- STEP 2 — DELETE (all-or-nothing). Select from BEGIN to COMMIT and run.
-- ─────────────────────────────────────────────────────────────
BEGIN;

DO $$
DECLARE
  t text;
  n bigint;
BEGIN
  -- Children first, then parents.
  FOREACH t IN ARRAY ARRAY[
    'notifications', 'project_messages', 'project_proofs', 'project_notes', 'project_reads',
    'support_requests', 'referrals', 'orders', 'book_customizations', 'manuscripts',
    'quotes', 'royalty_calculations', 'author_books', 'email_otps', 'coupons', 'activity_log'
  ] LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('DELETE FROM public.%I', t);
      GET DIAGNOSTICS n = ROW_COUNT;
      RAISE NOTICE 'deleted % rows from %', n, t;
    END IF;
  END LOOP;

  -- Next paid order gets invoice number 1.
  IF to_regclass('public.invoice_seq') IS NOT NULL THEN
    ALTER SEQUENCE public.invoice_seq RESTART WITH 1;
  END IF;
END $$;

COMMIT;


-- ─────────────────────────────────────────────────────────────
-- STEP 3 — VERIFY: every count should now be 0.
-- ─────────────────────────────────────────────────────────────
SELECT t AS "table", (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from public.%I', t), false, true, '')))[1]::text::int AS rows_left
FROM unnest(ARRAY[
  'orders','project_messages','project_proofs','project_notes','project_reads',
  'support_requests','notifications','manuscripts','quotes','book_customizations',
  'royalty_calculations','author_books','referrals','activity_log','email_otps','coupons'
]) AS t
WHERE to_regclass('public.' || t) IS NOT NULL
ORDER BY 1;
