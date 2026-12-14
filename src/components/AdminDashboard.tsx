import { useEffect, useState } from 'react';
import { LogOut, RefreshCw, Inbox, AlertCircle, FileText, Users, Activity, BookText, ShoppingBag, Tag, Library, LayoutTemplate, ShieldCheck, Menu, ClipboardList, Image as ImageIcon, GripVertical, Save, RotateCcw, MessagesSquare, Newspaper, Compass, Calculator, PlusCircle, Milestone, Palette, LifeBuoy, Bell } from 'lucide-react';
import type { Session } from '@supabase/supabase-js';
import { supabaseAdmin as supabase } from '../lib/supabaseAdmin';
import { logActivity } from '../lib/activity';
import { useContent } from '../content/ContentProvider';
import { withBase } from '../lib/basePath';
import ContentEditor from './ContentEditor';
import AuthorsPanel from './AuthorsPanel';
import ActivityPanel from './ActivityPanel';
import ManuscriptsPanel from './ManuscriptsPanel';
import OrdersPanel from './OrdersPanel';
import QuotesPanel from './QuotesPanel';
import CouponsPanel from './CouponsPanel';
import BooksPanel from './BooksPanel';
import LayoutEditor from './LayoutEditor';
import AdminsPanel from './AdminsPanel';
import AdminAuth from './AdminAuth';
import MediaLibrary from './MediaLibrary';
import WorkspaceQueue from './WorkspaceQueue';
import BlogPanel from './BlogPanel';
import NavigationManagement from './NavigationManagement';
import PlannerManagement from './PlannerManagement';
import PreferencesPanel from './PreferencesPanel';
import RequestsPanel from './RequestsPanel';
import NotificationsPanel from './NotificationsPanel';
import MilestonesManagement from './MilestonesManagement';
import AddOnsManagement from './AddOnsManagement';
import ExportMenu from './ExportMenu';
import type { Column } from '../lib/exporters';

// Tabs and which roles may see them. Editors are limited to leads + content.
const TABS = [
  { key: 'leads', label: 'Leads', Icon: Inbox, roles: ['owner', 'admin', 'editor'] },
  { key: 'requests', label: 'Requests', Icon: LifeBuoy, roles: ['owner', 'admin', 'editor'] },
  { key: 'notifications', label: 'Notifications', Icon: Bell, roles: ['owner', 'admin'] },
  { key: 'preferences', label: 'Book Preferences', Icon: Palette, roles: ['owner', 'admin', 'editor'] },
  { key: 'manuscripts', label: 'Manuscripts', Icon: BookText, roles: ['owner', 'admin'] },
  { key: 'orders', label: 'Orders', Icon: ShoppingBag, roles: ['owner', 'admin'] },
  { key: 'workspace', label: 'Workspace', Icon: MessagesSquare, roles: ['owner', 'admin'] },
  { key: 'quotes', label: 'Quotes (archive)', Icon: ClipboardList, roles: ['owner', 'admin'] },
  { key: 'authors', label: 'Authors', Icon: Users, roles: ['owner', 'admin'] },
  { key: 'books', label: 'Books', Icon: Library, roles: ['owner', 'admin'] },
  { key: 'promotions', label: 'Promotions', Icon: Tag, roles: ['owner', 'admin'] },
  { key: 'activity', label: 'Activity', Icon: Activity, roles: ['owner', 'admin'] },
  { key: 'layout', label: 'Layout', Icon: LayoutTemplate, roles: ['owner', 'admin', 'editor'] },
  { key: 'navigation', label: 'Navigation Management', Icon: Compass, roles: ['owner', 'admin', 'editor'] },
  { key: 'milestones', label: 'Homepage Milestones', Icon: Milestone, roles: ['owner', 'admin', 'editor'] },
  { key: 'planner', label: 'Quick Estimate', Icon: Calculator, roles: ['owner', 'admin', 'editor'] },
  { key: 'addons', label: 'Add-ons', Icon: PlusCircle, roles: ['owner', 'admin', 'editor'] },
  { key: 'content', label: 'Site Content', Icon: FileText, roles: ['owner', 'admin', 'editor'] },
  { key: 'blog', label: 'Blog', Icon: Newspaper, roles: ['owner', 'admin', 'editor'] },
  { key: 'media', label: 'Media', Icon: ImageIcon, roles: ['owner', 'admin', 'editor'] },
  { key: 'admins', label: 'Admins', Icon: ShieldCheck, roles: ['owner'] },
] as const;
import DateRangeFilter, { DateRange, emptyRange, filterByRange } from './DateRangeFilter';
import { SearchBox, SortControl } from './AdminControls';
import { filterBySearch, sortRows, noSort, type SortState } from '../lib/adminFilter';

const leadColumns: Column<Lead>[] = [
  { header: 'Date', value: (l) => new Date(l.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) },
  { header: 'Name', value: (l) => l.full_name },
  { header: 'Email', value: (l) => l.email },
  { header: 'Phone', value: (l) => l.phone || '' },
  { header: 'Manuscript Title', value: (l) => l.manuscript_title || '' },
  { header: 'Genre', value: (l) => l.genre || '' },
  { header: 'Status', value: (l) => l.manuscript_status },
  { header: 'Preferred Plan', value: (l) => l.preferred_plan || '' },
  { header: 'Message', value: (l) => l.message || '' },
  { header: 'Sample Chapter', value: (l) => (l.sample_path ? 'Yes' : '') },
];

// Sample chapters live in a private bucket — open via a short-lived signed URL.
async function openSample(path: string) {
  const { data, error } = await supabase.storage.from('sample-chapters').createSignedUrl(path, 300);
  if (error || !data?.signedUrl) {
    alert('Could not open the sample file.');
    return;
  }
  window.open(data.signedUrl, '_blank', 'noopener');
}

interface Lead {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  manuscript_title: string | null;
  genre: string | null;
  manuscript_status: string;
  preferred_plan: string | null;
  message: string | null;
  sample_path?: string | null;
  created_at: string;
}

export default function AdminDashboard() {
  const [session, setSession] = useState<Session | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);

  const [leads, setLeads] = useState<Lead[]>([]);
  const [loadingLeads, setLoadingLeads] = useState(false);
  const [leadsError, setLeadsError] = useState('');
  const [leadRange, setLeadRange] = useState<DateRange>(emptyRange);
  const [leadSearch, setLeadSearch] = useState('');
  const [leadSort, setLeadSort] = useState<SortState>(noSort);
  const [tab, setTab] = useState<'leads' | 'requests' | 'notifications' | 'preferences' | 'orders' | 'workspace' | 'quotes' | 'manuscripts' | 'books' | 'authors' | 'promotions' | 'activity' | 'layout' | 'navigation' | 'milestones' | 'planner' | 'addons' | 'content' | 'blog' | 'media' | 'admins'>('leads');
  const [adminRole, setAdminRole] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [navOrder, setNavOrder] = useState<string[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('cursive_admin_nav_order') || 'null');
      if (Array.isArray(saved)) return saved as string[];
    } catch {
      /* ignore */
    }
    return TABS.map((t) => t.key);
  });
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [navDirty, setNavDirty] = useState(false);
  const { branding } = useContent();
  const role = adminRole ?? 'admin';

  // Saved sidebar order, reconciled with the current tab list (new tabs appended).
  const orderedTabs = (() => {
    type Tab = (typeof TABS)[number];
    const byKey = new Map<string, Tab>(TABS.map((t) => [t.key, t]));
    const seen = new Set<string>();
    const list: Tab[] = [];
    for (const k of navOrder) {
      const t = byKey.get(k);
      if (t && !seen.has(k)) {
        list.push(t);
        seen.add(k);
      }
    }
    for (const t of TABS) if (!seen.has(t.key)) list.push(t);
    return list;
  })();
  const visibleTabs = orderedTabs.filter((t) => (t.roles as readonly string[]).includes(role));
  // New author requests waiting for the team (sidebar badge).
  const [openRequests, setOpenRequests] = useState(0);
  useEffect(() => {
    if (!session) return;
    supabase
      .from('support_requests')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'open')
      .then(({ count }) => setOpenRequests(count ?? 0));
  }, [session, tab]);

  const reorderNav = (fromKey: string, toKey: string) => {
    if (fromKey === toKey) return;
    const keys: string[] = orderedTabs.map((t) => t.key);
    const from = keys.indexOf(fromKey);
    const to = keys.indexOf(toKey);
    if (from < 0 || to < 0) return;
    keys.splice(to, 0, keys.splice(from, 1)[0]);
    setNavOrder(keys);
    setNavDirty(true);
  };

  const saveNavOrder = () => {
    try {
      localStorage.setItem('cursive_admin_nav_order', JSON.stringify(navOrder));
    } catch {
      /* ignore */
    }
    setNavDirty(false);
  };

  const resetNavOrder = () => {
    const def = TABS.map((t) => t.key);
    setNavOrder(def);
    try {
      localStorage.removeItem('cursive_admin_nav_order');
    } catch {
      /* ignore */
    }
    setNavDirty(false);
  };
  const filteredLeads = sortRows(
    filterBySearch(filterByRange(leads, leadRange, (l) => l.created_at), leadColumns, leadSearch),
    leadColumns,
    leadSort,
  );

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setAuthChecked(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const fetchLeads = async () => {
    setLoadingLeads(true);
    setLeadsError('');
    const { data, error } = await supabase
      .from('publishing_leads')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) {
      setLeadsError('Could not load leads. Please try again.');
      console.error('Error loading leads:', error);
    } else {
      setLeads((data as Lead[]) ?? []);
    }
    setLoadingLeads(false);
  };

  // Verify the logged-in user is an admin (RLS also enforces this server-side).
  useEffect(() => {
    if (!session) {
      setIsAdmin(null);
      setAdminRole(null);
      return;
    }
    supabase.rpc('is_admin').then(({ data }) => setIsAdmin(data === true));
    supabase.rpc('admin_role').then(({ data }) => setAdminRole((data as string) ?? null));
  }, [session]);

  // If the current tab isn't allowed for this role, fall back to Leads.
  useEffect(() => {
    if (adminRole) {
      const allowed = (TABS.find((t) => t.key === tab)?.roles as readonly string[] | undefined)?.includes(adminRole);
      if (!allowed) setTab('leads');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adminRole]);

  useEffect(() => {
    if (session && isAdmin) fetchLeads();
  }, [session, isAdmin]);

  const handleSignOut = async () => {
    await logActivity('admin.logout', {}, supabase);
    await supabase.auth.signOut();
    setLeads([]);
  };

  if (!authChecked) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 text-gray-500">
        Loading…
      </div>
    );
  }

  // ── Non-logged-in layout ──────────────────────────────────────────────
  if (!session) return <AdminAuth mode="login" />;

  // Logged in but still confirming admin status.
  if (isAdmin === null) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 text-gray-500">
        Checking access…
      </div>
    );
  }

  // Logged in but not an admin — block access to the dashboard.
  if (isAdmin === false) return <AdminAuth mode="unauthorized" />;

  // ── Logged-in admin layout (dashboard shell) below ────────────────────

  const activeTab = TABS.find((t) => t.key === tab);

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Mobile top bar */}
      <div className="md:hidden sticky top-0 z-30 bg-white border-b flex items-center justify-between px-4 py-3">
        <button onClick={() => setSidebarOpen(true)} className="text-gray-700">
          <Menu className="w-6 h-6" />
        </button>
        <span className="font-bold text-gray-900">{activeTab?.label}</span>
        <button onClick={handleSignOut} className="text-gray-700">
          <LogOut className="w-5 h-5" />
        </button>
      </div>

      {/* Backdrop (mobile) */}
      {sidebarOpen && (
        <div className="fixed inset-0 bg-black/40 z-30 md:hidden" onClick={() => setSidebarOpen(false)} />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 w-60 bg-white border-r z-40 flex flex-col transform transition-transform duration-200 md:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="p-5 border-b">
          <img
            src={withBase(branding.logoUrl || '/logo.svg')}
            alt={branding.logoAlt || 'Cursive'}
            className="h-9 w-auto object-contain mb-2"
          />
          <div className="min-w-0">
            <p className="text-[11px] uppercase tracking-wide text-amber-700 font-bold">Admin panel</p>
            <p className="text-xs text-gray-500 truncate">
              {session.user.email}
              {adminRole && <span className="block capitalize text-amber-700 font-semibold">{adminRole}</span>}
            </p>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {visibleTabs.map((t) => (
            <button
              key={t.key}
              draggable
              onDragStart={() => setDragKey(t.key)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (dragKey) reorderNav(dragKey, t.key);
                setDragKey(null);
              }}
              onDragEnd={() => setDragKey(null)}
              onClick={() => {
                setTab(t.key);
                setSidebarOpen(false);
              }}
              className={`group flex items-center gap-2 w-full px-2.5 py-2.5 rounded-lg text-sm font-semibold transition-colors ${
                tab === t.key
                  ? 'bg-amber-50 text-amber-700'
                  : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'
              } ${dragKey === t.key ? 'opacity-50' : ''}`}
            >
              <GripVertical className="w-3.5 h-3.5 text-gray-300 group-hover:text-gray-400 cursor-grab flex-shrink-0" />
              <t.Icon className="w-4 h-4 flex-shrink-0" />
              <span>{t.label}</span>
              {t.key === 'requests' && openRequests > 0 && (
                <span className="ml-auto min-w-[1.25rem] h-5 px-1.5 rounded-full bg-red-600 text-white text-[11px] font-bold flex items-center justify-center">
                  {openRequests}
                </span>
              )}
            </button>
          ))}
        </nav>

        <div className="p-3 border-t">
          {navDirty && (
            <div className="mb-2 space-y-1">
              <button
                onClick={saveNavOrder}
                className="flex items-center justify-center gap-2 w-full px-3 py-2.5 rounded-lg bg-amber-600 text-white text-sm font-semibold hover:bg-amber-700"
              >
                <Save className="w-4 h-4" /> Save menu order
              </button>
              <button
                onClick={resetNavOrder}
                className="flex items-center justify-center gap-1 w-full px-3 py-1.5 text-gray-500 hover:text-gray-700 text-xs"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Reset to default
              </button>
            </div>
          )}
          <button
            onClick={handleSignOut}
            className="flex items-center gap-2 w-full px-3 py-2.5 rounded-lg bg-gray-900 text-white hover:bg-gray-800 text-sm font-semibold"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Content */}
      <div className="md:ml-60">
        <div className="hidden md:flex items-center justify-between px-6 py-4 border-b bg-white sticky top-0 z-20">
          <h2 className="text-lg font-bold text-gray-900">{activeTab?.label}</h2>
          {tab === 'leads' && (
            <button
              onClick={fetchLeads}
              disabled={loadingLeads}
              className="flex items-center space-x-2 px-4 py-2 rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50 transition-colors disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${loadingLeads ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          )}
        </div>

        <main className="w-full px-4 sm:px-6 py-8">
        {tab === 'content' ? (
          <ContentEditor />
        ) : tab === 'blog' ? (
          <BlogPanel />
        ) : tab === 'media' ? (
          <MediaLibrary />
        ) : tab === 'manuscripts' ? (
          <ManuscriptsPanel />
        ) : tab === 'orders' ? (
          <OrdersPanel />
        ) : tab === 'workspace' ? (
          <WorkspaceQueue />
        ) : tab === 'quotes' ? (
          <QuotesPanel />
        ) : tab === 'authors' ? (
          <AuthorsPanel />
        ) : tab === 'books' ? (
          <BooksPanel />
        ) : tab === 'promotions' ? (
          <CouponsPanel />
        ) : tab === 'activity' ? (
          <ActivityPanel />
        ) : tab === 'layout' ? (
          <LayoutEditor />
        ) : tab === 'navigation' ? (
          <NavigationManagement />
        ) : tab === 'requests' ? (
          <RequestsPanel />
        ) : tab === 'notifications' ? (
          <NotificationsPanel />
        ) : tab === 'preferences' ? (
          <PreferencesPanel />
        ) : tab === 'milestones' ? (
          <MilestonesManagement />
        ) : tab === 'planner' ? (
          <PlannerManagement />
        ) : tab === 'addons' ? (
          <AddOnsManagement />
        ) : tab === 'admins' ? (
          <AdminsPanel isOwner={role === 'owner'} currentEmail={session?.user?.email ?? ''} />
        ) : (
        <>
        <div className="flex items-center justify-between gap-3 mb-4 flex-wrap">
          <p className="text-gray-600">
            {filteredLeads.length} {filteredLeads.length === 1 ? 'lead' : 'leads'}
            {leadRange.from || leadRange.to ? ' in range' : ' total'}
          </p>
          <div className="flex items-center gap-2 flex-wrap">
            <SearchBox value={leadSearch} onChange={setLeadSearch} placeholder="Search name, email, plan…" />
            <SortControl columns={leadColumns} sort={leadSort} onChange={setLeadSort} />
            <DateRangeFilter range={leadRange} onChange={setLeadRange} />
            <ExportMenu baseName="leads" title="Leads" columns={leadColumns} rows={filteredLeads} />
          </div>
        </div>

        {leadsError && (
          <div className="bg-red-50 border-2 border-red-300 text-red-800 p-4 rounded-xl mb-6 flex items-center space-x-2">
            <AlertCircle className="w-5 h-5 flex-shrink-0" />
            <span>{leadsError}</span>
          </div>
        )}

        {loadingLeads && leads.length === 0 ? (
          <div className="text-center text-gray-500 py-16">Loading leads…</div>
        ) : filteredLeads.length === 0 ? (
          <div className="text-center text-gray-500 py-16 bg-white rounded-2xl border">
            {leads.length === 0
              ? 'No leads yet. Submissions from the contact form will appear here.'
              : 'No leads in the selected date range.'}
          </div>
        ) : (
          <div className="bg-white rounded-2xl border overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-gray-500 border-b">
                  <th className="px-4 py-3 font-semibold">Date</th>
                  <th className="px-4 py-3 font-semibold">Name</th>
                  <th className="px-4 py-3 font-semibold">Contact</th>
                  <th className="px-4 py-3 font-semibold">Manuscript</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">Plan</th>
                  <th className="px-4 py-3 font-semibold">Message</th>
                </tr>
              </thead>
              <tbody>
                {filteredLeads.map((lead) => (
                  <tr key={lead.id} className="border-b last:border-0 align-top hover:bg-gray-50">
                    <td className="px-4 py-3 whitespace-nowrap text-gray-500">
                      {new Date(lead.created_at).toLocaleDateString('en-IN', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </td>
                    <td className="px-4 py-3 font-medium text-gray-900">{lead.full_name}</td>
                    <td className="px-4 py-3 text-gray-700">
                      <a href={`mailto:${lead.email}`} className="text-amber-700 hover:underline">
                        {lead.email}
                      </a>
                      {lead.phone && <div className="text-gray-500">{lead.phone}</div>}
                    </td>
                    <td className="px-4 py-3 text-gray-700">
                      {lead.manuscript_title || <span className="text-gray-400">—</span>}
                      {lead.genre && <div className="text-gray-500">{lead.genre}</div>}
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-block px-2 py-1 rounded-full bg-amber-100 text-amber-800 text-xs capitalize">
                        {lead.manuscript_status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-gray-700">
                      {lead.preferred_plan || <span className="text-gray-400">—</span>}
                    </td>
                    <td className="px-4 py-3 text-gray-600 max-w-xs">
                      {lead.message || <span className="text-gray-400">—</span>}
                      {lead.sample_path && (
                        <button
                          onClick={() => openSample(lead.sample_path!)}
                          className="mt-1 block text-xs font-semibold text-amber-700 hover:underline"
                        >
                          Download sample chapter
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        </>
        )}
        </main>
      </div>
    </div>
  );
}
