-- ============================================================================
-- OakBridge Publishing — COMPLETE database setup (single source of truth)
-- ----------------------------------------------------------------------------
-- Paste this whole file into Supabase: SQL Editor -> New query -> Run.
-- Safe to re-run: uses IF NOT EXISTS / ADD COLUMN IF NOT EXISTS / DROP POLICY
-- IF EXISTS throughout. This supersedes the individual snippets.
--
-- After running:
--   1) Authentication -> Users -> Add user  (your admin login)
--   2) Make sure that email is in admin_users (the seed at the bottom adds
--      info@oakbridge.in — edit it if your admin email differs).
-- ============================================================================

-- ============================================================
-- 0. Admins + is_admin() helper (used by policies below)
-- ============================================================
CREATE TABLE IF NOT EXISTS admin_users (
  email text PRIMARY KEY,
  created_at timestamptz DEFAULT now()
);
ALTER TABLE admin_users ADD COLUMN IF NOT EXISTS full_name text;
ALTER TABLE admin_users ADD COLUMN IF NOT EXISTS role text NOT NULL DEFAULT 'admin';
ALTER TABLE admin_users ADD COLUMN IF NOT EXISTS last_login_at timestamptz;
DO $$ BEGIN
  ALTER TABLE admin_users ADD CONSTRAINT admin_users_role_chk CHECK (role IN ('owner', 'admin', 'editor'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE admin_users ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION is_admin()
  RETURNS boolean LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM admin_users WHERE lower(email) = lower(auth.jwt() ->> 'email'));
$$;
GRANT EXECUTE ON FUNCTION is_admin() TO authenticated, anon;

CREATE OR REPLACE FUNCTION admin_role()
  RETURNS text LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public
AS $$
  SELECT role FROM admin_users WHERE lower(email) = lower(auth.jwt() ->> 'email') LIMIT 1;
$$;
GRANT EXECUTE ON FUNCTION admin_role() TO authenticated;

CREATE OR REPLACE FUNCTION is_owner()
  RETURNS boolean LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM admin_users WHERE lower(email) = lower(auth.jwt() ->> 'email') AND role = 'owner');
$$;
GRANT EXECUTE ON FUNCTION is_owner() TO authenticated;

CREATE OR REPLACE FUNCTION touch_admin_login()
  RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public
AS $$
  UPDATE admin_users SET last_login_at = now() WHERE lower(email) = lower(auth.jwt() ->> 'email');
$$;
GRANT EXECUTE ON FUNCTION touch_admin_login() TO authenticated;

-- Admins read the list; only owners manage it.
DROP POLICY IF EXISTS "Admins read admin_users" ON admin_users;
CREATE POLICY "Admins read admin_users" ON admin_users FOR SELECT TO authenticated USING (is_admin());
DROP POLICY IF EXISTS "Owners insert admin_users" ON admin_users;
CREATE POLICY "Owners insert admin_users" ON admin_users FOR INSERT TO authenticated WITH CHECK (is_owner());
DROP POLICY IF EXISTS "Owners update admin_users" ON admin_users;
CREATE POLICY "Owners update admin_users" ON admin_users FOR UPDATE TO authenticated USING (is_owner()) WITH CHECK (is_owner());
DROP POLICY IF EXISTS "Owners delete admin_users" ON admin_users;
CREATE POLICY "Owners delete admin_users" ON admin_users FOR DELETE TO authenticated USING (is_owner());

-- ============================================================
-- 1. publishing_leads (contact form submissions)
-- ============================================================
CREATE TABLE IF NOT EXISTS publishing_leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name text NOT NULL,
  email text NOT NULL,
  phone text,
  manuscript_title text,
  genre text,
  manuscript_status text NOT NULL,
  preferred_plan text,
  message text,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE publishing_leads ENABLE ROW LEVEL SECURITY;

-- Anyone (anon or logged-in) may submit a lead.
DROP POLICY IF EXISTS "Anyone can submit a publishing lead" ON publishing_leads;
CREATE POLICY "Anyone can submit a publishing lead"
  ON publishing_leads FOR INSERT TO public WITH CHECK (true);

-- Only admins may read leads.
DROP POLICY IF EXISTS "Authenticated users can view all leads" ON publishing_leads;
DROP POLICY IF EXISTS "Admins can view all leads" ON publishing_leads;
CREATE POLICY "Admins can view all leads"
  ON publishing_leads FOR SELECT TO authenticated USING (is_admin());

-- ============================================================
-- 2. book_customizations & royalty_calculations (author-owned saves)
-- ============================================================
CREATE TABLE IF NOT EXISTS book_customizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id text NOT NULL,
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  paper_type text,
  interior_color text,
  binding text,
  cover_design text,
  layout_option text,
  book_size text,
  estimated_price numeric DEFAULT 0,
  questionnaire_answers jsonb DEFAULT '{}'::jsonb,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS royalty_calculations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  book_price numeric NOT NULL,
  expected_sales integer DEFAULT 0,
  plan_type text,
  estimated_royalty numeric DEFAULT 0,
  monthly_earnings numeric DEFAULT 0,
  created_at timestamptz DEFAULT now()
);

-- Ensure newer columns exist on already-created tables (safe to re-run).
ALTER TABLE book_customizations ADD COLUMN IF NOT EXISTS user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE book_customizations ADD COLUMN IF NOT EXISTS interior_color text;
ALTER TABLE book_customizations ADD COLUMN IF NOT EXISTS binding text;
ALTER TABLE royalty_calculations ADD COLUMN IF NOT EXISTS user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE book_customizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE royalty_calculations ENABLE ROW LEVEL SECURITY;

-- Insert allowed for everyone, but a user may only attach their own id (or NULL).
DROP POLICY IF EXISTS "Anyone can insert book customizations" ON book_customizations;
CREATE POLICY "Anyone can insert book customizations"
  ON book_customizations FOR INSERT TO public
  WITH CHECK (user_id IS NULL OR auth.uid() = user_id);

DROP POLICY IF EXISTS "Anyone can insert royalty calculations" ON royalty_calculations;
CREATE POLICY "Anyone can insert royalty calculations"
  ON royalty_calculations FOR INSERT TO public
  WITH CHECK (user_id IS NULL OR auth.uid() = user_id);

-- Authors can read their own saved rows.
DROP POLICY IF EXISTS "Users can view their own customizations" ON book_customizations;
CREATE POLICY "Users can view their own customizations"
  ON book_customizations FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can view their own calculations" ON royalty_calculations;
CREATE POLICY "Users can view their own calculations"
  ON royalty_calculations FOR SELECT TO authenticated USING (auth.uid() = user_id);

-- ============================================================
-- 3. site_content (CMS) — public read, admin-only writes
-- ============================================================
CREATE TABLE IF NOT EXISTS site_content (
  key text PRIMARY KEY,
  value jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz DEFAULT now()
);

ALTER TABLE site_content ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can read site content" ON site_content;
CREATE POLICY "Anyone can read site content"
  ON site_content FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Authenticated users can insert site content" ON site_content;
DROP POLICY IF EXISTS "Admins can insert site content" ON site_content;
CREATE POLICY "Admins can insert site content"
  ON site_content FOR INSERT TO authenticated WITH CHECK (is_admin());

DROP POLICY IF EXISTS "Authenticated users can update site content" ON site_content;
DROP POLICY IF EXISTS "Admins can update site content" ON site_content;
CREATE POLICY "Admins can update site content"
  ON site_content FOR UPDATE TO authenticated USING (is_admin()) WITH CHECK (is_admin());

DROP POLICY IF EXISTS "Authenticated users can delete site content" ON site_content;
DROP POLICY IF EXISTS "Admins can delete site content" ON site_content;
CREATE POLICY "Admins can delete site content"
  ON site_content FOR DELETE TO authenticated USING (is_admin());

-- ============================================================
-- 4. Storage bucket for admin media (video uploads)
-- ============================================================
INSERT INTO storage.buckets (id, name, public)
VALUES ('site-media', 'site-media', true)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Public read site-media" ON storage.objects;
CREATE POLICY "Public read site-media"
  ON storage.objects FOR SELECT USING (bucket_id = 'site-media');

DROP POLICY IF EXISTS "Admins upload site-media" ON storage.objects;
CREATE POLICY "Admins upload site-media"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'site-media' AND is_admin());

DROP POLICY IF EXISTS "Admins update site-media" ON storage.objects;
CREATE POLICY "Admins update site-media"
  ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'site-media' AND is_admin())
  WITH CHECK (bucket_id = 'site-media' AND is_admin());

DROP POLICY IF EXISTS "Admins delete site-media" ON storage.objects;
CREATE POLICY "Admins delete site-media"
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'site-media' AND is_admin());

-- ============================================================
-- 5. Admin author management (read all saved work + author profiles)
-- ============================================================
DROP POLICY IF EXISTS "Admins view all customizations" ON book_customizations;
CREATE POLICY "Admins view all customizations"
  ON book_customizations FOR SELECT TO authenticated USING (is_admin());

DROP POLICY IF EXISTS "Admins view all calculations" ON royalty_calculations;
CREATE POLICY "Admins view all calculations"
  ON royalty_calculations FOR SELECT TO authenticated USING (is_admin());

-- email/phone COALESCE with user_metadata: phone-first signups leave
-- auth.users.email null until the author confirms the best-effort "add
-- email" link, so admin views fall back to what was captured at signup.
CREATE OR REPLACE FUNCTION admin_authors()
  RETURNS TABLE (
    id uuid, email text, phone text, full_name text, first_name text, last_name text,
    bio text, book_scope text, created_at timestamptz
  )
  LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public
AS $$
  SELECT u.id,
    COALESCE(u.email, u.raw_user_meta_data ->> 'email')::text,
    COALESCE(u.phone, u.raw_user_meta_data ->> 'phone')::text,
    u.raw_user_meta_data ->> 'full_name',
    u.raw_user_meta_data ->> 'first_name',
    u.raw_user_meta_data ->> 'last_name',
    u.raw_user_meta_data ->> 'bio',
    u.raw_user_meta_data ->> 'book_scope',
    u.created_at
  FROM auth.users u
  WHERE is_admin()
    AND NOT EXISTS (
      SELECT 1 FROM admin_users a
      WHERE a.email = COALESCE(u.email, u.raw_user_meta_data ->> 'email')
    )
  ORDER BY u.created_at DESC;
$$;

GRANT EXECUTE ON FUNCTION admin_authors() TO authenticated;

-- ============================================================
-- 6. Activity log (audit trail) — admin read; triggers record events
-- ============================================================
CREATE TABLE IF NOT EXISTS activity_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz DEFAULT now(),
  actor_id uuid,
  actor_email text,
  action text NOT NULL,
  entity text,
  metadata jsonb DEFAULT '{}'::jsonb
);

ALTER TABLE activity_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins read activity log" ON activity_log;
CREATE POLICY "Admins read activity log"
  ON activity_log FOR SELECT TO authenticated USING (is_admin());

DROP POLICY IF EXISTS "Users log own activity" ON activity_log;
CREATE POLICY "Users log own activity"
  ON activity_log FOR INSERT TO authenticated WITH CHECK (actor_id = auth.uid());

CREATE OR REPLACE FUNCTION log_table_activity()
  RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_action text; v_entity text; v_meta jsonb := '{}'::jsonb;
BEGIN
  IF TG_TABLE_NAME = 'publishing_leads' THEN
    v_action := 'lead.created'; v_entity := NEW.full_name;
    v_meta := jsonb_build_object('email', NEW.email, 'plan', NEW.preferred_plan);
  ELSIF TG_TABLE_NAME = 'book_customizations' THEN
    v_action := 'customization.saved'; v_entity := NEW.book_size;
    v_meta := jsonb_build_object('price', NEW.estimated_price, 'binding', NEW.binding);
  ELSIF TG_TABLE_NAME = 'royalty_calculations' THEN
    v_action := 'calculation.saved'; v_entity := NEW.plan_type;
    v_meta := jsonb_build_object('book_price', NEW.book_price, 'monthly_earnings', NEW.monthly_earnings);
  ELSIF TG_TABLE_NAME = 'site_content' THEN
    v_action := 'content.' || lower(TG_OP); v_entity := NEW.key;
  END IF;
  INSERT INTO activity_log (actor_id, actor_email, action, entity, metadata)
  VALUES (auth.uid(), auth.jwt() ->> 'email', v_action, v_entity, v_meta);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_log_leads ON publishing_leads;
CREATE TRIGGER trg_log_leads AFTER INSERT ON publishing_leads
  FOR EACH ROW EXECUTE FUNCTION log_table_activity();
DROP TRIGGER IF EXISTS trg_log_customizations ON book_customizations;
CREATE TRIGGER trg_log_customizations AFTER INSERT ON book_customizations
  FOR EACH ROW EXECUTE FUNCTION log_table_activity();
DROP TRIGGER IF EXISTS trg_log_calculations ON royalty_calculations;
CREATE TRIGGER trg_log_calculations AFTER INSERT ON royalty_calculations
  FOR EACH ROW EXECUTE FUNCTION log_table_activity();
DROP TRIGGER IF EXISTS trg_log_content ON site_content;
CREATE TRIGGER trg_log_content AFTER INSERT OR UPDATE ON site_content
  FOR EACH ROW EXECUTE FUNCTION log_table_activity();

CREATE OR REPLACE FUNCTION log_auth_activity()
  RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO activity_log (actor_id, actor_email, action, entity)
    VALUES (NEW.id, NEW.email, 'user.signup', NEW.raw_user_meta_data ->> 'full_name');
  ELSIF TG_OP = 'UPDATE'
        AND NEW.raw_user_meta_data IS DISTINCT FROM OLD.raw_user_meta_data THEN
    INSERT INTO activity_log (actor_id, actor_email, action, entity)
    VALUES (NEW.id, NEW.email, 'profile.updated', NEW.raw_user_meta_data ->> 'full_name');
  END IF;
  RETURN NEW;
END;
$$;

-- Supabase may not let the SQL Editor change triggers on auth.users
-- ("must be owner of relation users"); skip quietly so the rest still runs.
DO $$
BEGIN
  DROP TRIGGER IF EXISTS trg_log_auth_insert ON auth.users;
  CREATE TRIGGER trg_log_auth_insert AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION log_auth_activity();
  DROP TRIGGER IF EXISTS trg_log_auth_update ON auth.users;
  CREATE TRIGGER trg_log_auth_update AFTER UPDATE ON auth.users
    FOR EACH ROW EXECUTE FUNCTION log_auth_activity();
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'Skipped auth.users activity triggers (not owner) — existing ones are kept.';
END $$;

-- ============================================================
-- 7. Seed your admin email  (EDIT THIS to your admin's email)
-- ============================================================
INSERT INTO admin_users (email, role)
VALUES ('info@oakbridge.in', 'owner')
ON CONFLICT (email) DO NOTHING;
UPDATE admin_users SET role = 'owner' WHERE lower(email) = 'info@oakbridge.in';

-- ============================================================
-- 8. Manuscripts (author submissions) — private bucket + table
-- ============================================================
CREATE TABLE IF NOT EXISTS manuscripts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL,
  genre text,
  file_path text,
  file_name text,
  file_size bigint,
  word_count integer,
  status text NOT NULL DEFAULT 'submitted',
  notes text,
  created_at timestamptz DEFAULT now()
);
ALTER TABLE manuscripts ADD COLUMN IF NOT EXISTS word_count integer;
ALTER TABLE manuscripts ADD COLUMN IF NOT EXISTS content text;
ALTER TABLE manuscripts ADD COLUMN IF NOT EXISTS expert_review_status text;
ALTER TABLE manuscripts ADD COLUMN IF NOT EXISTS expert_review_feedback text;
ALTER TABLE manuscripts ADD COLUMN IF NOT EXISTS expert_review_at timestamptz;
ALTER TABLE manuscripts ADD COLUMN IF NOT EXISTS expert_review_price numeric;
ALTER TABLE manuscripts ADD COLUMN IF NOT EXISTS external_url text;
ALTER TABLE manuscripts ALTER COLUMN file_path DROP NOT NULL;
ALTER TABLE book_customizations ADD COLUMN IF NOT EXISTS questionnaire_answers jsonb DEFAULT '{}'::jsonb;
ALTER TABLE manuscripts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authors insert own manuscripts" ON manuscripts;
CREATE POLICY "Authors insert own manuscripts"
  ON manuscripts FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "Authors read own manuscripts" ON manuscripts;
CREATE POLICY "Authors read own manuscripts"
  ON manuscripts FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "Authors delete own manuscripts" ON manuscripts;
CREATE POLICY "Authors delete own manuscripts"
  ON manuscripts FOR DELETE TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "Admins read all manuscripts" ON manuscripts;
CREATE POLICY "Admins read all manuscripts"
  ON manuscripts FOR SELECT TO authenticated USING (is_admin());
DROP POLICY IF EXISTS "Admins update manuscripts" ON manuscripts;
CREATE POLICY "Admins update manuscripts"
  ON manuscripts FOR UPDATE TO authenticated USING (is_admin()) WITH CHECK (is_admin());
DROP POLICY IF EXISTS "Authors update own manuscripts" ON manuscripts;
CREATE POLICY "Authors update own manuscripts"
  ON manuscripts FOR UPDATE TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

INSERT INTO storage.buckets (id, name, public)
VALUES ('manuscripts', 'manuscripts', false)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Authors upload own manuscripts" ON storage.objects;
CREATE POLICY "Authors upload own manuscripts"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'manuscripts' AND (storage.foldername(name))[1] = auth.uid()::text);
DROP POLICY IF EXISTS "Authors read own manuscript files" ON storage.objects;
CREATE POLICY "Authors read own manuscript files"
  ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'manuscripts' AND (storage.foldername(name))[1] = auth.uid()::text);
DROP POLICY IF EXISTS "Authors delete own manuscript files" ON storage.objects;
CREATE POLICY "Authors delete own manuscript files"
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'manuscripts' AND (storage.foldername(name))[1] = auth.uid()::text);
DROP POLICY IF EXISTS "Admins read all manuscript files" ON storage.objects;
CREATE POLICY "Admins read all manuscript files"
  ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'manuscripts' AND is_admin());

-- Activity logging for manuscript submissions (re-creates the generic logger
-- with a manuscripts branch + adds the trigger).
CREATE OR REPLACE FUNCTION log_table_activity()
  RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_action text; v_entity text; v_meta jsonb := '{}'::jsonb;
BEGIN
  IF TG_TABLE_NAME = 'publishing_leads' THEN
    v_action := 'lead.created'; v_entity := NEW.full_name;
    v_meta := jsonb_build_object('email', NEW.email, 'plan', NEW.preferred_plan);
  ELSIF TG_TABLE_NAME = 'book_customizations' THEN
    v_action := 'customization.saved'; v_entity := NEW.book_size;
    v_meta := jsonb_build_object('price', NEW.estimated_price, 'binding', NEW.binding);
  ELSIF TG_TABLE_NAME = 'royalty_calculations' THEN
    v_action := 'calculation.saved'; v_entity := NEW.plan_type;
    v_meta := jsonb_build_object('book_price', NEW.book_price, 'monthly_earnings', NEW.monthly_earnings);
  ELSIF TG_TABLE_NAME = 'site_content' THEN
    v_action := 'content.' || lower(TG_OP); v_entity := NEW.key;
  ELSIF TG_TABLE_NAME = 'manuscripts' THEN
    v_action := 'manuscript.submitted'; v_entity := NEW.title;
    v_meta := jsonb_build_object('genre', NEW.genre, 'file', NEW.file_name);
  END IF;
  INSERT INTO activity_log (actor_id, actor_email, action, entity, metadata)
  VALUES (auth.uid(), auth.jwt() ->> 'email', v_action, v_entity, v_meta);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_log_manuscripts ON manuscripts;
CREATE TRIGGER trg_log_manuscripts AFTER INSERT ON manuscripts
  FOR EACH ROW EXECUTE FUNCTION log_table_activity();

-- ============================================================
-- 9. Orders (checkout up to payment; gateway added later)
-- ============================================================
CREATE TABLE IF NOT EXISTS orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  plan text,
  customization_id uuid REFERENCES book_customizations(id) ON DELETE SET NULL,
  amount numeric,
  status text NOT NULL DEFAULT 'pending',
  ship_name text, ship_phone text, ship_address text, ship_city text,
  ship_state text, ship_pincode text, ship_country text DEFAULT 'India',
  bill_name text, bill_address text, bill_gst text,
  created_at timestamptz DEFAULT now()
);
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authors insert own orders" ON orders;
CREATE POLICY "Authors insert own orders"
  ON orders FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "Authors read own orders" ON orders;
CREATE POLICY "Authors read own orders"
  ON orders FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "Authors update own orders" ON orders;
CREATE POLICY "Authors update own orders"
  ON orders FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "Admins read all orders" ON orders;
CREATE POLICY "Admins read all orders"
  ON orders FOR SELECT TO authenticated USING (is_admin());
DROP POLICY IF EXISTS "Admins update orders" ON orders;
CREATE POLICY "Admins update orders"
  ON orders FOR UPDATE TO authenticated USING (is_admin()) WITH CHECK (is_admin());

-- order.placed activity logging (logger already includes the orders branch
-- when this file is run top-to-bottom; re-create to be safe + add trigger).
CREATE OR REPLACE FUNCTION log_table_activity()
  RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_action text; v_entity text; v_meta jsonb := '{}'::jsonb;
BEGIN
  IF TG_TABLE_NAME = 'publishing_leads' THEN
    v_action := 'lead.created'; v_entity := NEW.full_name;
    v_meta := jsonb_build_object('email', NEW.email, 'plan', NEW.preferred_plan);
  ELSIF TG_TABLE_NAME = 'book_customizations' THEN
    v_action := 'customization.saved'; v_entity := NEW.book_size;
    v_meta := jsonb_build_object('price', NEW.estimated_price, 'binding', NEW.binding);
  ELSIF TG_TABLE_NAME = 'royalty_calculations' THEN
    v_action := 'calculation.saved'; v_entity := NEW.plan_type;
    v_meta := jsonb_build_object('book_price', NEW.book_price, 'monthly_earnings', NEW.monthly_earnings);
  ELSIF TG_TABLE_NAME = 'site_content' THEN
    v_action := 'content.' || lower(TG_OP); v_entity := NEW.key;
  ELSIF TG_TABLE_NAME = 'manuscripts' THEN
    v_action := 'manuscript.submitted'; v_entity := NEW.title;
    v_meta := jsonb_build_object('genre', NEW.genre, 'file', NEW.file_name);
  ELSIF TG_TABLE_NAME = 'orders' THEN
    v_action := 'order.placed'; v_entity := NEW.plan;
    v_meta := jsonb_build_object('amount', NEW.amount, 'status', NEW.status);
  END IF;
  INSERT INTO activity_log (actor_id, actor_email, action, entity, metadata)
  VALUES (auth.uid(), auth.jwt() ->> 'email', v_action, v_entity, v_meta);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_log_orders ON orders;
CREATE TRIGGER trg_log_orders AFTER INSERT ON orders
  FOR EACH ROW EXECUTE FUNCTION log_table_activity();

-- ============================================================
-- 10. Promotions / coupons + order discount & royalty fields
-- ============================================================
CREATE TABLE IF NOT EXISTS coupons (
  code text PRIMARY KEY,
  type text NOT NULL CHECK (type IN ('amount', 'percent')),
  value numeric NOT NULL,
  restrict_email text,
  min_order numeric DEFAULT 0,
  max_uses integer,
  used_count integer NOT NULL DEFAULT 0,
  expires_at timestamptz,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz DEFAULT now()
);
ALTER TABLE coupons ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins select coupons" ON coupons;
CREATE POLICY "Admins select coupons" ON coupons FOR SELECT TO authenticated USING (is_admin());
DROP POLICY IF EXISTS "Admins insert coupons" ON coupons;
CREATE POLICY "Admins insert coupons" ON coupons FOR INSERT TO authenticated WITH CHECK (is_admin());
DROP POLICY IF EXISTS "Admins update coupons" ON coupons;
CREATE POLICY "Admins update coupons" ON coupons FOR UPDATE TO authenticated USING (is_admin()) WITH CHECK (is_admin());
DROP POLICY IF EXISTS "Admins delete coupons" ON coupons;
CREATE POLICY "Admins delete coupons" ON coupons FOR DELETE TO authenticated USING (is_admin());

ALTER TABLE orders ADD COLUMN IF NOT EXISTS royalty_rate numeric;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS royalty_calculation_id uuid REFERENCES royalty_calculations(id) ON DELETE SET NULL;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS coupon_code text;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS discount numeric DEFAULT 0;

CREATE OR REPLACE FUNCTION validate_coupon(p_code text, p_amount numeric)
  RETURNS TABLE (valid boolean, discount numeric, message text)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  c coupons; v_email text := auth.jwt() ->> 'email'; v_discount numeric := 0;
BEGIN
  SELECT * INTO c FROM coupons WHERE lower(code) = lower(p_code);
  IF NOT FOUND THEN RETURN QUERY SELECT false, 0::numeric, 'Invalid coupon code.'; RETURN; END IF;
  IF NOT c.active THEN RETURN QUERY SELECT false, 0::numeric, 'This coupon is no longer active.'; RETURN; END IF;
  IF c.expires_at IS NOT NULL AND c.expires_at < now() THEN RETURN QUERY SELECT false, 0::numeric, 'This coupon has expired.'; RETURN; END IF;
  IF c.max_uses IS NOT NULL AND c.used_count >= c.max_uses THEN RETURN QUERY SELECT false, 0::numeric, 'This coupon has reached its usage limit.'; RETURN; END IF;
  IF c.restrict_email IS NOT NULL AND lower(c.restrict_email) <> lower(COALESCE(v_email, '')) THEN RETURN QUERY SELECT false, 0::numeric, 'This coupon is not valid for your account.'; RETURN; END IF;
  IF COALESCE(c.min_order, 0) > 0 AND p_amount < c.min_order THEN
    RETURN QUERY SELECT false, 0::numeric, 'Minimum order of ₹' || c.min_order::text || ' required for this coupon.'; RETURN;
  END IF;
  IF c.type = 'amount' THEN v_discount := least(c.value, p_amount);
  ELSE v_discount := round(p_amount * c.value / 100.0, 2); END IF;
  RETURN QUERY SELECT true, v_discount, 'Coupon applied.';
END;
$$;
GRANT EXECUTE ON FUNCTION validate_coupon(text, numeric) TO authenticated, anon;

CREATE OR REPLACE FUNCTION bump_coupon_usage()
  RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF NEW.coupon_code IS NOT NULL THEN
    UPDATE coupons SET used_count = used_count + 1 WHERE lower(code) = lower(NEW.coupon_code);
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_bump_coupon ON orders;
CREATE TRIGGER trg_bump_coupon AFTER INSERT ON orders
  FOR EACH ROW EXECUTE FUNCTION bump_coupon_usage();

-- ============================================================
-- 11. Author books (publishing dashboard) — admin-entered metrics
-- ============================================================
CREATE TABLE IF NOT EXISTS author_books (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL,
  status text NOT NULL DEFAULT 'submitted',
  publish_date date,
  copies_sold integer NOT NULL DEFAULT 0,
  book_price numeric NOT NULL DEFAULT 0,
  royalty_rate numeric NOT NULL DEFAULT 0,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);
ALTER TABLE author_books ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authors read own books" ON author_books;
CREATE POLICY "Authors read own books"
  ON author_books FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "Admins read all books" ON author_books;
CREATE POLICY "Admins read all books"
  ON author_books FOR SELECT TO authenticated USING (is_admin());
DROP POLICY IF EXISTS "Admins insert books" ON author_books;
CREATE POLICY "Admins insert books"
  ON author_books FOR INSERT TO authenticated WITH CHECK (is_admin());
DROP POLICY IF EXISTS "Admins update books" ON author_books;
CREATE POLICY "Admins update books"
  ON author_books FOR UPDATE TO authenticated USING (is_admin()) WITH CHECK (is_admin());
DROP POLICY IF EXISTS "Admins delete books" ON author_books;
CREATE POLICY "Admins delete books"
  ON author_books FOR DELETE TO authenticated USING (is_admin());

-- Onboarding selections captured on each order (Get Started funnel)
ALTER TABLE orders ADD COLUMN IF NOT EXISTS publish_path text;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS language text;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS manuscript_status text;
-- Buyer email for order notifications
ALTER TABLE orders ADD COLUMN IF NOT EXISTS email text;
-- Terms acceptance at checkout
ALTER TABLE orders ADD COLUMN IF NOT EXISTS terms_accepted_at timestamptz;

-- ============================================================
-- 12. Quote requests (book customizer → "Get a quote instead")
-- ============================================================
CREATE TABLE IF NOT EXISTS quotes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  email text,
  name text,
  phone text,
  message text,
  -- customization snapshot (option ids from the customizer)
  book_size text,
  binding text,
  interior_color text,
  paper_type text,
  cover_design text,
  layout_option text,
  estimated_price numeric,
  -- admin workflow
  status text NOT NULL DEFAULT 'new',        -- new | contacted | quoted | closed
  quoted_price numeric,
  admin_notes text,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);
ALTER TABLE quotes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users insert own quotes" ON quotes;
CREATE POLICY "Users insert own quotes"
  ON quotes FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "Users read own quotes" ON quotes;
CREATE POLICY "Users read own quotes"
  ON quotes FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "Admins read all quotes" ON quotes;
CREATE POLICY "Admins read all quotes"
  ON quotes FOR SELECT TO authenticated USING (is_admin());
DROP POLICY IF EXISTS "Admins update quotes" ON quotes;
CREATE POLICY "Admins update quotes"
  ON quotes FOR UPDATE TO authenticated USING (is_admin()) WITH CHECK (is_admin());

-- keep updated_at fresh on admin edits
CREATE OR REPLACE FUNCTION touch_quote_updated_at()
  RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at := now(); RETURN NEW; END; $$;
DROP TRIGGER IF EXISTS trg_touch_quote ON quotes;
CREATE TRIGGER trg_touch_quote BEFORE UPDATE ON quotes
  FOR EACH ROW EXECUTE FUNCTION touch_quote_updated_at();

-- Publishing Agreement acceptance at checkout
ALTER TABLE orders ADD COLUMN IF NOT EXISTS publishing_agreement_accepted_at timestamptz;

-- ============================================================
-- Invoice fields (author_name, invoice_number) + numbering trigger
-- (from 20260626120000_invoice_fields.sql)
-- ============================================================
ALTER TABLE orders ADD COLUMN IF NOT EXISTS author_name text;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS invoice_number text;
CREATE UNIQUE INDEX IF NOT EXISTS orders_invoice_number_key
  ON orders (invoice_number) WHERE invoice_number IS NOT NULL;
CREATE SEQUENCE IF NOT EXISTS invoice_seq START 1;
CREATE OR REPLACE FUNCTION set_order_invoice_number()
  RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  d date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
  y int := extract(year from d)::int;
  m int := extract(month from d)::int;
  fy_start int; fy_end int; n bigint;
BEGIN
  IF NEW.invoice_number IS NULL THEN
    IF m >= 4 THEN fy_start := y; fy_end := y + 1;
    ELSE fy_start := y - 1; fy_end := y; END IF;
    n := nextval('invoice_seq');
    NEW.invoice_number := 'C/' || fy_start || '-' || lpad((fy_end % 100)::text, 2, '0')
      || '/' || lpad(n::text, 4, '0');
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_order_invoice_number ON orders;
CREATE TRIGGER trg_order_invoice_number BEFORE INSERT ON orders
  FOR EACH ROW EXECUTE FUNCTION set_order_invoice_number();

-- ============================================================
-- Production-stage tracker (from 20260626130000_production_tracker.sql)
-- ============================================================
ALTER TABLE orders ADD COLUMN IF NOT EXISTS production_stage text DEFAULT 'placed';
UPDATE orders SET production_stage = 'placed' WHERE production_stage IS NULL;

-- ============================================================
-- Project Workspace: messages + proofs (from 20260626140000_project_workspace.sql)
-- ============================================================
CREATE TABLE IF NOT EXISTS project_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL DEFAULT auth.uid(),
  sender_role text NOT NULL CHECK (sender_role IN ('author', 'team')),
  body text NOT NULL,
  created_at timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS project_messages_order_idx ON project_messages (order_id, created_at);
ALTER TABLE project_messages ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Read messages on own orders" ON project_messages;
CREATE POLICY "Read messages on own orders" ON project_messages FOR SELECT TO authenticated
  USING (is_admin() OR EXISTS (SELECT 1 FROM orders o WHERE o.id = order_id AND o.user_id = auth.uid()));
DROP POLICY IF EXISTS "Send messages on own orders" ON project_messages;
CREATE POLICY "Send messages on own orders" ON project_messages FOR INSERT TO authenticated
  WITH CHECK (sender_id = auth.uid() AND (is_admin() OR EXISTS (SELECT 1 FROM orders o WHERE o.id = order_id AND o.user_id = auth.uid())));

CREATE TABLE IF NOT EXISTS project_proofs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  title text NOT NULL,
  note text,
  file_url text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'changes_requested')),
  author_comment text,
  decided_at timestamptz,
  created_at timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS project_proofs_order_idx ON project_proofs (order_id, created_at);
ALTER TABLE project_proofs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Read proofs on own orders" ON project_proofs;
CREATE POLICY "Read proofs on own orders" ON project_proofs FOR SELECT TO authenticated
  USING (is_admin() OR EXISTS (SELECT 1 FROM orders o WHERE o.id = order_id AND o.user_id = auth.uid()));
DROP POLICY IF EXISTS "Admins create proofs" ON project_proofs;
CREATE POLICY "Admins create proofs" ON project_proofs FOR INSERT TO authenticated WITH CHECK (is_admin());
DROP POLICY IF EXISTS "Decide proofs" ON project_proofs;
CREATE POLICY "Decide proofs" ON project_proofs FOR UPDATE TO authenticated
  USING (is_admin() OR EXISTS (SELECT 1 FROM orders o WHERE o.id = order_id AND o.user_id = auth.uid()))
  WITH CHECK (is_admin() OR EXISTS (SELECT 1 FROM orders o WHERE o.id = order_id AND o.user_id = auth.uid()));

-- ============================================================
-- Razorpay payment fields (from 20260626150000_razorpay.sql)
-- ============================================================
ALTER TABLE orders ADD COLUMN IF NOT EXISTS razorpay_order_id text;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS razorpay_payment_id text;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_status text DEFAULT 'unpaid';
UPDATE orders SET payment_status = 'unpaid' WHERE payment_status IS NULL;

-- Invoice email idempotency (from 20260626160000_invoice_emailed.sql)
ALTER TABLE orders ADD COLUMN IF NOT EXISTS invoice_emailed_at timestamptz;

-- Proofs storage bucket (from 20260626170000_proofs_storage.sql)
INSERT INTO storage.buckets (id, name, public) VALUES ('proofs', 'proofs', true) ON CONFLICT (id) DO NOTHING;
DROP POLICY IF EXISTS "Admins upload proofs" ON storage.objects;
CREATE POLICY "Admins upload proofs" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'proofs' AND is_admin());
DROP POLICY IF EXISTS "Public read proofs" ON storage.objects;
CREATE POLICY "Public read proofs" ON storage.objects FOR SELECT TO public USING (bucket_id = 'proofs');

-- ============================================================
-- Referrals / Author Hub (from 20260626180000_referrals.sql)
-- ============================================================
CREATE TABLE IF NOT EXISTS referrals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  referrer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  referred_user_id uuid UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  referred_email text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'rewarded', 'invalid')),
  reward_note text,
  created_at timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS referrals_referrer_idx ON referrals (referrer_id);
ALTER TABLE referrals ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Referrer reads own referrals" ON referrals;
CREATE POLICY "Referrer reads own referrals" ON referrals FOR SELECT TO authenticated
  USING (is_admin() OR referrer_id = auth.uid() OR referred_user_id = auth.uid());
DROP POLICY IF EXISTS "Referred user records referral" ON referrals;
CREATE POLICY "Referred user records referral" ON referrals FOR INSERT TO authenticated
  WITH CHECK (referred_user_id = auth.uid() AND referrer_id <> auth.uid());
DROP POLICY IF EXISTS "Admins manage referrals" ON referrals;
CREATE POLICY "Admins manage referrals" ON referrals FOR UPDATE TO authenticated
  USING (is_admin()) WITH CHECK (is_admin());

-- Media library policies (from 20260626190000_media_policies.sql)
INSERT INTO storage.buckets (id, name, public) VALUES ('site-media', 'site-media', true) ON CONFLICT (id) DO NOTHING;
DROP POLICY IF EXISTS "Public read site-media" ON storage.objects;
CREATE POLICY "Public read site-media" ON storage.objects FOR SELECT TO public USING (bucket_id = 'site-media');
DROP POLICY IF EXISTS "Admins write site-media" ON storage.objects;
CREATE POLICY "Admins write site-media" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'site-media' AND is_admin());
DROP POLICY IF EXISTS "Admins update site-media" ON storage.objects;
CREATE POLICY "Admins update site-media" ON storage.objects FOR UPDATE TO authenticated USING (bucket_id = 'site-media' AND is_admin()) WITH CHECK (bucket_id = 'site-media' AND is_admin());
DROP POLICY IF EXISTS "Admins delete site-media" ON storage.objects;
CREATE POLICY "Admins delete site-media" ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'site-media' AND is_admin());


-- ============================================================
-- Project Workspace hardening (Tranche 1): private proofs,
-- sender_role binding, proof-update guard, realtime.
-- ============================================================

/*
  # Project Workspace — security & realtime hardening (Tranche 1)

  1. Proof files become PRIVATE (they were world-readable). Authors and admins
     read them via short-lived signed URLs; storage RLS scopes reads to the
     owning author (matched on the "<orderId>/…" object path).
  2. Message inserts bind sender_role to the real role — an author can no longer
     post a message labelled as the "team", and vice-versa.
  3. Authors may only approve / request-changes on a proof, not rewrite its
     content — enforced by a BEFORE UPDATE trigger.
  4. Realtime is enabled on the workspace tables so both sides get live updates.

  Idempotent — safe to re-run.
*/

-- 1. Private proofs bucket + scoped read ------------------------------------
UPDATE storage.buckets SET public = false WHERE id = 'proofs';

DROP POLICY IF EXISTS "Public read proofs" ON storage.objects;
DROP POLICY IF EXISTS "Read proofs on own orders" ON storage.objects;
CREATE POLICY "Read proofs on own orders" ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'proofs' AND (
      is_admin() OR EXISTS (
        SELECT 1 FROM orders o
        WHERE o.id = ((storage.foldername(name))[1])::uuid
          AND o.user_id = auth.uid()
      )
    )
  );

-- 2. Bind message sender_role to the real role ------------------------------
DROP POLICY IF EXISTS "Send messages on own orders" ON project_messages;
CREATE POLICY "Send messages on own orders" ON project_messages FOR INSERT TO authenticated
  WITH CHECK (
    sender_id = auth.uid() AND (
      (is_admin() AND sender_role = 'team') OR
      (sender_role = 'author' AND EXISTS (
        SELECT 1 FROM orders o WHERE o.id = order_id AND o.user_id = auth.uid()
      ))
    )
  );

-- 3. Authors can only decide on a proof, not rewrite it ---------------------
CREATE OR REPLACE FUNCTION enforce_proof_author_update() RETURNS trigger AS $$
BEGIN
  IF is_admin() THEN
    RETURN NEW;
  END IF;
  IF NEW.order_id      IS DISTINCT FROM OLD.order_id
     OR NEW.title      IS DISTINCT FROM OLD.title
     OR NEW.note       IS DISTINCT FROM OLD.note
     OR NEW.file_url   IS DISTINCT FROM OLD.file_url
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Authors may only approve or request changes on a proof.';
  END IF;
  IF NEW.status NOT IN ('approved', 'changes_requested') THEN
    RAISE EXCEPTION 'Invalid proof status.';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_enforce_proof_author_update ON project_proofs;
CREATE TRIGGER trg_enforce_proof_author_update
  BEFORE UPDATE ON project_proofs
  FOR EACH ROW EXECUTE FUNCTION enforce_proof_author_update();

-- 4. Realtime for live updates (idempotent add to the publication) -----------
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'project_messages'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE project_messages;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'project_proofs'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE project_proofs;
  END IF;
END $$;


-- ============================================================
-- Project Workspace read-tracking + triage (Tranche 2)
-- ============================================================

/*
  # Project Workspace — read tracking + triage helpers (Tranche 2)

  project_reads: per-order "last seen" timestamps for each side, powering the
  unread badges (author + admin) and the admin Workspace queue.

  Writes go only through mark_workspace_seen() (SECURITY DEFINER), which sets the
  correct column based on the caller — so neither side can tamper the other's.

  Idempotent — safe to re-run.
*/

CREATE TABLE IF NOT EXISTS project_reads (
  order_id uuid PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE,
  author_seen_at timestamptz,
  team_seen_at timestamptz
);

ALTER TABLE project_reads ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Read own project reads" ON project_reads;
CREATE POLICY "Read own project reads" ON project_reads FOR SELECT TO authenticated
  USING (is_admin() OR EXISTS (SELECT 1 FROM orders o WHERE o.id = order_id AND o.user_id = auth.uid()));

-- Mark the workspace "seen" for whichever side is calling.
CREATE OR REPLACE FUNCTION mark_workspace_seen(p_order uuid) RETURNS void AS $$
BEGIN
  IF is_admin() THEN
    INSERT INTO project_reads (order_id, team_seen_at) VALUES (p_order, now())
    ON CONFLICT (order_id) DO UPDATE SET team_seen_at = now();
  ELSIF EXISTS (SELECT 1 FROM orders o WHERE o.id = p_order AND o.user_id = auth.uid()) THEN
    INSERT INTO project_reads (order_id, author_seen_at) VALUES (p_order, now())
    ON CONFLICT (order_id) DO UPDATE SET author_seen_at = now();
  ELSE
    RAISE EXCEPTION 'Not allowed';
  END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION mark_workspace_seen(uuid) TO authenticated;

-- Author-facing: unread counts for the current user's own orders.
CREATE OR REPLACE FUNCTION my_workspace_unread()
RETURNS TABLE (order_id uuid, unread_msgs bigint, pending_proofs bigint) AS $$
  SELECT o.id,
    (SELECT count(*) FROM project_messages m
       WHERE m.order_id = o.id AND m.sender_role = 'team'
         AND m.created_at > COALESCE(r.author_seen_at, 'epoch'::timestamptz)),
    (SELECT count(*) FROM project_proofs p
       WHERE p.order_id = o.id AND p.status = 'pending')
  FROM orders o
  LEFT JOIN project_reads r ON r.order_id = o.id
  WHERE o.user_id = auth.uid();
$$ LANGUAGE sql STABLE SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION my_workspace_unread() TO authenticated;

-- Admin-facing: triage queue across all orders that have workspace activity.
CREATE OR REPLACE FUNCTION admin_workspace_queue()
RETURNS TABLE (
  order_id uuid,
  ship_name text,
  plan text,
  invoice_number text,
  last_activity_at timestamptz,
  unread_msgs bigint,
  pending_decisions bigint
) AS $$
  SELECT o.id, o.ship_name, o.plan, o.invoice_number,
    GREATEST(
      COALESCE((SELECT max(m.created_at) FROM project_messages m WHERE m.order_id = o.id), 'epoch'::timestamptz),
      COALESCE((SELECT max(p.created_at) FROM project_proofs p WHERE p.order_id = o.id), 'epoch'::timestamptz),
      COALESCE((SELECT max(p.decided_at) FROM project_proofs p WHERE p.order_id = o.id), 'epoch'::timestamptz)
    ) AS last_activity_at,
    (SELECT count(*) FROM project_messages m
       WHERE m.order_id = o.id AND m.sender_role = 'author'
         AND m.created_at > COALESCE(r.team_seen_at, 'epoch'::timestamptz)),
    (SELECT count(*) FROM project_proofs p
       WHERE p.order_id = o.id AND p.status IN ('approved', 'changes_requested')
         AND p.decided_at > COALESCE(r.team_seen_at, 'epoch'::timestamptz))
  FROM orders o
  LEFT JOIN project_reads r ON r.order_id = o.id
  WHERE is_admin()
    AND (
      EXISTS (SELECT 1 FROM project_messages m WHERE m.order_id = o.id)
      OR EXISTS (SELECT 1 FROM project_proofs p WHERE p.order_id = o.id)
    )
  ORDER BY last_activity_at DESC;
$$ LANGUAGE sql STABLE SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION admin_workspace_queue() TO authenticated;


-- ============================================================
-- Project Workspace collaboration extras (Tranche 3)
-- ============================================================

/*
  # Project Workspace — collaboration extras (Tranche 3)

  1. Message attachments — authors and team can attach a file to a message.
     Files live in a new PRIVATE bucket "workspace-files", scoped to the order.
  2. Admins can delete/withdraw a message or proof (moderation).
  3. Team-only private notes per project (never visible to the author).

  Idempotent — safe to re-run.
*/

-- 1. Message attachments -----------------------------------------------------
ALTER TABLE project_messages ADD COLUMN IF NOT EXISTS attachment_url text;
ALTER TABLE project_messages ADD COLUMN IF NOT EXISTS attachment_name text;

-- Private bucket for workspace attachments (both sides, scoped to the order).
INSERT INTO storage.buckets (id, name, public)
VALUES ('workspace-files', 'workspace-files', false)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Read workspace files on own orders" ON storage.objects;
CREATE POLICY "Read workspace files on own orders" ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'workspace-files' AND (
      is_admin() OR EXISTS (
        SELECT 1 FROM orders o
        WHERE o.id = ((storage.foldername(name))[1])::uuid AND o.user_id = auth.uid()
      )
    )
  );

DROP POLICY IF EXISTS "Upload workspace files on own orders" ON storage.objects;
CREATE POLICY "Upload workspace files on own orders" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'workspace-files' AND (
      is_admin() OR EXISTS (
        SELECT 1 FROM orders o
        WHERE o.id = ((storage.foldername(name))[1])::uuid AND o.user_id = auth.uid()
      )
    )
  );

-- 2. Admin moderation: delete messages / proofs ------------------------------
DROP POLICY IF EXISTS "Admins delete messages" ON project_messages;
CREATE POLICY "Admins delete messages" ON project_messages FOR DELETE TO authenticated
  USING (is_admin());

DROP POLICY IF EXISTS "Admins delete proofs" ON project_proofs;
CREATE POLICY "Admins delete proofs" ON project_proofs FOR DELETE TO authenticated
  USING (is_admin());

-- 3. Team-only private notes -------------------------------------------------
CREATE TABLE IF NOT EXISTS project_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  author_id uuid NOT NULL DEFAULT auth.uid(),
  body text NOT NULL,
  created_at timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS project_notes_order_idx ON project_notes (order_id, created_at);

ALTER TABLE project_notes ENABLE ROW LEVEL SECURITY;

-- Only admins can see or manage notes — authors have no access at all.
DROP POLICY IF EXISTS "Admins manage notes" ON project_notes;
CREATE POLICY "Admins manage notes" ON project_notes FOR ALL TO authenticated
  USING (is_admin()) WITH CHECK (is_admin());


-- ============================================================
-- Newsletter subscribers
-- ============================================================

/*
  # Newsletter subscribers

  Captures footer newsletter signups. Anyone (incl. logged-out visitors) may
  subscribe; only admins can read the list. Email is unique so re-subscribing
  is a no-op.

  Idempotent — safe to re-run.
*/

CREATE TABLE IF NOT EXISTS newsletter_subscribers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE newsletter_subscribers ENABLE ROW LEVEL SECURITY;

-- Anyone may subscribe (anon + authenticated).
DROP POLICY IF EXISTS "Anyone can subscribe" ON newsletter_subscribers;
CREATE POLICY "Anyone can subscribe" ON newsletter_subscribers FOR INSERT TO anon, authenticated
  WITH CHECK (true);

-- Only admins can read the list.
DROP POLICY IF EXISTS "Admins read subscribers" ON newsletter_subscribers;
CREATE POLICY "Admins read subscribers" ON newsletter_subscribers FOR SELECT TO authenticated
  USING (is_admin());


-- ============================================================
-- Blog
-- ============================================================

/*
  # Blog

  blog_posts: articles authored in the admin panel. Public visitors can read
  only PUBLISHED posts; admins can see and manage everything.

  Idempotent — safe to re-run.
*/

CREATE TABLE IF NOT EXISTS blog_posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text UNIQUE NOT NULL,
  title text NOT NULL,
  excerpt text,
  body text NOT NULL DEFAULT '',
  cover_url text,
  author_name text,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  published_at timestamptz,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS blog_posts_status_idx ON blog_posts (status, published_at DESC);

ALTER TABLE blog_posts ENABLE ROW LEVEL SECURITY;

-- Anyone can read published posts; admins can read drafts too.
DROP POLICY IF EXISTS "Public read published posts" ON blog_posts;
CREATE POLICY "Public read published posts" ON blog_posts FOR SELECT TO anon, authenticated
  USING (status = 'published' OR is_admin());

-- Only admins can create / edit / delete posts.
DROP POLICY IF EXISTS "Admins manage posts" ON blog_posts;
CREATE POLICY "Admins manage posts" ON blog_posts FOR ALL TO authenticated
  USING (is_admin()) WITH CHECK (is_admin());

-- ── 20260712100000_free_assessment_sample_chapters.sql ──
/*
  # Free manuscript assessment (sample chapter upload)

  Logged-out visitors can send a sample chapter for a free assessment without
  creating an account. The file goes to a PRIVATE bucket; only admins can read
  it (via signed URLs from Admin → Leads). The lead row stores the file path.

  - Bucket `sample-chapters`: private, 10 MB max, PDF / Word / text only.
  - Anyone may upload, but only under the `incoming/` folder, and cannot
    list, read, overwrite or delete anything.
  - `publishing_leads.sample_path` holds the storage path.
*/

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'sample-chapters',
  'sample-chapters',
  false,
  10485760,
  ARRAY[
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'text/plain',
    'application/rtf'
  ]
)
ON CONFLICT (id) DO UPDATE
  SET public = false,
      file_size_limit = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Anyone uploads sample chapters" ON storage.objects;
CREATE POLICY "Anyone uploads sample chapters" ON storage.objects FOR INSERT TO anon, authenticated
  WITH CHECK (bucket_id = 'sample-chapters' AND (storage.foldername(name))[1] = 'incoming');

DROP POLICY IF EXISTS "Admins read sample chapters" ON storage.objects;
CREATE POLICY "Admins read sample chapters" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'sample-chapters' AND is_admin());

DROP POLICY IF EXISTS "Admins delete sample chapters" ON storage.objects;
CREATE POLICY "Admins delete sample chapters" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'sample-chapters' AND is_admin());

ALTER TABLE publishing_leads ADD COLUMN IF NOT EXISTS sample_path text;

-- ── 20261210100000_orders_ship_gst.sql ──
ALTER TABLE orders ADD COLUMN IF NOT EXISTS ship_gst text;

-- ── 20261211100000_book_preferences_admin.sql ──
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

-- ── 20261212100000_support_requests.sql ──
/*
  # Author requests (plan upgrades, issues, questions, changes)

  One structured, trackable record per author request, so the team sees it in
  Admin → Requests and the author sees its status in My Account → My Requests.
  When the request is about an order, the app also posts it into that order's
  Project Workspace thread, so the conversation (and the existing email alerts)
  continue there — no extra forms or email ping-pong.

  Status flow: open → in_progress → waiting_on_author → resolved (or closed).
*/

CREATE TABLE IF NOT EXISTS support_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  order_id uuid REFERENCES orders(id) ON DELETE SET NULL,
  type text NOT NULL DEFAULT 'issue' CHECK (type IN ('upgrade', 'issue', 'question', 'change')),
  subject text NOT NULL,
  details text,
  from_plan text,
  to_plan text,
  status text NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'in_progress', 'waiting_on_author', 'resolved', 'closed')),
  priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('normal', 'high')),
  team_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);
CREATE INDEX IF NOT EXISTS support_requests_user_idx ON support_requests (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS support_requests_status_idx ON support_requests (status, created_at DESC);

ALTER TABLE support_requests ENABLE ROW LEVEL SECURITY;

-- Authors see their own requests; admins see all.
DROP POLICY IF EXISTS "Read own requests" ON support_requests;
CREATE POLICY "Read own requests" ON support_requests FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR is_admin());

-- Authors create requests for themselves, only on their own orders.
DROP POLICY IF EXISTS "Create own requests" ON support_requests;
CREATE POLICY "Create own requests" ON support_requests FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND status = 'open'
    AND (order_id IS NULL OR EXISTS (SELECT 1 FROM orders o WHERE o.id = order_id AND o.user_id = auth.uid()))
  );

-- Only the team changes status / notes.
DROP POLICY IF EXISTS "Admins update requests" ON support_requests;
CREATE POLICY "Admins update requests" ON support_requests FOR UPDATE TO authenticated
  USING (is_admin()) WITH CHECK (is_admin());

DROP POLICY IF EXISTS "Admins delete requests" ON support_requests;
CREATE POLICY "Admins delete requests" ON support_requests FOR DELETE TO authenticated
  USING (is_admin());

-- Keep updated_at / resolved_at accurate.
CREATE OR REPLACE FUNCTION support_requests_touch()
  RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  IF NEW.status IN ('resolved', 'closed') AND (OLD.status IS DISTINCT FROM NEW.status) THEN
    NEW.resolved_at := now();
  ELSIF NEW.status NOT IN ('resolved', 'closed') THEN
    NEW.resolved_at := NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_support_requests_touch ON support_requests;
CREATE TRIGGER trg_support_requests_touch BEFORE UPDATE ON support_requests
  FOR EACH ROW EXECUTE FUNCTION support_requests_touch();

-- ── 20261213100000_security_otp_and_rate_limits.sql ──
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

-- ============================================================
-- Notifications (from 20261214100000_notifications.sql)
-- ============================================================
/*
  # In-app notifications (bell icon) + optional email

  One row per notification for one author. Rows are created:
    - automatically by triggers when the team acts on something of theirs
      (workspace message, new proof, request update, order / production-stage
      change, manuscript or expert-review update, payment received), and
    - manually by the team from Admin → Notifications (optionally "Important").

  Emails: rows with send_email = true are emailed by the `notify-user` edge
  function (Database Webhook on INSERT). Events that already send their own
  email (workspace messages, proofs, invoices) are in-app only, so authors
  never get the same email twice.

  Authors can only read their own rows and mark them read (via RPC).
  Safe to re-run.
*/

CREATE TABLE IF NOT EXISTS notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind text NOT NULL DEFAULT 'general'
    CHECK (kind IN ('general', 'message', 'proof', 'request', 'order', 'manuscript', 'payment')),
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
  body text CHECK (body IS NULL OR char_length(body) <= 4000),
  link text CHECK (link IS NULL OR link LIKE '/%'),
  important boolean NOT NULL DEFAULT false,
  send_email boolean NOT NULL DEFAULT false,
  emailed_at timestamptz,
  email_error text,
  read_at timestamptz,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS notifications_user_idx ON notifications (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS notifications_unread_idx ON notifications (user_id) WHERE read_at IS NULL;

ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Read own notifications" ON notifications;
CREATE POLICY "Read own notifications" ON notifications FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR is_admin());

DROP POLICY IF EXISTS "Admins create notifications" ON notifications;
CREATE POLICY "Admins create notifications" ON notifications FOR INSERT TO authenticated
  WITH CHECK (is_admin());

DROP POLICY IF EXISTS "Admins delete notifications" ON notifications;
CREATE POLICY "Admins delete notifications" ON notifications FOR DELETE TO authenticated
  USING (is_admin());

-- Authors mark their own notifications read (all, or a list of ids).
CREATE OR REPLACE FUNCTION mark_notifications_read(p_ids uuid[] DEFAULT NULL)
  RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE notifications SET read_at = now()
  WHERE user_id = auth.uid() AND read_at IS NULL
    AND (p_ids IS NULL OR id = ANY (p_ids));
$$;
REVOKE ALL ON FUNCTION mark_notifications_read(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION mark_notifications_read(uuid[]) TO authenticated;

-- Internal helper used by the triggers below (not callable by users).
CREATE OR REPLACE FUNCTION notify_user(
  p_user uuid, p_kind text, p_title text, p_body text, p_link text, p_email boolean
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF p_user IS NULL THEN RETURN; END IF;
  INSERT INTO notifications (user_id, kind, title, body, link, send_email, created_by)
  VALUES (p_user, p_kind, left(p_title, 200), left(p_body, 4000), p_link, p_email, auth.uid());
END;
$$;
REVOKE ALL ON FUNCTION notify_user(uuid, text, text, text, text, boolean) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION nice_label(v text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT initcap(replace(coalesce(v, ''), '_', ' '));
$$;

-- 1) Team message in a project workspace (already emailed by notify-workspace).
CREATE OR REPLACE FUNCTION notif_project_message() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.sender_role = 'team' THEN
    PERFORM notify_user(
      (SELECT user_id FROM orders WHERE id = NEW.order_id), 'message',
      'New message from the Cursive team', left(NEW.body, 280),
      '/project?id=' || NEW.order_id, false);
  END IF;
  RETURN NEW;
EXCEPTION WHEN others THEN
  RAISE WARNING 'notif_project_message: %', SQLERRM;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_notif_project_message ON project_messages;
CREATE TRIGGER trg_notif_project_message AFTER INSERT ON project_messages
  FOR EACH ROW EXECUTE FUNCTION notif_project_message();

-- 2) New proof shared (already emailed by notify-workspace).
CREATE OR REPLACE FUNCTION notif_project_proof() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM notify_user(
    (SELECT user_id FROM orders WHERE id = NEW.order_id), 'proof',
    'A new proof is ready for your review', NEW.title,
    '/project?id=' || NEW.order_id, false);
  RETURN NEW;
EXCEPTION WHEN others THEN
  RAISE WARNING 'notif_project_proof: %', SQLERRM;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_notif_project_proof ON project_proofs;
CREATE TRIGGER trg_notif_project_proof AFTER INSERT ON project_proofs
  FOR EACH ROW EXECUTE FUNCTION notif_project_proof();

-- 3) Request status / team reply changed.
CREATE OR REPLACE FUNCTION notif_support_request() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  note_changed boolean := NEW.team_note IS DISTINCT FROM OLD.team_note AND NEW.team_note IS NOT NULL;
  status_label text := CASE NEW.status
    WHEN 'open' THEN 'Received' WHEN 'in_progress' THEN 'In progress'
    WHEN 'waiting_on_author' THEN 'Waiting for your reply' WHEN 'resolved' THEN 'Resolved'
    WHEN 'closed' THEN 'Closed' ELSE nice_label(NEW.status) END;
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status OR note_changed THEN
    PERFORM notify_user(
      NEW.user_id, 'request',
      'Update on your request: ' || NEW.subject,
      'Status: ' || status_label || CASE WHEN note_changed THEN E'\n\n' || NEW.team_note ELSE '' END,
      '/account#requests',
      -- a reply on an order request is also posted to the workspace (emailed there)
      NOT (note_changed AND NEW.order_id IS NOT NULL));
  END IF;
  RETURN NEW;
EXCEPTION WHEN others THEN
  RAISE WARNING 'notif_support_request: %', SQLERRM;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_notif_support_request ON support_requests;
CREATE TRIGGER trg_notif_support_request AFTER UPDATE ON support_requests
  FOR EACH ROW EXECUTE FUNCTION notif_support_request();

-- 4) Orders: payment received (invoice already emailed), team status / stage changes.
CREATE OR REPLACE FUNCTION notif_order() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.payment_status = 'paid' AND OLD.payment_status IS DISTINCT FROM 'paid' THEN
    PERFORM notify_user(NEW.user_id, 'payment', 'Payment received — thank you!',
      'Your ' || coalesce(NEW.plan, '') || ' order is confirmed. Your invoice has been emailed to you, and your Project Workspace is open.',
      '/project?id=' || NEW.id, false);
  ELSIF is_admin() AND NEW.status IS DISTINCT FROM OLD.status THEN
    PERFORM notify_user(NEW.user_id, 'order', 'Order update: ' || nice_label(NEW.status),
      'Your ' || coalesce(NEW.plan, '') || ' order is now "' || nice_label(NEW.status) || '".',
      '/project?id=' || NEW.id, true);
  END IF;
  IF is_admin() AND NEW.production_stage IS DISTINCT FROM OLD.production_stage AND NEW.production_stage IS NOT NULL THEN
    PERFORM notify_user(NEW.user_id, 'order', 'Your book moved to: ' || nice_label(NEW.production_stage),
      'Good progress on your ' || coalesce(NEW.plan, '') || ' project — it is now at the "' || nice_label(NEW.production_stage) || '" stage.',
      '/project?id=' || NEW.id, true);
  END IF;
  RETURN NEW;
EXCEPTION WHEN others THEN
  RAISE WARNING 'notif_order: %', SQLERRM;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_notif_order ON orders;
CREATE TRIGGER trg_notif_order AFTER UPDATE ON orders
  FOR EACH ROW EXECUTE FUNCTION notif_order();

-- 5) Manuscripts: team changes status or expert review.
CREATE OR REPLACE FUNCTION notif_manuscript() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT is_admin() THEN RETURN NEW; END IF;
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    PERFORM notify_user(NEW.user_id, 'manuscript', 'Manuscript update: ' || NEW.title,
      'Status: ' || nice_label(NEW.status), '/account', true);
  END IF;
  IF NEW.expert_review_status IS DISTINCT FROM OLD.expert_review_status AND NEW.expert_review_status IS NOT NULL THEN
    PERFORM notify_user(NEW.user_id, 'manuscript', 'Expert review: ' || nice_label(NEW.expert_review_status) || ' — ' || NEW.title,
      coalesce(NEW.expert_review_feedback, 'Open your account to see the details.'), '/account', true);
  END IF;
  RETURN NEW;
EXCEPTION WHEN others THEN
  RAISE WARNING 'notif_manuscript: %', SQLERRM;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_notif_manuscript ON manuscripts;
CREATE TRIGGER trg_notif_manuscript AFTER UPDATE ON manuscripts
  FOR EACH ROW EXECUTE FUNCTION notif_manuscript();

-- Live updates for the bell.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'notifications'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE notifications;
  END IF;
END $$;
