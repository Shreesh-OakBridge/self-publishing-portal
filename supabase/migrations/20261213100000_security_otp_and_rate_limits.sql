/*
  # Security: email-verified sample uploads + anti-bot rate limits

  1. email_otps — one-time codes emailed to visitors before they can send a
     sample chapter (free manuscript assessment). Only the `assessment` edge
     function (service role) reads/writes it: RLS on, no policies.
  2. Sample-chapter uploads now go through a signed upload URL issued by that
     function after the email is verified — the anonymous upload policy is
     removed, so nobody can drop files into the bucket directly.
  3. publishing_leads (contact / talk-to-us / preferences / assessments):
     a database-level brake on floods — max 5 submissions per email per hour
     and 60 site-wide per minute. Real visitors never hit these.
*/

-- 1. One-time codes
CREATE TABLE IF NOT EXISTS email_otps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  purpose text NOT NULL DEFAULT 'assessment',
  code_hash text NOT NULL,
  ip text,
  attempts integer NOT NULL DEFAULT 0,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS email_otps_email_idx ON email_otps (lower(email), created_at DESC);
CREATE INDEX IF NOT EXISTS email_otps_ip_idx ON email_otps (ip, created_at DESC);
ALTER TABLE email_otps ENABLE ROW LEVEL SECURITY;
-- (no policies: only the service role used by the edge function can touch it)

-- 2. No more anonymous uploads straight into the sample-chapters bucket.
DROP POLICY IF EXISTS "Anyone uploads sample chapters" ON storage.objects;

-- 3. Flood brake on lead submissions.
CREATE OR REPLACE FUNCTION publishing_leads_rate_limit()
  RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  per_email int;
  per_minute int;
BEGIN
  SELECT count(*) INTO per_email FROM publishing_leads
   WHERE lower(email) = lower(NEW.email) AND created_at > now() - interval '1 hour';
  IF per_email >= 5 THEN
    RAISE EXCEPTION 'Too many submissions from this email. Please try again later.' USING ERRCODE = 'P0001';
  END IF;
  SELECT count(*) INTO per_minute FROM publishing_leads WHERE created_at > now() - interval '1 minute';
  IF per_minute >= 60 THEN
    RAISE EXCEPTION 'We are receiving too many requests. Please try again in a minute.' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_publishing_leads_rate_limit ON publishing_leads;
CREATE TRIGGER trg_publishing_leads_rate_limit BEFORE INSERT ON publishing_leads
  FOR EACH ROW EXECUTE FUNCTION publishing_leads_rate_limit();
