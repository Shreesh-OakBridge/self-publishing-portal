/*
  # Book preferences (Design Your Book → "Submit my preferences") for the admin

  Each submission is a row in book_customizations. These columns keep the
  contact details and the team's follow-up on the same row, so Admin → Book
  Preferences can list, filter and work them without joining to leads.

  - contact_name / contact_email / contact_phone : who to call back
  - preferred_plan / recommended_plan             : plan picked vs suggested
  - timeline_estimate                              : timeline shown to them
  - status        : new → contacted → converted / closed (team workflow)
  - admin_notes   : internal notes
  - Admins may update (status / notes) and delete rows.
*/

ALTER TABLE book_customizations ADD COLUMN IF NOT EXISTS contact_name text;
ALTER TABLE book_customizations ADD COLUMN IF NOT EXISTS contact_email text;
ALTER TABLE book_customizations ADD COLUMN IF NOT EXISTS contact_phone text;
ALTER TABLE book_customizations ADD COLUMN IF NOT EXISTS preferred_plan text;
ALTER TABLE book_customizations ADD COLUMN IF NOT EXISTS recommended_plan text;
ALTER TABLE book_customizations ADD COLUMN IF NOT EXISTS timeline_estimate text;
ALTER TABLE book_customizations ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'new';
ALTER TABLE book_customizations ADD COLUMN IF NOT EXISTS admin_notes text;

DROP POLICY IF EXISTS "Admins update customizations" ON book_customizations;
CREATE POLICY "Admins update customizations" ON book_customizations FOR UPDATE TO authenticated
  USING (is_admin()) WITH CHECK (is_admin());

DROP POLICY IF EXISTS "Admins delete customizations" ON book_customizations;
CREATE POLICY "Admins delete customizations" ON book_customizations FOR DELETE TO authenticated
  USING (is_admin());
