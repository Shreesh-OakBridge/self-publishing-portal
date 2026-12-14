import { useCallback, useEffect, useState } from 'react';
import { supabase } from './supabase';
import { useAuth } from './auth';

export type NotificationKind = 'general' | 'message' | 'proof' | 'request' | 'order' | 'manuscript' | 'payment';

export interface AppNotification {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string | null;
  link: string | null;
  important: boolean;
  read_at: string | null;
  created_at: string;
}

export const timeAgo = (d: string) => {
  const m = Math.round((Date.now() - new Date(d).getTime()) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h}h ago`;
  return new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
};

// The signed-in author's notifications, kept live via Supabase Realtime
// (with a refresh when the tab regains focus as a fallback).
export function useNotifications(limit = 30) {
  const { user, isAdmin } = useAuth();
  const [items, setItems] = useState<AppNotification[]>([]);
  const [loaded, setLoaded] = useState(false);
  const uid = !isAdmin ? user?.id : undefined;

  const load = useCallback(async () => {
    if (!uid) return;
    const { data, error } = await supabase
      .from('notifications')
      .select('id, kind, title, body, link, important, read_at, created_at')
      .eq('user_id', uid)
      .order('created_at', { ascending: false })
      .limit(limit);
    if (!error && data) setItems(data as AppNotification[]);
    setLoaded(true);
  }, [uid, limit]);

  useEffect(() => {
    if (!uid) {
      setItems([]);
      return;
    }
    load();
    const ch = supabase
      .channel(`notifications-${uid}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${uid}` },
        (p) => setItems((prev) => [p.new as AppNotification, ...prev.filter((x) => x.id !== (p.new as AppNotification).id)].slice(0, limit)),
      )
      .subscribe();
    const onFocus = () => load();
    window.addEventListener('focus', onFocus);
    return () => {
      window.removeEventListener('focus', onFocus);
      supabase.removeChannel(ch);
    };
  }, [uid, load, limit]);

  const markRead = useCallback(async (ids?: string[]) => {
    const now = new Date().toISOString();
    setItems((prev) => prev.map((n) => (!ids || ids.includes(n.id) ? { ...n, read_at: n.read_at ?? now } : n)));
    await supabase.rpc('mark_notifications_read', { p_ids: ids ?? null });
  }, []);

  const unread = items.filter((n) => !n.read_at).length;
  return { items, unread, loaded, markRead, reload: load, enabled: !!uid };
}

export interface WorkspaceOrder {
  id: string;
  plan: string | null;
  status: string;
  payment_status: string | null;
  invoice_number: string | null;
  created_at: string;
  unread: number; // unread team messages
  proofs: number; // proofs waiting for the author
}

// The author's project workspaces (one per order) with unread counts —
// paid / active orders first, most recent first.
export function useWorkspaces() {
  const { user, isAdmin } = useAuth();
  const [orders, setOrders] = useState<WorkspaceOrder[]>([]);
  const [loaded, setLoaded] = useState(false);
  const uid = !isAdmin ? user?.id : undefined;

  const load = useCallback(async () => {
    if (!uid) return;
    const [o, u] = await Promise.all([
      supabase
        .from('orders')
        .select('id, plan, status, payment_status, invoice_number, created_at')
        .eq('user_id', uid)
        .order('created_at', { ascending: false }),
      supabase.rpc('my_workspace_unread'),
    ]);
    const counts: Record<string, { m: number; p: number }> = {};
    ((u.data as { order_id: string; unread_msgs: number; pending_proofs: number }[]) ?? []).forEach((r) => {
      counts[r.order_id] = { m: Number(r.unread_msgs) || 0, p: Number(r.pending_proofs) || 0 };
    });
    const list = ((o.data as Omit<WorkspaceOrder, 'unread' | 'proofs'>[]) ?? [])
      .filter((x) => x.status !== 'cancelled')
      .map((x) => ({ ...x, unread: counts[x.id]?.m ?? 0, proofs: counts[x.id]?.p ?? 0 }));
    const rank = (x: WorkspaceOrder) => (x.payment_status === 'paid' ? 0 : 1);
    list.sort((a, b) => rank(a) - rank(b) || b.created_at.localeCompare(a.created_at));
    setOrders(list);
    setLoaded(true);
  }, [uid]);

  useEffect(() => {
    if (!uid) {
      setOrders([]);
      return;
    }
    load();
    const onFocus = () => load();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [uid, load]);

  const totalUnread = orders.reduce((s, o) => s + o.unread + o.proofs, 0);
  // Best workspace to open from a single button: one with news, else the top one.
  const primary = orders.find((o) => o.unread + o.proofs > 0) ?? orders[0] ?? null;
  return { orders, loaded, totalUnread, primary, reload: load };
}
