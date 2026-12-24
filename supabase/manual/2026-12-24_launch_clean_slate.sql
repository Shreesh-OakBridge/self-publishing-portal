/*
  LAUNCH CLEAN SLATE — removes ALL test data from the admin panel's data tabs.
  ⚠ PERMANENT. Cannot be undone. Run STEP 1, check it, then STEP 2.

  Admin tab                 → what is deleted
  ───────────────────────────────────────────────────────────────────────────
  Workspace                 → project_messages, project_proofs, project_notes, project_reads
  Orders                    → orders (invoice numbers restart at C/…/0001)
  Manuscripts               → manuscripts
  Leads                     → publishing_leads (incl. free-assessment requests)
  Requests                  → support_requests
  Notifications             → notifications
  Book Preferences          → book_customizations
  Quotes (archive)          → quotes
  Authors                   → every NON-admin login (email + Google) — see keep list
  Books                     → author_books
  Promotions                → coupons
  Activity                  → activity_log
  (also)                    → royalty_calculations, referrals, newsletter_subscribers, email_otps

  NOT touched (site content & setup): admin_users (Admins tab), site_content
  (Site Content, Layout, Navigation, Milestones, Quick Estimate, Add-ons),
  blog_posts (Blog), Media library files.

  Uploaded files (manuscripts, sample chapters, proofs, workspace attachments)
  can't be deleted by SQL any more — clear them in Storage (see the guide).
*/

-- ─────────────────────────────────────────────────────────────────────────────
-- KEEP LIST (optional): emails of REAL people whose login and lead must stay.
-- Admin emails are always kept automatically. Example:
--   ARRAY['realauthor@gmail.com', 'another@domain.com']
-- Edit it in BOTH step 1 and step 2 if you use it.
-- ─────────────────────────────────────────────────────────────────────────────


-- ═════════════════════════════════════════════════════════════════════════════
-- STEP 1 — PREVIEW (read-only). Run this block alone and check every row.
-- ═════════════════════════════════════════════════════════════════════════════
WITH keep(email) AS (SELECT lower(unnest(ARRAY[]::text[])))
SELECT 'Author accounts to delete' AS what, u.email AS detail, u.created_at::date AS since
FROM auth.users u
WHERE lower(coalesce(u.email, u.raw_user_meta_data->>'email', '')) NOT IN (SELECT lower(email) FROM admin_users)
  AND lower(coalesce(u.email, u.raw_user_meta_data->>'email', '')) NOT IN (SELECT email FROM keep)
UNION ALL
SELECT 'Lead to delete', l.email || ' — ' || coalesce(l.full_name, ''), l.created_at::date
FROM publishing_leads l
WHERE lower(l.email) NOT IN (SELECT email FROM keep)
UNION ALL
SELECT 'Order to delete', coalesce(o.invoice_number, '(no invoice)') || ' — ' || coalesce(o.email, '') || ' — ₹' || coalesce(o.amount::text, '0') || ' — ' || coalesce(o.payment_status, ''), o.created_at::date
FROM orders o
UNION ALL
SELECT 'Newsletter subscriber to delete', n.email, n.created_at::date
FROM newsletter_subscribers n
ORDER BY 1, 3 DESC;

-- Row counts per table (what STEP 2 will empty)
SELECT t AS "table",
       (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from public.%I', t), false, true, '')))[1]::text::int AS rows_now
FROM unnest(ARRAY[
  'project_messages','project_proofs','project_notes','project_reads','orders','manuscripts',
  'publishing_leads','support_requests','notifications','book_customizations','quotes',
  'author_books','coupons','activity_log','royalty_calculations','referrals',
  'newsletter_subscribers','email_otps'
]) AS t
WHERE to_regclass('public.' || t) IS NOT NULL
ORDER BY 1;


-- ═════════════════════════════════════════════════════════════════════════════
-- STEP 2 — DELETE (all-or-nothing). Select from BEGIN; to COMMIT; and run.
-- ═════════════════════════════════════════════════════════════════════════════
BEGIN;

DO $$
DECLARE
  keep_emails text[] := ARRAY[]::text[];   -- ← same keep list as step 1
  t text;
  n bigint;
BEGIN
  -- 1) Activity data, children first.
  FOREACH t IN ARRAY ARRAY[
    'notifications', 'project_messages', 'project_proofs', 'project_notes', 'project_reads',
    'support_requests', 'referrals', 'orders', 'book_customizations', 'manuscripts', 'quotes',
    'royalty_calculations', 'author_books', 'coupons', 'email_otps', 'newsletter_subscribers'
  ] LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('DELETE FROM public.%I', t);
      GET DIAGNOSTICS n = ROW_COUNT;
      RAISE NOTICE 'deleted % rows from %', n, t;
    END IF;
  END LOOP;

  -- 2) Leads (except the keep list).
  DELETE FROM public.publishing_leads
  WHERE lower(email) <> ALL (SELECT lower(x) FROM unnest(keep_emails) x);
  GET DIAGNOSTICS n = ROW_COUNT;
  RAISE NOTICE 'deleted % leads', n;

  -- 3) Author logins — never admins, never the keep list.
  DELETE FROM auth.users u
  WHERE lower(coalesce(u.email, u.raw_user_meta_data->>'email', '')) NOT IN (SELECT lower(email) FROM public.admin_users)
    AND lower(coalesce(u.email, u.raw_user_meta_data->>'email', '')) <> ALL (SELECT lower(x) FROM unnest(keep_emails) x);
  GET DIAGNOSTICS n = ROW_COUNT;
  RAISE NOTICE 'deleted % author accounts', n;

  -- 4) Activity log last (account deletions above may have logged rows).
  DELETE FROM public.activity_log;

  -- 5) First real paid order gets invoice number …/0001.
  IF to_regclass('public.invoice_seq') IS NOT NULL THEN
    ALTER SEQUENCE public.invoice_seq RESTART WITH 1;
  END IF;
END $$;

COMMIT;


-- ═════════════════════════════════════════════════════════════════════════════
-- STEP 3 — VERIFY: every count 0 (leads/authors = only your keep list),
-- and admins still there.
-- ═════════════════════════════════════════════════════════════════════════════
SELECT 'author accounts left' AS what, count(*) AS n FROM auth.users u
WHERE lower(coalesce(u.email, '')) NOT IN (SELECT lower(email) FROM admin_users)
UNION ALL SELECT 'admin logins kept', count(*) FROM auth.users u
WHERE lower(coalesce(u.email, '')) IN (SELECT lower(email) FROM admin_users)
UNION ALL SELECT 'leads', count(*) FROM publishing_leads
UNION ALL SELECT 'orders', count(*) FROM orders
UNION ALL SELECT 'manuscripts', count(*) FROM manuscripts
UNION ALL SELECT 'requests', count(*) FROM support_requests
UNION ALL SELECT 'notifications', count(*) FROM notifications
UNION ALL SELECT 'book preferences', count(*) FROM book_customizations
UNION ALL SELECT 'quotes', count(*) FROM quotes
UNION ALL SELECT 'books', count(*) FROM author_books
UNION ALL SELECT 'coupons', count(*) FROM coupons
UNION ALL SELECT 'workspace messages', count(*) FROM project_messages
UNION ALL SELECT 'activity', count(*) FROM activity_log
UNION ALL SELECT 'newsletter', count(*) FROM newsletter_subscribers;
