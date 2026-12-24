import {
  Menu,
  X,
  UserCircle,
  ChevronDown,
  ChevronRight,
  Shield,
  ShoppingBag,
  HelpCircle,
  KeyRound,
  LogOut,
  User,
  Award,
  Crown,
  LifeBuoy,
  MessagesSquare,
} from 'lucide-react';
import { useState, useEffect, useRef } from 'react';
import { useAuth } from '../lib/auth';
import { useContent } from '../content/ContentProvider';
import { go, stripBase, withBase } from '../lib/basePath';
import { linkKind, navigateToSection, serviceAnchor } from '../lib/navLinks';
import { useCurrentPlan } from '../lib/useCurrentPlan';
import UpgradeNudge, { UpgradeRequestModal } from './UpgradeNudge';
import NotificationBell from './NotificationBell';
import { WhatsAppIcon } from './WhatsAppButton';
import { whatsappUrl } from '../lib/whatsapp';
import { track } from '../lib/track';
import { useWorkspaces } from '../lib/notifications';
import { isHiddenLink } from '../lib/features';
import { useHasBlogPosts } from '../lib/blogStatus';

export default function Navigation() {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [activeSection, setActiveSection] = useState('home');
  const [scrolled, setScrolled] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const accountRef = useRef<HTMLDivElement>(null);
  // Index of the service row currently showing its second-level (child) flyout.
  const [openChild, setOpenChild] = useState<number | null>(null);
  const { user, isAdmin, signOut } = useAuth();
  const content = useContent();
  const { branding, services, navigation, pricing } = content;
  // Visitors who aren't signed in reach us on WhatsApp (members use the Project Workspace).
  const waUrl = whatsappUrl(content);
  // Signed-in authors (not admins): no Services menu, and the Plans tab becomes
  // their highlighted current plan with an upgrade nudge.
  const isMember = !!user && !isAdmin;
  const planInfo = useCurrentPlan();
  // Project Workspace = the author's message channel with the team.
  const ws = useWorkspaces();
  const workspacePath = ws.primary ? `/project?id=${ws.primary.id}` : '/account#orders';
  const myPlan = isMember ? planInfo.plan : null;
  const showNudgeDot = !!myPlan && !!planInfo.nextPlan && pricing.upgradeNudge.enabled;
  const [planOpen, setPlanOpen] = useState(false);
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  // Blog link appears once the first post is published.
  const hasBlog = useHasBlogPosts();
  const headerItems = navigation.header.filter(
    (it) =>
      it.enabled &&
      !isHiddenLink(it.url, { hasBlog, hasTestimonials: content.testimonials.items.length > 0 }) &&
      !(isMember && it.url === '/services'),
  );
  const requestUpgrade = () => {
    setPlanOpen(false);
    setIsMenuOpen(false);
    setUpgradeOpen(true);
  };

  // Author's first name + initial for the account button.
  const firstName = (
    (user?.user_metadata?.first_name as string) ||
    (user?.user_metadata?.full_name as string) ||
    ''
  )
    .trim()
    .split(' ')[0];
  const accountInitial = (firstName || user?.email || '').trim().charAt(0).toUpperCase();
  const accountLabel = firstName ? `Hi, ${firstName}` : 'My Account';

  const path = stripBase(window.location.pathname);
  const isHome = path === '';

  // Scroll-spy + condensed-on-scroll styling.
  useEffect(() => {
    const ids = ['home', 'about', 'testimonials', 'plans', 'contact'];
    const onScroll = () => {
      setScrolled(window.scrollY > 8);
      if (!isHome) return;
      const offset = 120;
      let current = 'home';
      for (const id of ids) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top <= offset) current = id;
      }
      setActiveSection(current);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [isHome]);

  // While the mobile menu is open, the page behind it shouldn't scroll (the
  // menu itself scrolls, so every item — down to Log Out — is reachable).
  useEffect(() => {
    if (!isMenuOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setIsMenuOpen(false);
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener('keydown', onKey);
    };
  }, [isMenuOpen]);
  // Rotating to / resizing into desktop closes the phone menu.
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 768px)');
    const onChange = () => mq.matches && setIsMenuOpen(false);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  // Close the account dropdown on outside click or Escape.
  useEffect(() => {
    if (!accountOpen) return;
    const onClick = (e: MouseEvent) => {
      if (accountRef.current && !accountRef.current.contains(e.target as Node)) {
        setAccountOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setAccountOpen(false);
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [accountOpen]);

  const handleSignOut = async () => {
    setAccountOpen(false);
    setIsMenuOpen(false);
    await signOut();
    go('/');
  };

  const goToSection = (id: string) => {
    setIsMenuOpen(false);
    navigateToSection(id);
  };

  const goTo = (p: string) => {
    setIsMenuOpen(false);
    go(p);
  };

  const isActive = (match: string) => isHome && activeSection === match;

  // Navigate for a content-managed link (route / section anchor / external).
  const onNav = (url: string) => {
    const kind = linkKind(url);
    if (kind === 'external') {
      setIsMenuOpen(false);
      window.open(url, '_blank', 'noopener,noreferrer');
      return;
    }
    if (kind === 'section') {
      goToSection(url.slice(1));
      return;
    }
    goTo(url);
  };
  const linkActive = (url: string) => {
    const kind = linkKind(url);
    if (kind === 'section') return isActive(url.slice(1));
    if (kind === 'external') return false;
    if (url === '/blog') return path === '/blog' || path.startsWith('/blog/');
    if (url === '#testimonials') return path === '/testimonials' || isActive('testimonials');
    return path === url;
  };

  const deskLink = (active: boolean) =>
    `relative font-medium transition-colors ${
      active ? 'text-amber-600' : 'text-gray-700 hover:text-amber-600'
    } after:absolute after:-bottom-1.5 after:left-0 after:h-0.5 after:bg-amber-600 after:transition-all ${
      active ? 'after:w-full' : 'after:w-0 hover:after:w-full'
    }`;

  const mobileLink = (active: boolean) =>
    `block w-full text-left py-2 font-medium ${
      active ? 'text-amber-600' : 'text-gray-700 hover:text-amber-600'
    }`;

  return (
    <>
    <nav
      className={`fixed top-0 left-0 right-0 z-50 transition-all duration-300 ${
        scrolled || !isHome
          ? 'bg-white/95 backdrop-blur-md shadow-sm border-b border-gray-100'
          : 'bg-transparent'
      }`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between items-center h-20">
          <button onClick={() => goTo('/')} className="flex items-center gap-2.5">
            <img
              src={withBase(branding.logoUrl || '/logo.svg')}
              alt={branding.logoAlt || 'Cursive'}
              className="h-9 sm:h-10 w-auto object-contain"
            />
            <span className="hidden sm:block text-[10px] font-semibold text-amber-600 leading-tight text-left">
              An Imprint
              <br />
              of OakBridge
            </span>
          </button>

          {/* Desktop nav — content-driven (Admin → Navigation Management) */}
          <div className="hidden md:flex items-center space-x-9">
            {headerItems.map((it) => {
                // Signed-in author with a plan: Plans → their highlighted plan + upgrade nudge.
                if (it.url === '/plans' && myPlan) {
                  return (
                    <div
                      key="my-plan"
                      className="relative"
                      onMouseEnter={() => setPlanOpen(true)}
                      onMouseLeave={() => setPlanOpen(false)}
                    >
                      <button
                        onClick={() => setPlanOpen((o) => !o)}
                        aria-haspopup="dialog"
                        aria-expanded={planOpen}
                        className="relative inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-amber-500 to-amber-700 text-white text-sm font-semibold pl-2.5 pr-3 py-1.5 shadow-sm ring-2 ring-amber-200 hover:from-amber-600 hover:to-amber-800 transition-colors"
                      >
                        <Crown className="w-4 h-4" />
                        {myPlan.name} plan
                        {showNudgeDot && (
                          <span className="absolute -top-1 -right-1 flex h-3 w-3" aria-label="Upgrade available">
                            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-75" />
                            <span className="relative inline-flex h-3 w-3 rounded-full bg-red-500 ring-2 ring-white" />
                          </span>
                        )}
                      </button>
                      {planOpen && (
                        <div className="absolute left-1/2 -translate-x-1/2 top-full pt-3 z-50">
                          <div role="dialog" aria-label="Your plan" className="w-80 bg-white rounded-2xl shadow-xl border border-gray-100 p-4">
                            <UpgradeNudge info={planInfo} source="header" onRequestUpgrade={requestUpgrade} />
                          </div>
                        </div>
                      )}
                    </div>
                  );
                }
                // The Services item keeps its hover mega-dropdown.
                if (it.url === '/services') {
                  return (
                    <div key="services" className="relative group" onMouseLeave={() => setOpenChild(null)}>
                      <button onClick={() => onNav(it.url)} className={deskLink(path === '/services')}>
                        <span className="inline-flex items-center gap-1">
                          {it.label} <ChevronDown className="w-3.5 h-3.5" />
                        </span>
                      </button>
                      <div className="absolute left-1/2 -translate-x-1/2 top-full pt-3 opacity-0 invisible translate-y-1 group-hover:opacity-100 group-hover:visible group-hover:translate-y-0 transition-all duration-200">
                        <div className="w-72 bg-white rounded-xl shadow-xl border border-gray-100 p-2">
                          {services.items.filter((s) => s.enabled !== false).map((s, i) => {
                            const children = s.children ?? [];
                            const hasChildren = services.submenuEnabled && children.length > 0;
                            return (
                              <div key={s.title} className="relative" onMouseEnter={() => setOpenChild(hasChildren ? i : null)}>
                                <button
                                  onClick={() => goTo(`/services#${serviceAnchor(s.title)}`)}
                                  className="flex w-full items-center justify-between gap-2 text-left px-3 py-2 rounded-lg hover:bg-amber-50 transition-colors"
                                >
                                  <span>
                                    <span className="block text-sm font-semibold text-gray-800">{s.title}</span>
                                    <span className="block text-xs text-gray-500">{s.summary}</span>
                                  </span>
                                  {hasChildren && <ChevronRight className="w-4 h-4 text-gray-400 flex-shrink-0" />}
                                </button>
                                {hasChildren && openChild === i && (
                                  <div className="absolute left-full top-0 -ml-1 pl-2">
                                    <div className="w-64 bg-white rounded-xl shadow-xl border border-gray-100 p-2">
                                      {children.map((c) => (
                                        <button
                                          key={c.label}
                                          onClick={() => goTo(c.url || `/services#${serviceAnchor(s.title)}`)}
                                          className="block w-full text-left px-3 py-2 rounded-lg hover:bg-amber-50 transition-colors"
                                        >
                                          <span className="block text-sm font-semibold text-gray-800">{c.label}</span>
                                          {c.description && <span className="block text-xs text-gray-500">{c.description}</span>}
                                        </button>
                                      ))}
                                    </div>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                          <div className="border-t border-gray-100 my-1" />
                          <button onClick={() => goTo('/services')} className="block w-full text-left px-3 py-2 text-sm font-semibold text-amber-700 hover:bg-amber-50 rounded-lg">
                            View all services →
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                }
                return (
                  <button key={`${it.label}-${it.url}`} onClick={() => onNav(it.url)} className={deskLink(linkActive(it.url))}>
                    {it.label}
                  </button>
                );
              })}
          </div>

          {/* Desktop CTA */}
          <div className="hidden md:flex items-center space-x-3">
            {isAdmin ? (
              <button
                onClick={() => goTo('/admin')}
                className="flex items-center space-x-2 bg-gray-900 text-white px-5 py-2.5 rounded-full hover:bg-gray-800 transition-colors font-medium"
              >
                <Shield className="w-5 h-5" />
                <span>Admin</span>
              </button>
            ) : user ? (
              <>
              {ws.orders.length > 0 && (
                <button
                  onClick={() => goTo(workspacePath)}
                  title="Project Workspace — message your publishing team"
                  className="relative inline-flex items-center gap-2 border-2 border-amber-600 text-amber-700 px-3 lg:px-4 py-2 rounded-full font-semibold hover:bg-amber-50 transition-colors"
                >
                  <MessagesSquare className="w-5 h-5" />
                  <span className="hidden lg:inline">Workspace</span>
                  {ws.totalUnread > 0 && (
                    <span className="absolute -top-1.5 -right-1.5 min-w-[1.25rem] h-5 px-1 rounded-full bg-red-600 text-white text-[11px] font-bold flex items-center justify-center ring-2 ring-white">
                      {ws.totalUnread > 9 ? '9+' : ws.totalUnread}
                    </span>
                  )}
                </button>
              )}
              <NotificationBell onNavigate={goTo} />
              <div
                className="relative"
                ref={accountRef}
                onMouseEnter={() => setAccountOpen(true)}
                onMouseLeave={() => setAccountOpen(false)}
              >
                <button
                  onClick={() => setAccountOpen((o) => !o)}
                  aria-haspopup="menu"
                  aria-expanded={accountOpen}
                  className="flex items-center space-x-2 bg-amber-600 text-white pl-2 pr-4 py-1.5 rounded-full hover:bg-amber-700 transition-colors font-medium"
                >
                  <span className="w-7 h-7 rounded-full bg-white/25 flex items-center justify-center text-sm font-bold">
                    {accountInitial || <UserCircle className="w-5 h-5" />}
                  </span>
                  <span>{accountLabel}</span>
                  <ChevronDown
                    className={`w-4 h-4 transition-transform ${accountOpen ? 'rotate-180' : ''}`}
                  />
                </button>

                {accountOpen && (
                  <div className="absolute right-0 top-full pt-2 z-50">
                    <div
                      role="menu"
                      className="w-64 bg-white rounded-xl shadow-xl border border-gray-100 py-2"
                    >
                    {/* Header: avatar + name + email */}
                    <div className="flex items-center gap-3 px-4 pb-3 mb-1 border-b border-gray-100">
                      <span className="w-10 h-10 rounded-full bg-gradient-to-br from-amber-500 to-amber-800 text-white flex items-center justify-center text-base font-bold flex-shrink-0">
                        {accountInitial || <UserCircle className="w-6 h-6" />}
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-gray-900 truncate">
                          {firstName || 'My Account'}
                        </p>
                        <p className="text-xs text-gray-500 truncate">{user.email}</p>
                      </div>
                    </div>

                    {[
                      { icon: User, label: 'My Account', path: '/account' },
                      { icon: MessagesSquare, label: 'Project Workspace', path: workspacePath },
                      { icon: ShoppingBag, label: 'My Orders', path: '/account#orders' },
                      { icon: LifeBuoy, label: 'My Requests', path: '/account#requests' },
                      { icon: Award, label: 'Author Hub', path: '/hub' },
                      { icon: HelpCircle, label: 'Need Help?', path: '/faq' },
                      { icon: KeyRound, label: 'Change Password', path: '/reset-password' },
                    ].map(({ icon: Icon, label, path: p }) => (
                      <button
                        key={label}
                        role="menuitem"
                        onClick={() => {
                          setAccountOpen(false);
                          goTo(p);
                        }}
                        className="flex w-full items-center gap-3 px-4 py-2.5 text-sm text-gray-700 hover:bg-amber-50 hover:text-amber-700 transition-colors"
                      >
                        <Icon className="w-4 h-4 text-gray-400" />
                        {label}
                      </button>
                    ))}

                    <div className="border-t border-gray-100 my-1" />
                    <button
                      role="menuitem"
                      onClick={handleSignOut}
                      className="flex w-full items-center gap-3 px-4 py-2.5 text-sm text-red-600 hover:bg-red-50 transition-colors"
                    >
                      <LogOut className="w-4 h-4" />
                      Log Out
                    </button>
                    </div>
                  </div>
                )}
              </div>
              </>
            ) : (
              <>
                {waUrl && (
                  <a
                    href={waUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => track('click_event', { label: 'whatsapp_header' })}
                    title="Chat with us on WhatsApp"
                    className="inline-flex items-center gap-2 border-2 border-[#25D366] text-[#128C7E] px-3 lg:px-4 py-2 rounded-full font-semibold hover:bg-[#25D366] hover:text-white transition-colors"
                  >
                    <WhatsAppIcon className="w-5 h-5" />
                    <span className="hidden lg:inline">WhatsApp</span>
                  </a>
                )}
                <button onClick={() => goTo('/login')} className="text-gray-700 hover:text-amber-600 font-medium transition-colors">
                  Log In
                </button>
                <button
                  onClick={() => goTo('/get-started')}
                  className="bg-amber-600 text-white px-6 py-2.5 rounded-full hover:bg-amber-700 transition-colors font-semibold shadow-sm"
                >
                  Get Started
                </button>
              </>
            )}
          </div>

          <div className="md:hidden flex items-center gap-1 -mr-2">
            {isMember && <NotificationBell onNavigate={goTo} />}
            <button
              onClick={() => setIsMenuOpen(!isMenuOpen)}
              className="text-gray-700 p-2"
              aria-label={isMenuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={isMenuOpen}
            >
              {isMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile menu */}
      {isMenuOpen && (
        <div className="mobile-menu-panel md:hidden bg-white border-t shadow-lg">
          <div className="px-4 pt-4 pb-6 space-y-2">
            {headerItems.map((it) =>
              it.url === '/plans' && myPlan ? (
                <div key="m-my-plan" className="my-2 rounded-2xl border border-amber-200 p-3">
                  <UpgradeNudge info={planInfo} compact source="mobile-menu" onRequestUpgrade={requestUpgrade} />
                </div>
              ) : (
                <button key={`m-${it.label}-${it.url}`} onClick={() => onNav(it.url)} className={mobileLink(linkActive(it.url))}>
                  {it.label}
                </button>
              ),
            )}
            <div className="pt-2 space-y-2">
              {isAdmin ? (
                <button
                  onClick={() => goTo('/admin')}
                  className="block w-full text-center bg-gray-900 text-white px-6 py-2.5 rounded-full hover:bg-gray-800 font-medium"
                >
                  Admin
                </button>
              ) : user ? (
                <>
                  <button
                    onClick={() => goTo('/account')}
                    className="block w-full text-center bg-amber-600 text-white px-6 py-2.5 rounded-full hover:bg-amber-700 font-medium"
                  >
                    {accountLabel}
                  </button>
                  {ws.orders.length > 0 && (
                    <button
                      onClick={() => goTo(workspacePath)}
                      className="flex w-full items-center justify-center gap-2 border-2 border-amber-600 text-amber-700 px-6 py-2.5 rounded-full font-semibold hover:bg-amber-50"
                    >
                      <MessagesSquare className="w-5 h-5" /> Project Workspace
                      {ws.totalUnread > 0 && (
                        <span className="min-w-[1.25rem] h-5 px-1 rounded-full bg-red-600 text-white text-[11px] font-bold flex items-center justify-center">
                          {ws.totalUnread}
                        </span>
                      )}
                    </button>
                  )}
                  <button onClick={() => goTo('/account#requests')} className={mobileLink(false)}>
                    My Requests
                  </button>
                  <button onClick={() => goTo('/faq')} className={mobileLink(false)}>
                    Need Help?
                  </button>
                  <button onClick={() => goTo('/reset-password')} className={mobileLink(false)}>
                    Change Password
                  </button>
                  <button
                    onClick={handleSignOut}
                    className="flex w-full items-center gap-2 py-2 font-medium text-red-600"
                  >
                    <LogOut className="w-4 h-4" />
                    Log Out
                  </button>
                </>
              ) : (
                <>
                  {waUrl && (
                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => track('click_event', { label: 'whatsapp_mobile_menu' })}
                      className="flex w-full items-center justify-center gap-2 bg-[#25D366] text-white px-6 py-2.5 rounded-full font-semibold hover:bg-[#1ebe5b]"
                    >
                      <WhatsAppIcon className="w-5 h-5" /> Chat on WhatsApp
                    </a>
                  )}
                  <button
                    onClick={() => goTo('/login')}
                    className="block w-full text-center border border-gray-300 text-gray-700 px-6 py-2.5 rounded-full hover:bg-gray-50 font-medium"
                  >
                    Log In
                  </button>
                  <button
                    onClick={() => goTo('/get-started')}
                    className="block w-full text-center bg-amber-600 text-white px-6 py-2.5 rounded-full hover:bg-amber-700 font-semibold"
                  >
                    Get Started
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </nav>
    {/* Outside <nav>: its backdrop-blur would otherwise trap the fixed modal. */}
    <UpgradeRequestModal open={upgradeOpen} onClose={() => setUpgradeOpen(false)} info={planInfo} source="header" />
    </>
  );
}
