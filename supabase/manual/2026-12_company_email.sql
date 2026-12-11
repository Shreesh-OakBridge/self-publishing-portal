/*
  Company email is now info@cursivepublishing.com.
  Updates the saved footer contact (shown in the footer, Talk to us pop-up,
  schema/SEO data and llms.txt). Safe to run more than once.
*/
UPDATE site_content
SET value = value || '{"email": "info@cursivepublishing.com"}'::jsonb,
    updated_at = now()
WHERE key = 'footer';
