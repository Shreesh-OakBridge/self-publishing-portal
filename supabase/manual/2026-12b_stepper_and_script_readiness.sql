/*
  One-off for this release. Run in Supabase → SQL Editor.

  - Homepage "How it works": new 21-day heading with info tooltip, numbered
    stepper (no week timeline). Any saved milestones content is reset so the
    new layout and copy show (edit again in Admin → Homepage Milestones).
  - Script readiness: only two options ("My manuscript is complete" /
    "Fresh start — idea or still writing") on Get Started and the contact form.

  Backed up first. Restore one key:
    UPDATE site_content s SET value = b.value FROM site_content_backup_20261208 b
    WHERE s.key = b.key AND s.key = 'milestones';
*/

CREATE TABLE IF NOT EXISTS site_content_backup_20261208 AS
  SELECT * FROM site_content;
ALTER TABLE site_content_backup_20261208 ENABLE ROW LEVEL SECURITY;

DELETE FROM site_content WHERE key = 'milestones';

UPDATE site_content
SET value = value - 'statuses' - 'statusHeading',
    updated_at = now()
WHERE key = 'getStarted';
