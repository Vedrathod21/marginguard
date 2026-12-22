import { useCallback, useEffect, useState } from "react";
import {
  BarChart3,
  Bell,
  Briefcase,
  FileSpreadsheet,
  FileText,
  GitCompare,
  LayoutDashboard,
  Menu,
  Package,
  Shield,
  Sparkles,
  Truck,
  X,
} from "lucide-react";
import { DynastyEmblem, DynastyManifestoFooter } from "./components/DynastyEmblem";
import {
  AdminView,
  AIAnalystView,
  IntelligenceView,
  NotificationsView,
  ReportsAndImportView,
} from "./components/IntelligenceViews";
import {
  InventoryView,
  InvoicesView,
  JobsView,
  ProcurementView,
} from "./components/OperationsViews";
import { OverviewView } from "./components/OverviewView";
import { ReconciliationView } from "./components/ReconciliationView";
import {
  AuthState,
  DashboardSnapshot,
  NavSection,
  RoleDefinition,
  RuleConfig,
} from "./types";

const NAV_ITEMS: Array<{ id: NavSection; label: string; pillar: string; icon: typeof LayoutDashboard }> = [
  { id: "overview", label: "Overview", pillar: "01", icon: LayoutDashboard },
  { id: "reconciliation", label: "Reconciliation", pillar: "02", icon: GitCompare },
  { id: "jobs", label: "Jobs", pillar: "03", icon: Briefcase },
  { id: "invoices", label: "Invoices", pillar: "03", icon: FileText },
  { id: "inventory", label: "Inventory", pillar: "04", icon: Package },
  { id: "procurement", label: "Purchase Orders", pillar: "04", icon: Truck },
  { id: "intelligence", label: "Financial Analytics", pillar: "05", icon: BarChart3 },
  { id: "ai", label: "AI Analyst", pillar: "05", icon: Sparkles },
  { id: "reports", label: "Reports & Import", pillar: "06", icon: FileSpreadsheet },
  { id: "notifications", label: "Notifications", pillar: "06", icon: Bell },
  { id: "admin", label: "Administration", pillar: "07", icon: Shield },
];

export function App() {
  const [section, setSection] = useState<NavSection>("overview");
  const [snapshot, setSnapshot] = useState<DashboardSnapshot | null>(null);
  const [auth, setAuth] = useState<AuthState | null>(null);
  const [roles, setRoles] = useState<RoleDefinition[]>([]);
  const [authToken, setAuthToken] = useState<string | null>(null); // In-memory only
  const [error, setError] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [mobileMenu, setMobileMenu] = useState(false);
  const [scrollPct, setScrollPct] = useState(0);

  useEffect(() => {
    const onScroll = () => {
      const doc = document.documentElement;
      const max = Math.max(1, doc.scrollHeight - doc.clientHeight);
      setScrollPct(Math.min(100, Math.max(0, (window.scrollY / max) * 100)));
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [section]);

  const apiCall = useCallback(
    async <T,>(url: string, opts?: RequestInit): Promise<T> => {
      const headers = new Headers(opts?.headers);
      if (opts?.body && !headers.has("Content-Type")) {
        headers.set("Content-Type", "application/json");
      }
      if (authToken) {
        headers.set("Authorization", `Bearer ${authToken}`);
      }
      const res = await fetch(url, { ...opts, headers });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
      }
      return data as T;
    },
    [authToken]
  );

  const refreshAll = useCallback(async () => {
    try {
      setError("");
      const [dash, authStatus, rolesData] = await Promise.all([
        apiCall<DashboardSnapshot>("/api/dashboard"),
        apiCall<AuthState>("/api/auth/status"),
        apiCall<{ roles: RoleDefinition[] }>("/api/roles"),
      ]);
      setSnapshot(dash);
      setAuth(authStatus);
      setRoles(rolesData.roles);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [apiCall]);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  const handleRunReconciliation = async (rules?: Partial<RuleConfig>) => {
    try {
      setError("");
      await apiCall("/api/reconcile/run", {
        method: "POST",
        body: JSON.stringify(rules ? { config: rules } : {}),
      });
      const dash = await apiCall<DashboardSnapshot>("/api/dashboard");
      setSnapshot(dash);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleResolve = async (
    recordKey: string,
    status: "open" | "recovered" | "disputed" | "resolved",
    recoveredAmount: number,
    comment: string
  ) => {
    try {
      setError("");
      const res = await apiCall<{ snapshot: DashboardSnapshot }>(
        "/api/discrepancies/resolve",
        {
          method: "POST",
          body: JSON.stringify({
            record_key: recordKey,
            status,
            recovered_amount: recoveredAmount,
            comment,
          }),
        }
      );
      setSnapshot(res.snapshot);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const unreadAlerts = snapshot?.notifications.filter((n) => !n.read).length ?? 0;
  const activeItem = NAV_ITEMS.find((n) => n.id === section) ?? NAV_ITEMS[0];

  return (
    <div className="min-h-screen flex cd-cosmic-canvas text-[#F4F3EF]">
      {/* Celestial Scroll Progress Indicator */}
      <div
        className="fixed top-0 left-0 right-0 h-[2px] z-50 pointer-events-none no-print bg-[#080F1D]/40"
        aria-hidden="true"
      >
        <div
          className="h-full transition-[width] duration-150"
          style={{
            width: `${scrollPct}%`,
            background: "linear-gradient(90deg, #315D91 0%, #6550A0 50%, #C8A96B 100%)",
          }}
        />
      </div>

      {/* Desktop Midnight Glass Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 cd-glass-bar border-r no-print sticky top-0 h-screen">
        <div className="h-[68px] px-5 flex items-center gap-3 border-b border-[#252F3D]">
          <DynastyEmblem className="w-8 h-8 shrink-0" />
          <div className="min-w-0">
            <div className="cd-heading text-xl font-medium tracking-[0.04em] text-[#F4F3EF] leading-none truncate">
              MarginGuard
            </div>
            <div className="cd-micro text-[9px] text-[#C8A96B] mt-1 truncate">
              Cloud Dynasty
            </div>
          </div>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-0.5 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`relative w-full flex items-center justify-between px-3 py-2.5 text-[13px] cd-nav-font rounded-[10px] transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? "bg-[#101827] text-[#F4F3EF] font-medium"
                    : "text-[#929CAB] hover:bg-[#101827]/60 hover:text-[#D9E0E8]"
                }`}
              >
                {active && (
                  <span
                    className="absolute left-0 top-2 bottom-2 w-[2px] rounded-full"
                    style={{
                      background: "linear-gradient(180deg, #D9E0E8 0%, #C8A96B 100%)",
                    }}
                    aria-hidden="true"
                  />
                )}
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className={`w-4 h-4 shrink-0 ${active ? "text-[#C8A96B]" : "text-[#929CAB]"}`} />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === "notifications" && unreadAlerts > 0 ? (
                  <span className="tabular text-[11px] font-medium text-[#C8A96B]">
                    {unreadAlerts}
                  </span>
                ) : (
                  <span className="tabular text-[10px] text-[#5B6779]">{item.pillar}</span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="px-5 py-4 border-t border-[#252F3D] space-y-1">
          <div className="cd-micro text-[9px] text-[#D9E0E8] tracking-[0.18em]">
            Cloud Dynasty
          </div>
          <div className="text-[11px] text-[#929CAB] cd-display italic">
            Beyond Boundaries, Beyond Time.
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenu && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div className="fixed inset-0 bg-black/70 backdrop-blur-sm" onClick={() => setMobileMenu(false)} />
          <aside className="relative z-50 w-72 max-w-[82vw] bg-[#080F1D] h-full flex flex-col border-r border-[#252F3D]">
            <div className="h-[68px] px-5 flex items-center justify-between border-b border-[#252F3D]">
              <div className="flex items-center gap-2.5">
                <DynastyEmblem className="w-7 h-7" />
                <div>
                  <div className="cd-heading text-lg font-medium text-[#F4F3EF] leading-none">
                    MarginGuard
                  </div>
                  <div className="cd-micro text-[9px] text-[#C8A96B] mt-0.5">Cloud Dynasty</div>
                </div>
              </div>
              <button type="button" onClick={() => setMobileMenu(false)} aria-label="Close menu">
                <X className="w-5 h-5 text-[#AAB7C8]" />
              </button>
            </div>
            <nav className="flex-1 px-3 py-4 space-y-0.5 overflow-y-auto">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSection(item.id);
                      setMobileMenu(false);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2.5 text-[13px] cd-nav-font rounded-[10px] ${
                      active
                        ? "bg-[#101827] text-[#F4F3EF] font-medium border border-[#252F3D]"
                        : "text-[#929CAB] hover:text-[#D9E0E8]"
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className={`w-4 h-4 shrink-0 ${active ? "text-[#C8A96B]" : ""}`} />
                      <span>{item.label}</span>
                    </span>
                    <span className="tabular text-[10px] text-[#5B6779]">{item.pillar}</span>
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-[68px] cd-glass-bar border-b px-4 lg:px-7 flex items-center justify-between gap-4 no-print sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenu(true)}
              aria-label="Open menu"
              className="lg:hidden text-[#D9E0E8]"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <div className="cd-micro text-[10px] text-[#929CAB] truncate whitespace-nowrap">
                <span className="text-[#D9E0E8]">Cloud Dynasty</span>
                <span className="mx-2 text-[#C8A96B]" aria-hidden="true">·</span>
                <span>Pillar {activeItem.pillar}</span>
              </div>
              <div className="cd-nav-font text-sm font-medium text-[#F4F3EF] truncate whitespace-nowrap">
                MarginGuard / {activeItem.label}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <a
              href="/api/reports/latest.xlsx"
              className="hidden sm:inline-flex cd-btn-secondary px-3.5 py-2 text-[11px] cd-micro font-medium whitespace-nowrap shrink-0"
            >
              Export Excel
            </a>
            <button
              type="button"
              onClick={() => handleRunReconciliation()}
              className="cd-btn-primary px-4 py-2 text-[11px] cd-micro font-medium cursor-pointer whitespace-nowrap shrink-0"
            >
              Run Reconciliation
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-9 max-w-[1440px] w-full mx-auto">
          {error && (
            <div className="mb-6 px-4 py-3 bg-[#2A1015]/85 border border-[#F87171]/40 rounded-[12px] flex items-center justify-between gap-4 text-sm text-[#FECACA]">
              <span>{error}</span>
              <button
                type="button"
                onClick={() => setError("")}
                className="cd-micro text-[10px] underline cursor-pointer shrink-0 text-[#F4F3EF]"
              >
                Dismiss
              </button>
            </div>
          )}

          {loading || !snapshot ? (
            <div className="space-y-4">
              <div className="h-10 w-72 bg-[#101827] border border-[#252F3D] rounded-[10px] animate-pulse" />
              <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="h-24 bg-[#101827]/70 border border-[#252F3D] rounded-[14px] animate-pulse" />
                ))}
              </div>
              <div className="h-72 bg-[#101827]/70 border border-[#252F3D] rounded-[14px] animate-pulse" />
            </div>
          ) : (
            <div key={section} className="cd-reveal">
              {section === "overview" && (
                <OverviewView snapshot={snapshot} onNavigate={setSection} />
              )}
              {section === "reconciliation" && (
                <ReconciliationView
                  snapshot={snapshot}
                  onRunWithRules={handleRunReconciliation}
                  onResolve={handleResolve}
                />
              )}
              {section === "jobs" && (
                <JobsView
                  snapshot={snapshot}
                  apiCall={apiCall}
                  onSnapshot={setSnapshot}
                  onError={setError}
                />
              )}
              {section === "invoices" && (
                <InvoicesView
                  snapshot={snapshot}
                  apiCall={apiCall}
                  onSnapshot={setSnapshot}
                  onError={setError}
                />
              )}
              {section === "inventory" && (
                <InventoryView
                  snapshot={snapshot}
                  apiCall={apiCall}
                  onSnapshot={setSnapshot}
                  onError={setError}
                />
              )}
              {section === "procurement" && (
                <ProcurementView
                  snapshot={snapshot}
                  apiCall={apiCall}
                  onSnapshot={setSnapshot}
                  onError={setError}
                />
              )}
              {section === "intelligence" && (
                <IntelligenceView
                  snapshot={snapshot}
                  apiCall={apiCall}
                  onError={setError}
                />
              )}
              {section === "ai" && <AIAnalystView apiCall={apiCall} />}
              {section === "reports" && (
                <ReportsAndImportView
                  snapshot={snapshot}
                  apiCall={apiCall}
                  onSnapshot={setSnapshot}
                  onError={setError}
                />
              )}
              {section === "notifications" && (
                <NotificationsView
                  snapshot={snapshot}
                  apiCall={apiCall}
                  onSnapshot={setSnapshot}
                  onError={setError}
                />
              )}
              {section === "admin" && (
                <AdminView
                  snapshot={snapshot}
                  auth={auth}
                  authToken={authToken}
                  roles={roles}
                  apiCall={apiCall}
                  onSnapshot={setSnapshot}
                  onError={setError}
                  onAuthChange={(token, nextAuth) => {
                    setAuthToken(token);
                    setAuth(nextAuth);
                  }}
                />
              )}
            </div>
          )}

          <DynastyManifestoFooter />
        </main>
      </div>
    </div>
  );
}
