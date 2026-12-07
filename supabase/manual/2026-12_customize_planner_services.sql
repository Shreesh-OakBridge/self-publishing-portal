/*
  One-off: make the LIVE site pick up this release's content changes.
  Run in Supabase → SQL Editor (after 2026-11_new_plans_content_reset.sql).

  - Intro animation removed → drop its saved `welcome` content.
  - Design Your Book: new questions (no "Rush" timeline) and new subheading.
    Only those two fields are removed from the saved override, so your other
    customizer edits (paper, sizes, explainers…) stay.
  - Services: copyright registration removed; Distribution and Marketing
    Support hidden. The saved services override is dropped so the new code
    defaults apply (re-hide/re-show any service later in Site Content →
    Services with the "Enabled" tick).
  - Add-ons hidden by default (Admin → Add-ons to show them again).

  Everything is backed up first. To restore one key:
    UPDATE site_content s SET value = b.value FROM site_content_backup_20261207 b
    WHERE s.key = b.key AND s.key = 'services';
  (or INSERT … SELECT from the backup if the row was deleted).
*/

-- 1) Backup (idempotent) — private: RLS on, no policies = no API access.
CREATE TABLE IF NOT EXISTS site_content_backup_20261207 AS
  SELECT * FROM site_content;
ALTER TABLE site_content_backup_20261207 ENABLE ROW LEVEL SECURITY;

-- 2) Intro screen content (feature removed).
DELETE FROM site_content WHERE key = 'welcome';

-- 3) Design Your Book: use the new questions + subheading from code.
UPDATE site_content
SET value = value - 'questions' - 'subheading',
    updated_at = now()
WHERE key = 'customizer';

-- 4) Services: back to code defaults (no copyright registration;
--    Distribution + Marketing Support hidden).
DELETE FROM site_content WHERE key = 'services';

-- 5) Add-ons hidden on the public site.
UPDATE site_content
SET value = value || '{"showAddOns": false}'::jsonb,
    updated_at = now()
WHERE key = 'pricing';
