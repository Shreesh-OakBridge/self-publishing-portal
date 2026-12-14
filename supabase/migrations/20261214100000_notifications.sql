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
