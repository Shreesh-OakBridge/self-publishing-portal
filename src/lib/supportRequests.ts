import { supabase } from './supabase';

// Author requests (upgrade / issue / question / change). One record the team
// tracks in Admin → Requests; when tied to an order it's also posted into that
// order's Project Workspace thread, where the conversation continues (with the
// existing email alerts) — the author never has to re-type their details.

export type RequestType = 'upgrade' | 'issue' | 'question' | 'change';
export type RequestStatus = 'open' | 'in_progress' | 'waiting_on_author' | 'resolved' | 'closed';

export interface SupportRequest {
  id: string;
  user_id: string;
  order_id: string | null;
  type: RequestType;
  subject: string;
  details: string | null;
  from_plan: string | null;
  to_plan: string | null;
  status: RequestStatus;
  priority: 'normal' | 'high';
  team_note: string | null;
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
}

export const REQUEST_TYPES: { key: RequestType; label: string }[] = [
  { key: 'issue', label: 'Something isn’t working' },
  { key: 'change', label: 'Change to my book or order' },
  { key: 'question', label: 'A question' },
  { key: 'upgrade', label: 'Plan upgrade' },
];

export const STATUS_META: Record<RequestStatus, { label: string; cls: string }> = {
  open: { label: 'Received', cls: 'bg-amber-100 text-amber-800' },
  in_progress: { label: 'In progress', cls: 'bg-blue-100 text-blue-800' },
  waiting_on_author: { label: 'Waiting for you', cls: 'bg-red-100 text-red-700' },
  resolved: { label: 'Resolved', cls: 'bg-green-100 text-green-800' },
  closed: { label: 'Closed', cls: 'bg-gray-100 text-gray-600' },
};

export const isOpenStatus = (s: RequestStatus) => s !== 'resolved' && s !== 'closed';

export async function listMyRequests(userId: string): Promise<SupportRequest[]> {
  const { data, error } = await supabase
    .from('support_requests')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data as SupportRequest[]) ?? [];
}

export async function createRequest(input: {
  userId: string;
  email?: string | null;
  name?: string | null;
  orderId?: string | null;
  type: RequestType;
  subject: string;
  details?: string;
  fromPlan?: string | null;
  toPlan?: string | null;
}): Promise<SupportRequest> {
  const { data, error } = await supabase
    .from('support_requests')
    .insert({
      user_id: input.userId,
      order_id: input.orderId ?? null,
      type: input.type,
      subject: input.subject,
      details: input.details?.trim() || null,
      from_plan: input.fromPlan ?? null,
      to_plan: input.toPlan ?? null,
      priority: input.type === 'issue' ? 'high' : 'normal',
    })
    .select('*')
    .single();
  if (error) throw error;
  const req = data as SupportRequest;

  const message = [`📌 ${input.subject}`, input.details?.trim() ? `\n${input.details.trim()}` : '', `\n(Request #${req.id.slice(0, 8).toUpperCase()})`]
    .filter(Boolean)
    .join('');

  if (input.orderId) {
    // Into the order's workspace thread → the team is alerted and replies there.
    const { error: mErr } = await supabase
      .from('project_messages')
      .insert({ order_id: input.orderId, sender_role: 'author', body: message });
    if (mErr) console.error('Could not post request to workspace:', mErr);
  } else {
    // No order yet → reach the team through the leads inbox (emails them).
    const { error: lErr } = await supabase.from('publishing_leads').insert([
      {
        full_name: input.name || 'Signed-in author',
        email: input.email || '',
        manuscript_status: 'support request',
        preferred_plan: input.toPlan ?? '',
        message,
      },
    ]);
    if (lErr) console.error('Could not notify the team:', lErr);
  }
  return req;
}
