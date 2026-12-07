import React, { useEffect, useRef, useState } from 'react';
import { NavLink, Link, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Bell,
  CheckCheck,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  FileSpreadsheet,
  LayoutDashboard,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import { api } from '../../services/api';
import type { CouncilSettings, DashboardData, Invoice, NotificationItem } from '../../types/invoice';
import { formatCurrency, formatRelativeTime } from '../../utils/format';
import { InvoiceStatusBadge } from '../ui/StatusBadge';

export interface BreadcrumbItem {
  label: string;
  to?: string;
}

interface AppShellProps {
  pageTitle: string;
  breadcrumbs?: BreadcrumbItem[];
  children: React.ReactNode;
  refreshKey?: number;
}

export function AppShell({ pageTitle, breadcrumbs, children, refreshKey = 0 }: AppShellProps) {
  const location = useLocation();
  const navigate = useNavigate();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  const [counts, setCounts] = useState<DashboardData['stats'] | null>(null);
  const [settings, setSettings] = useState<CouncilSettings | null>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Invoice[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searching, setSearching] = useState(false);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const searchContainerRef = useRef<HTMLDivElement | null>(null);
  const notifRef = useRef<HTMLDivElement | null>(null);
  const profileRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    let active = true;
    Promise.all([api.getDashboard(), api.getNotifications(), api.getSettings()])
      .then(([dash, notifs, cfg]) => {
        if (!active) return;
        setCounts(dash.stats);
        setNotifications(notifs);
        setSettings(cfg);
      })
      .catch(() => {
        // Silent shell metadata refresh fallback
      });
    return () => {
      active = false;
    };
  }, [location.pathname, refreshKey]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (searchContainerRef.current && !searchContainerRef.current.contains(target)) {
        setSearchOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(target)) {
        setNotifOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(target)) {
        setProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) {
      setSearchResults([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    const timer = setTimeout(() => {
      api
        .getInvoices({ search: q, pageSize: 6 })
        .then((res) => {
          setSearchResults(res.items);
          setSearchOpen(true);
        })
        .catch(() => setSearchResults([]))
        .finally(() => setSearching(false));
    }, 180);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const unreadCount = notifications.filter((n) => !n.read).length;

  const handleMarkAllRead = async () => {
    try {
      const updated = await api.markAllNotificationsRead();
      setNotifications(updated);
    } catch {
      // ignore
    }
  };

  const handleOpenNotification = async (item: NotificationItem) => {
    setNotifOpen(false);
    if (!item.read) {
      try {
        const updated = await api.markNotificationRead(item.id);
        setNotifications(updated);
      } catch {
        // ignore
      }
    }
    if (item.invoiceId) {
      navigate(`/invoices/${item.invoiceId}`);
    }
  };

  const navItems = [
    { to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
    { to: '/invoices', label: 'All Invoices', icon: FileSpreadsheet, badge: counts?.totalInvoices },
    {
      to: '/pending',
      label: 'Pending Review',
      icon: Clock,
      badge: counts?.pendingReview,
      badgeTone: 'blue' as const,
    },
    { to: '/verified', label: 'Verified', icon: CheckCircle2, badge: counts?.verifiedInvoices },
    {
      to: '/flagged',
      label: 'Flagged',
      icon: AlertTriangle,
      badge: counts?.flaggedInvoices,
      badgeTone: 'red' as const,
    },
    {
      to: '/duplicates',
      label: 'Duplicate Invoices',
      icon: Copy,
      badge: counts?.duplicateInvoices,
      badgeTone: 'amber' as const,
    },
    { to: '/settings', label: 'Settings', icon: Settings },
  ];

  const officerName = settings?.officerName || 'Elena Vance';
  const officerRole = settings?.officerRole || 'Senior Accounts Payable Officer';
  const councilName = settings?.councilName || 'City of Oakridge';
  const initials = officerName
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const renderSidebarContent = (isCollapsed: boolean) => (
    <div className="flex h-full flex-col bg-white border-r border-[#E2E8F0]">
      {/* Brand Header */}
      <div className={`flex h-16 items-center border-b border-[#E2E8F0] px-4 ${isCollapsed ? 'justify-center' : 'justify-between'}`}>
        <Link to="/" className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#172554] text-white shadow-subtle">
            <ShieldCheck className="h-4 w-4" />
          </div>
          {!isCollapsed && (
            <div className="min-w-0">
              <div className="text-sm font-semibold tracking-tight text-[#0F172A] truncate">
                InvoiceGuard AI
              </div>
              <div className="text-[11px] font-medium text-[#64748B] truncate">{councilName}</div>
            </div>
          )}
        </Link>
        {!isCollapsed && (
          <button
            type="button"
            onClick={() => setCollapsed(true)}
            className="hidden md:inline-flex lg:hidden items-center justify-center rounded-md p-1 text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#0F172A]"
            title="Collapse sidebar"
          >
            <PanelLeftClose className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Primary Upload CTA inside sidebar */}
      <div className="px-3 pt-4 pb-2">
        <Link
          to="/upload"
          className={`flex items-center justify-center gap-2 rounded-lg bg-[#172554] px-3 py-2 text-xs font-medium text-white shadow-subtle hover:bg-[#1E3A8A] transition-colors ${
            isCollapsed ? 'px-0' : ''
          }`}
          title="Upload Invoice"
        >
          <Upload className="h-3.5 w-3.5 shrink-0" />
          {!isCollapsed && <span>Upload Invoice</span>}
        </Link>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 py-2" aria-label="Primary Navigation">
        {!isCollapsed && (
          <div className="px-2.5 pb-1.5 pt-1 text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8]">
            Accounts Payable
          </div>
        )}
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              title={isCollapsed ? item.label : undefined}
              className={({ isActive }) =>
                `group flex items-center justify-between rounded-lg px-2.5 py-2 text-[13.5px] font-medium transition-colors ${
                  isActive
                    ? 'bg-[#172554]/[0.06] text-[#172554]'
                    : 'text-[#475569] hover:bg-[#F8FAFC] hover:text-[#0F172A]'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <div className={`flex items-center gap-2.5 min-w-0 ${isCollapsed ? 'mx-auto' : ''}`}>
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        isActive ? 'text-[#2563EB]' : 'text-[#64748B] group-hover:text-[#0F172A]'
                      }`}
                    />
                    {!isCollapsed && <span className="truncate">{item.label}</span>}
                  </div>
                  {!isCollapsed && item.badge !== undefined && item.badge > 0 && (
                    <span
                      className={`ml-2 inline-flex min-w-[20px] items-center justify-center rounded-md px-1.5 py-0.5 text-[11px] font-medium tabular-nums ${
                        item.badgeTone === 'red'
                          ? 'bg-red-50 text-[#DC2626]'
                          : item.badgeTone === 'amber'
                            ? 'bg-amber-50 text-[#D97706]'
                            : item.badgeTone === 'blue'
                              ? 'bg-blue-50 text-[#2563EB]'
                              : 'bg-slate-100 text-[#64748B]'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </>
              )}
            </NavLink>
          );
        })}
      </nav>

      {/* Footer / Collapse Control */}
      <div className="border-t border-[#E2E8F0] p-3">
        {isCollapsed ? (
          <button
            type="button"
            onClick={() => setCollapsed(false)}
            className="flex w-full items-center justify-center rounded-lg p-2 text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#0F172A]"
            title="Expand sidebar"
          >
            <PanelLeftOpen className="h-4 w-4" />
          </button>
        ) : (
          <div className="flex items-center justify-between rounded-lg bg-[#F8FAFC] px-3 py-2 border border-[#E2E8F0]">
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-[#0F172A] truncate">Finance Treasury</p>
              <p className="text-[11px] text-[#64748B] truncate">FY 2026–2027 · Audit Mode</p>
            </div>
            <button
              type="button"
              onClick={() => setCollapsed(true)}
              className="hidden md:inline-flex rounded p-1 text-[#64748B] hover:bg-white hover:text-[#0F172A]"
              title="Collapse sidebar"
            >
              <PanelLeftClose className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] flex">
      {/* Desktop / Tablet Sidebar */}
      <aside
        className={`hidden md:block shrink-0 transition-all duration-200 sticky top-0 h-screen z-30 ${
          collapsed ? 'w-[72px]' : 'w-[252px]'
        }`}
      >
        {renderSidebarContent(collapsed)}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div
            className="fixed inset-0 bg-[#0F172A]/40"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative w-64 max-w-[85vw] h-full z-10 shadow-elevated">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="absolute right-3 top-4 rounded-md p-1 text-[#64748B] hover:bg-[#F1F5F9]"
              aria-label="Close navigation menu"
            >
              <X className="h-4 w-4" />
            </button>
            {renderSidebarContent(false)}
          </div>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Navigation */}
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-[#E2E8F0] bg-white/95 backdrop-blur-sm px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="inline-flex md:hidden items-center justify-center rounded-lg border border-[#E2E8F0] p-2 text-[#475569] hover:bg-[#F8FAFC]"
              aria-label="Open navigation menu"
            >
              <Menu className="h-4 w-4" />
            </button>

            <div className="min-w-0">
              {breadcrumbs && breadcrumbs.length > 0 && (
                <nav className="flex items-center gap-1 text-xs text-[#64748B] mb-0.5" aria-label="Breadcrumb">
                  {breadcrumbs.map((crumb, idx) => (
                    <React.Fragment key={idx}>
                      {idx > 0 && <ChevronRight className="h-3 w-3 text-[#94A3B8] shrink-0" />}
                      {crumb.to ? (
                        <Link to={crumb.to} className="hover:text-[#0F172A] transition-colors truncate">
                          {crumb.label}
                        </Link>
                      ) : (
                        <span className="text-[#0F172A] font-medium truncate">{crumb.label}</span>
                      )}
                    </React.Fragment>
                  ))}
                </nav>
              )}
              <h1 className="text-base sm:text-lg font-semibold tracking-tight text-[#0F172A] truncate">
                {pageTitle}
              </h1>
            </div>
          </div>

          {/* Search, Notifications, Profile */}
          <div className="flex items-center gap-2.5 sm:gap-3">
            {/* Global Search */}
            <div ref={searchContainerRef} className="relative hidden sm:block w-56 md:w-72 lg:w-80">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onFocus={() => searchQuery.trim() && setSearchOpen(true)}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search vendor, invoice #, PO..."
                className="h-9 w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] pl-8 pr-12 text-xs text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#2563EB] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]/15 transition-colors"
              />
              <kbd className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 rounded border border-[#E2E8F0] bg-white px-1.5 py-0.5 text-[10px] font-medium text-[#64748B]">
                Ctrl K
              </kbd>

              {searchOpen && (
                <div className="absolute left-0 right-0 mt-1.5 rounded-xl border border-[#E2E8F0] bg-white shadow-elevated overflow-hidden z-40">
                  {searching ? (
                    <div className="px-4 py-3 text-xs text-[#64748B]">Searching invoices...</div>
                  ) : searchResults.length === 0 ? (
                    <div className="px-4 py-3 text-xs text-[#64748B]">
                      No matching invoices for &ldquo;{searchQuery}&rdquo;
                    </div>
                  ) : (
                    <div className="divide-y divide-[#E2E8F0] max-h-80 overflow-y-auto">
                      {searchResults.map((inv) => (
                        <button
                          key={inv.id}
                          type="button"
                          onClick={() => {
                            setSearchOpen(false);
                            setSearchQuery('');
                            navigate(`/invoices/${inv.id}`);
                          }}
                          className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left hover:bg-[#F8FAFC] transition-colors"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-medium text-[#0F172A] truncate">
                              {inv.vendorName}
                            </div>
                            <div className="text-[11px] text-[#64748B] font-mono">
                              {inv.invoiceNumber} · {inv.department}
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className="text-xs font-semibold tabular-nums text-[#0F172A]">
                              {formatCurrency(inv.grandTotal, inv.currency)}
                            </div>
                            <div className="mt-0.5">
                              <InvoiceStatusBadge status={inv.status} />
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Notifications */}
            <div ref={notifRef} className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((o) => !o)}
                className="relative flex h-9 w-9 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-[#475569] hover:bg-[#F8FAFC] hover:text-[#0F172A] transition-colors"
                aria-label="Notifications"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute right-1.5 top-1.5 flex h-2 w-2 rounded-full bg-[#DC2626] ring-2 ring-white" />
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-xl border border-[#E2E8F0] bg-white shadow-elevated z-40 overflow-hidden">
                  <div className="flex items-center justify-between border-b border-[#E2E8F0] px-4 py-3">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-[#0F172A]">Alerts & Notices</span>
                      {unreadCount > 0 && (
                        <span className="rounded bg-red-50 px-1.5 py-0.5 text-[11px] font-medium text-[#DC2626]">
                          {unreadCount} new
                        </span>
                      )}
                    </div>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={handleMarkAllRead}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[#2563EB] hover:underline"
                      >
                        <CheckCheck className="h-3 w-3" />
                        Mark all read
                      </button>
                    )}
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-[#E2E8F0]">
                    {notifications.length === 0 ? (
                      <div className="px-4 py-6 text-center text-xs text-[#64748B]">
                        No notifications at this time.
                      </div>
                    ) : (
                      notifications.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => handleOpenNotification(n)}
                          className={`flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-[#F8FAFC] transition-colors ${
                            !n.read ? 'bg-blue-50/35' : ''
                          }`}
                        >
                          <span
                            className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                              n.severity === 'danger'
                                ? 'bg-[#DC2626]'
                                : n.severity === 'warning'
                                  ? 'bg-[#D97706]'
                                  : 'bg-[#2563EB]'
                            }`}
                          />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-2">
                              <p className="text-xs font-medium text-[#0F172A] truncate">{n.title}</p>
                              <span className="text-[10px] text-[#94A3B8] shrink-0">
                                {formatRelativeTime(n.timestamp)}
                              </span>
                            </div>
                            <p className="mt-0.5 text-xs text-[#64748B] line-clamp-2">{n.description}</p>
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Profile Dropdown */}
            <div ref={profileRef} className="relative">
              <button
                type="button"
                onClick={() => setProfileOpen((o) => !o)}
                className="flex items-center gap-2.5 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 hover:bg-[#F8FAFC] transition-colors"
              >
                <div className="flex h-6 w-6 items-center justify-center rounded-md bg-[#172554] text-[11px] font-semibold text-white">
                  {initials}
                </div>
                <div className="hidden lg:block text-left">
                  <div className="text-xs font-medium text-[#0F172A] leading-none">{officerName}</div>
                  <div className="mt-0.5 text-[10px] text-[#64748B] leading-none">Finance Dept</div>
                </div>
                <ChevronDown className="h-3.5 w-3.5 text-[#64748B]" />
              </button>

              {profileOpen && (
                <div className="absolute right-0 mt-2 w-60 rounded-xl border border-[#E2E8F0] bg-white shadow-elevated z-40 overflow-hidden">
                  <div className="border-b border-[#E2E8F0] px-4 py-3">
                    <p className="text-xs font-semibold text-[#0F172A]">{officerName}</p>
                    <p className="text-[11px] text-[#64748B]">{officerRole}</p>
                    <p className="mt-1 text-[11px] text-[#64748B] font-mono">
                      {settings?.officerEmail || 'e.vance@oakridge.gov'}
                    </p>
                  </div>
                  <div className="p-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        navigate('/upload');
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs text-[#0F172A] hover:bg-[#F8FAFC]"
                    >
                      <Upload className="h-3.5 w-3.5 text-[#64748B]" />
                      Upload New Invoice
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        navigate('/settings');
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs text-[#0F172A] hover:bg-[#F8FAFC]"
                    >
                      <Settings className="h-3.5 w-3.5 text-[#64748B]" />
                      Department Settings
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Page Body */}
        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8 max-w-[1480px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
