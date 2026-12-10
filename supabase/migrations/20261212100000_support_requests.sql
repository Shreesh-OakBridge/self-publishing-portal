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
