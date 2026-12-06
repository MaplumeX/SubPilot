import { useState, useEffect } from "react";
import { Routes, Route, Navigate, Link, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/auth-hook";
import { cn, isNonAuthError, toastError } from "@/lib/utils";
import { getNotificationSettings } from "@/api/notifications";
import DashboardPage from "@/pages/DashboardPage";
import SubscriptionsPage from "@/pages/SubscriptionsPage";
import SettingsPage from "@/pages/SettingsPage";
import StatisticsPage from "@/pages/StatisticsPage";
import CalendarPage from "@/pages/CalendarPage";
import SubscriptionForm from "@/components/SubscriptionForm";
import ThemeToggle from "@/components/theme-toggle";
import { Toaster } from "@/components/ui/toaster";
import { Logo } from "@/components/Logo";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Menu,
  Plus,
  LayoutDashboard,
  CreditCard,
  CalendarDays,
  BarChart3,
  Settings,
  LogOut,
  Keyboard,
} from "lucide-react";
import { createSubscription } from "@/api/subscriptions";
import type { SubscriptionCreate } from "@/api/types";
import { useKeyboardShortcuts } from "@/lib/use-keyboard-shortcuts";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";

const NAV_ITEMS = [
  {
    to: "/",
    labelKey: "layout.dashboard",
    icon: LayoutDashboard,
    match: (p: string) => p === "/",
  },
  {
    to: "/subscriptions",
    labelKey: "layout.subscriptions",
    icon: CreditCard,
    match: (p: string) => p.startsWith("/subscriptions"),
  },
  {
    to: "/calendar",
    labelKey: "layout.calendar",
    icon: CalendarDays,
    match: (p: string) => p.startsWith("/calendar"),
  },
  {
    to: "/statistics",
    labelKey: "layout.statistics",
    icon: BarChart3,
    match: (p: string) => p.startsWith("/statistics"),
  },
  {
    to: "/settings",
    labelKey: "layout.settings",
    icon: Settings,
    match: (p: string) => p.startsWith("/settings"),
  },
] as const;

export default function AppLayout() {
  const { t } = useTranslation();
  const { user, logout } = useAuth();
  const location = useLocation();
  const [formOpen, setFormOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [reminderDays, setReminderDays] = useState<number>(3);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const { helpOpen, setHelpOpen, shortcuts, t: tSc } = useKeyboardShortcuts(() =>
    setFormOpen(true)
  );

  useEffect(() => {
    getNotificationSettings()
      .then((s) => setReminderDays(s.reminder_days))
      .catch((err) => {
        // 401 handled by interceptor; default reminderDays stays at 3.
        if (isNonAuthError(err)) {
          toastError(err, t);
        }
      });
  }, [t]);

  const handleLogout = () => {
    logout();
    window.location.assign("/login");
  };

  const handleCreate = async (data: SubscriptionCreate) => {
    await createSubscription(data);
    setFormOpen(false);
    setRefreshNonce((n) => n + 1);
  };

  const mainId = "main-content";

  const renderNavLinks = (onNavigate?: () => void) => (
    <nav className="flex flex-col gap-1" aria-label="Primary">
      {NAV_ITEMS.map(({ to, labelKey, icon: Icon, match }) => {
        const active = match(location.pathname);
        return (
          <Link
            key={to}
            to={to}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex h-9 items-center gap-2.5 rounded-lg border px-3 text-sm transition-[color,background-color,border-color] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
              active
                ? "border-border bg-card font-semibold text-foreground shadow-ledger-sm dark:bg-sidebar-accent"
                : "border-transparent text-text-secondary hover:bg-sidebar-accent/80 hover:text-foreground"
            )}
          >
            <Icon
              className={cn(
                "size-4 shrink-0",
                active ? "text-primary" : "text-muted-foreground"
              )}
              aria-hidden="true"
            />
            <span className="truncate">{t(labelKey)}</span>
          </Link>
        );
      })}
    </nav>
  );

  return (
    /* Fixed 232px desktop sidebar + fluid bounded main shell; collapses to top bar + Sheet below 1024px.
       See ADR 2026-12-06-twilight-indigo-design-system. */
    <div className="flex min-h-dvh flex-col bg-background lg:flex-row">
      <a
        href={`#${mainId}`}
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:rounded-lg focus:border focus:border-border focus:bg-popover focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-popover-foreground focus:shadow-ledger-md"
      >
        {t("layout.skipToContent")}
      </a>

      {/* Desktop fixed left sidebar (>= 1024px) */}
      <aside className="hidden lg:sticky lg:top-0 lg:flex lg:h-dvh lg:w-[232px] lg:shrink-0 lg:flex-col lg:border-r lg:border-sidebar-border lg:bg-sidebar">
        <div className="flex h-16 items-center gap-2.5 px-5">
          <Link
            to="/"
            className="flex items-center gap-2.5 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <Logo />
            <span className="font-heading text-base font-bold tracking-[-0.02em] text-sidebar-foreground">
              {t("layout.appName")}
            </span>
          </Link>
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-3 py-2">
          {renderNavLinks()}

          <div className="px-0.5">
            <Button
              type="button"
              variant="outline"
              size="default"
              onClick={() => setFormOpen(true)}
              className="w-full justify-between bg-card/70 px-3 text-foreground hover:bg-card"
            >
              <span className="flex items-center gap-2">
                <Plus className="size-4 text-primary" aria-hidden="true" />
                <span>{t("layout.quickAdd")}</span>
              </span>
              <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 text-xs font-medium tabular-nums text-muted-foreground">
                N
              </kbd>
            </Button>
          </div>
        </div>

        <div className="border-t border-sidebar-border p-3 space-y-1">
          <ThemeToggle align="start" side="top" showLabel />
          <button
            type="button"
            onClick={() => setHelpOpen(true)}
            className="flex h-9 w-full items-center justify-between rounded-lg px-2.5 text-sm text-text-secondary transition-[color,background-color] duration-150 hover:bg-sidebar-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <span className="flex items-center gap-2">
              <Keyboard className="size-4 shrink-0" aria-hidden="true" />
              <span>{t("layout.shortcuts")}</span>
            </span>
            <kbd className="rounded border border-border bg-background px-1.5 py-0.5 text-xs font-medium tabular-nums text-muted-foreground">
              ?
            </kbd>
          </button>

          <div className="mt-2 flex items-center justify-between gap-2 border-t border-sidebar-border pt-2.5 px-2">
            <span
              className="min-w-0 truncate text-xs text-muted-foreground"
              title={user?.email}
            >
              {user?.email}
            </span>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-[color,background-color] duration-150 hover:bg-sidebar-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              aria-label={t("layout.signOut")}
              title={t("layout.signOut")}
            >
              <LogOut className="size-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile top bar (< 1024px) */}
      <header className="sticky top-0 z-10 flex h-14 items-center justify-between gap-3 border-b border-sidebar-border bg-sidebar px-4 lg:hidden">
        <div className="flex items-center gap-2.5">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={() => setMobileNavOpen(true)}
            aria-label={t("layout.menu")}
          >
            <Menu className="size-5" aria-hidden="true" />
          </Button>
          <Link to="/" className="flex items-center gap-2">
            <Logo className="size-7" />
            <span className="font-heading text-base font-bold tracking-[-0.02em] text-foreground">
              {t("layout.appName")}
            </span>
          </Link>
        </div>

        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            onClick={() => setFormOpen(true)}
            aria-label={t("layout.quickAdd")}
          >
            <Plus className="size-4 text-primary" aria-hidden="true" />
          </Button>
          <ThemeToggle />
        </div>
      </header>

      {/* Mobile navigation drawer */}
      <Sheet open={mobileNavOpen} onOpenChange={setMobileNavOpen}>
        <SheetContent side="left" className="bg-sidebar p-0">
          <SheetHeader className="border-sidebar-border px-5 py-4">
            <SheetTitle className="flex items-center gap-2.5">
              <Logo className="size-7" />
              <span>{t("layout.appName")}</span>
            </SheetTitle>
          </SheetHeader>
          <div className="flex min-h-0 flex-1 flex-col justify-between overflow-y-auto p-3">
            {renderNavLinks(() => setMobileNavOpen(false))}
            <div className="mt-6 space-y-2 border-t border-sidebar-border pt-3">
              {user?.email && (
                <p className="truncate px-2.5 text-xs text-muted-foreground">
                  {user.email}
                </p>
              )}
              <button
                type="button"
                onClick={handleLogout}
                className="flex h-9 w-full items-center gap-2 rounded-lg px-2.5 text-sm text-text-secondary transition-[color,background-color] duration-150 hover:bg-sidebar-accent hover:text-foreground"
              >
                <LogOut className="size-4" aria-hidden="true" />
                <span>{t("layout.signOut")}</span>
              </button>
            </div>
          </div>
        </SheetContent>
      </Sheet>

      {/* Fluid bounded main canvas */}
      <main
        id={mainId}
        className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-10 lg:py-8"
        tabIndex={-1}
      >
        <div className="mx-auto w-full max-w-6xl">
          <Routes>
            <Route
              path="/"
              element={
                <DashboardPage
                  key={`dashboard-${refreshNonce}`}
                  onAddSubscription={() => setFormOpen(true)}
                  reminderDays={reminderDays}
                />
              }
            />
            <Route
              path="/subscriptions"
              element={<SubscriptionsPage key={`subs-${refreshNonce}`} />}
            />
            <Route
              path="/calendar"
              element={
                <CalendarPage
                  key={`cal-${refreshNonce}`}
                  reminderDays={reminderDays}
                />
              }
            />
            <Route
              path="/statistics"
              element={
                <StatisticsPage
                  key={`stats-${refreshNonce}`}
                  onAddSubscription={() => setFormOpen(true)}
                />
              }
            />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </div>
      </main>

      <SubscriptionForm
        key="app-create"
        open={formOpen}
        onOpenChange={setFormOpen}
        onSubmit={handleCreate}
      />
      <Toaster />
      <Dialog open={helpOpen} onOpenChange={setHelpOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{tSc("shortcuts.title")}</DialogTitle>
            <DialogDescription>
              <span className="sr-only">{tSc("shortcuts.title")}</span>
            </DialogDescription>
          </DialogHeader>
          <ul className="space-y-2">
            {shortcuts.map((s) => (
              <li
                key={s.keys}
                className="flex items-center justify-between gap-4 border-b border-border/60 pb-2 last:border-b-0 last:pb-0"
              >
                <span className="text-sm text-text-secondary">
                  {tSc(s.description)}
                </span>
                <kbd className="rounded-md border border-border bg-muted px-2 py-0.5 text-xs font-medium tabular-nums text-foreground">
                  {s.keys}
                </kbd>
              </li>
            ))}
          </ul>
        </DialogContent>
      </Dialog>
    </div>
  );
}
