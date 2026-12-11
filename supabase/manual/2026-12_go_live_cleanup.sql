/*
  GO-LIVE CLEANUP — run in Supabase → SQL Editor, ONE STEP AT A TIME.
  Removes test data created during QA/UAT so live reports, emails and the
  GST invoice series start clean. Deletions are permanent: review the
  SELECT results in each step before running its DELETE.
*/

-- ── STEP 1: review what will be removed ────────────────────────────────
-- Orders placed during testing (Razorpay test mode / team test accounts).
SELECT id, invoice_number, email, plan, amount, payment_status, status, created_at
FROM orders ORDER BY created_at;

SELECT id, full_name, email, manuscript_status, created_at FROM publishing_leads ORDER BY created_at;
SELECT id, subject, status, created_at FROM support_requests ORDER BY created_at;
SELECT id, contact_name, contact_email, created_at FROM book_customizations ORDER BY created_at;

-- ── STEP 2: delete test rows ───────────────────────────────────────────
-- Edit the conditions to match ONLY your test data (e.g. team emails or the
-- word TEST). If everything so far was testing, you can drop the WHERE.
-- DELETE FROM orders              WHERE email ILIKE '%test%' OR ship_name ILIKE '%test%';
-- DELETE FROM publishing_leads    WHERE full_name ILIKE '%test%' OR email ILIKE '%test%';
-- DELETE FROM support_requests    WHERE subject ILIKE '%test%';
-- DELETE FROM book_customizations WHERE contact_name ILIKE '%test%';

-- ── STEP 3: restart the GST invoice series (ONLY if no real invoice exists) ─
-- Check first: this must return 0 rows of real customers.
SELECT invoice_number, email, payment_status FROM orders WHERE invoice_number IS NOT NULL;
-- Then the first live invoice becomes C/2026-27/0001:
-- ALTER SEQUENCE invoice_seq RESTART WITH 1;

-- ── STEP 4: drop the temporary content backups (once you're happy) ──────
-- DROP TABLE IF EXISTS site_content_backup_20261112;
-- DROP TABLE IF EXISTS site_content_backup_20261207;
-- DROP TABLE IF EXISTS site_content_backup_20261208;
