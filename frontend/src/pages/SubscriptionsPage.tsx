import { useState, useEffect, useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import {
  ArrowDown,
  ArrowUp,
  RefreshCw,
  LayoutGrid,
  List,
  Trash2,
  CheckCircle2,
  Search,
  X,
  Plus,
  CreditCard,
  CalendarPlus,
} from "lucide-react";
import {
  listSubscriptions,
  deleteSubscription,
  acknowledgeSubscription,
  unacknowledgeSubscription,
  createSubscription,
  updateSubscription,
  getStats,
} from "@/api/subscriptions";
import { listCategories as listCategoryEntities } from "@/api/categories";
import { getNotificationSettings } from "@/api/notifications";
import type {
  Category,
  Subscription,
  SubscriptionCreate,
  SubscriptionUpdate,
  CycleUnit,
} from "@/api/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import SubscriptionForm from "@/components/SubscriptionForm";
import SubscriptionCard from "@/components/SubscriptionCard";
import RenewSubscriptionDialog from "@/components/RenewSubscriptionDialog";
import ConfirmDialog from "@/components/ConfirmDialog";
import { EmptyState, ErrorBanner } from "@/components/StateViews";
import { toast } from "@/components/ui/toast-store";
import {
  formatBillingDate,
  formatDueLabel,
  formatNextBillingDate,
  isDueWithin,
  effectiveDaysFor,
} from "@/lib/due";
import { formatCurrency } from "@/lib/currencies";
import { cn, isNonAuthError, toastError } from "@/lib/utils";

type ViewMode = "table" | "card";

function getInitialViewMode(): ViewMode {
  try {
    const stored = sessionStorage.getItem("subscription-view-mode");
    if (stored === "card" || stored === "table") return stored;
  } catch {
    // sessionStorage unavailable
  }
  return "table";
}

const STATUSES = ["active", "cancelled", "trial"] as const;
const SORTABLE_FIELDS = ["name", "converted_price", "next_billing_date"] as const;
const SORT_STORAGE_KEY = "subscription-sort";

function getInitialSortState(): { field: string; order: string } {
  try {
    const raw = localStorage.getItem(SORT_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (
        parsed &&
        typeof parsed.field === "string" &&
        SORTABLE_FIELDS.includes(
          parsed.field as (typeof SORTABLE_FIELDS)[number]
        ) &&
        (parsed.order === "asc" || parsed.order === "desc")
      ) {
        return { field: parsed.field, order: parsed.order };
      }
    }
  } catch {
    // localStorage unavailable or invalid JSON
  }
  return { field: "", order: "asc" };
}

function SortableHeader({
  field,
  label,
  activeSort,
  order,
  align = "left",
  onSort,
}: {
  field: string;
  label: string;
  activeSort: string;
  order: string;
  align?: "left" | "right";
  onSort: (field: string) => void;
}) {
  const isActive = activeSort === field;
  return (
    <TableHead
      className={cn("select-none p-0", align === "right" && "text-right")}
      aria-sort={
        isActive ? (order === "asc" ? "ascending" : "descending") : undefined
      }
    >
      <button
        type="button"
        onClick={() => onSort(field)}
        className={cn(
          "flex h-10 w-full items-center gap-1 px-3 text-xs font-medium tracking-wide text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring",
          align === "right" ? "justify-end text-right" : "text-left",
          isActive && "text-foreground"
        )}
      >
        <span>{label}</span>
        {isActive &&
          (order === "asc" ? (
            <ArrowUp className="size-3.5 text-primary" aria-hidden="true" />
          ) : (
            <ArrowDown className="size-3.5 text-primary" aria-hidden="true" />
          ))}
      </button>
    </TableHead>
  );
}

export default function SubscriptionsPage() {
  const { t, i18n } = useTranslation();
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [filterCategory, setFilterCategory] = useState<number | null>(null);
  const [filterStatus, setFilterStatus] = useState<string>("");
  const [baseCurrency, setBaseCurrency] = useState<string>("CNY");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Subscription | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [sortBy, setSortBy] = useState<string>(
    () => getInitialSortState().field
  );
  const [sortOrder, setSortOrder] = useState<string>(
    () => getInitialSortState().order
  );
  const [viewMode, setViewMode] = useState<ViewMode>(getInitialViewMode);
  const [reminderDays, setReminderDays] = useState<number>(3);
  const [deleteTarget, setDeleteTarget] = useState<Subscription | null>(null);
  const [renewingTarget, setRenewingTarget] = useState<Subscription | null>(
    null
  );

  const handleViewModeChange = useCallback((mode: ViewMode) => {
    setViewMode(mode);
    try {
      sessionStorage.setItem("subscription-view-mode", mode);
    } catch {
      // sessionStorage unavailable
    }
  }, []);

  const fetchCategories = useCallback(async () => {
    try {
      const data = await listCategoryEntities();
      setCategories(data);
    } catch (err) {
      if (isNonAuthError(err)) {
        toastError(err, t);
      }
    }
  }, [t]);

  useEffect(() => {
    fetchCategories();
    getNotificationSettings()
      .then((s) => setReminderDays(s.reminder_days))
      .catch((err) => {
        if (isNonAuthError(err)) {
          toastError(err, t);
        }
      });
  }, [fetchCategories, t]);

  const fetchSubscriptions = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const params: Record<string, string | number> = {};
      if (filterCategory != null) params.category = filterCategory;
      if (filterStatus) params.status = filterStatus;
      if (sortBy) {
        params.sort_by = sortBy;
        params.sort_order = sortOrder;
      }
      const [data, stats] = await Promise.all([
        listSubscriptions(params),
        getStats(),
      ]);
      setSubscriptions(data);
      setBaseCurrency(stats.base_currency);
    } catch (err) {
      setLoadError(true);
      if (isNonAuthError(err)) {
        toastError(err, t);
      }
    } finally {
      setLoading(false);
    }
  }, [filterCategory, filterStatus, sortBy, sortOrder, t]);

  useEffect(() => {
    fetchSubscriptions();
  }, [fetchSubscriptions]);

  const reload = useCallback(() => {
    fetchSubscriptions();
    fetchCategories();
  }, [fetchSubscriptions, fetchCategories]);

  const handleCreate = async (data: SubscriptionCreate) => {
    await createSubscription(data);
    setFormOpen(false);
    reload();
  };

  const handleUpdate = async (data: SubscriptionCreate) => {
    if (!editing) return;
    await updateSubscription(editing.id, data as SubscriptionUpdate);
    setEditing(null);
    setFormOpen(false);
    reload();
  };

  const handleOpenRenew = (sub: Subscription) => {
    setFormOpen(false);
    setEditing(null);
    setRenewingTarget(sub);
  };

  const handleRenewed = (updated: Subscription) => {
    setSubscriptions((prev) =>
      prev.map((s) => (s.id === updated.id ? updated : s))
    );
    toast({
      title: t("renewals.renewedTitle"),
      message: t("renewals.renewedMessage", {
        date: formatBillingDate(updated.next_billing_date, i18n.language),
      }),
    });
    reload();
  };

  const handleSubscriptionMutated = (updated: Subscription) => {
    setSubscriptions((prev) =>
      prev.map((s) => (s.id === updated.id ? updated : s))
    );
    setEditing((prev) => (prev && prev.id === updated.id ? updated : prev));
  };

  const handleDelete = async (id: number) => {
    await deleteSubscription(id);
    reload();
  };

  const handleAcknowledge = async (id: number) => {
    try {
      const updated = await acknowledgeSubscription(id);
      setSubscriptions((prev) =>
        prev.map((s) =>
          s.id === id
            ? {
                ...s,
                acknowledged_billing_date: updated.acknowledged_billing_date,
                next_billing_date: updated.next_billing_date,
              }
            : s
        )
      );
      toast({
        title: t("dashboard.acknowledgedTitle"),
        message: t("dashboard.acknowledgedMessage"),
        action: {
          label: t("dashboard.acknowledgedAction"),
          onClick: () => void handleUndoAcknowledge(id),
        },
      });
    } catch (err) {
      if (isNonAuthError(err)) {
        toastError(err, t);
      }
    }
  };

  const handleUndoAcknowledge = async (id: number) => {
    try {
      await unacknowledgeSubscription(id);
      setSubscriptions((prev) =>
        prev.map((s) =>
          s.id === id ? { ...s, acknowledged_billing_date: null } : s
        )
      );
      toast({ title: t("dashboard.undoneTitle") });
    } catch (err) {
      if (isNonAuthError(err)) {
        toastError(err, t);
      }
    }
  };

  const isDueSoon = (sub: Subscription) =>
    isDueWithin(sub.next_billing_date, effectiveDaysFor(sub, reminderDays));

  const formatCycle = (cycle_count: number, cycle_unit: CycleUnit) => {
    if (cycle_count === 1) {
      return t(`subscriptions.cycle_single.${cycle_unit}`);
    }
    return t(`subscriptions.cycle_multi`, {
      count: cycle_count,
      unit: t(`subscriptions.cycle_units.${cycle_unit}`),
    });
  };

  const persistSort = (field: string, order: string) => {
    try {
      if (field) {
        localStorage.setItem(
          SORT_STORAGE_KEY,
          JSON.stringify({ field, order })
        );
      } else {
        localStorage.removeItem(SORT_STORAGE_KEY);
      }
    } catch {
      // localStorage unavailable
    }
  };

  const handleSort = (field: string) => {
    let newSortBy: string;
    let newSortOrder: string;
    if (sortBy === field) {
      newSortBy = sortBy;
      newSortOrder = sortOrder === "asc" ? "desc" : "asc";
    } else {
      newSortBy = field;
      newSortOrder = "asc";
    }
    setSortBy(newSortBy);
    setSortOrder(newSortOrder);
    persistSort(newSortBy, newSortOrder);
  };

  const handleSortSelectChange = (value: string | null) => {
    if (!value || value === "__default__") {
      setSortBy("");
      setSortOrder("asc");
      persistSort("", "asc");
      return;
    }
    const nextOrder = value === "converted_price" ? "desc" : "asc";
    setSortBy(value);
    setSortOrder(nextOrder);
    persistSort(value, nextOrder);
  };

  const handleToggleSortOrder = () => {
    if (!sortBy) return;
    const nextOrder = sortOrder === "asc" ? "desc" : "asc";
    setSortOrder(nextOrder);
    persistSort(sortBy, nextOrder);
  };

  const sortFieldLabels: Record<string, string> = {
    next_billing_date: t("subscriptions.sortNextBilling"),
    converted_price: t("subscriptions.sortPrice"),
    name: t("subscriptions.sortName"),
  };

  const hasActiveFilters =
    filterCategory != null || filterStatus !== "" || searchQuery.trim() !== "";

  const resetFilters = () => {
    setSearchQuery("");
    setFilterCategory(null);
    setFilterStatus("");
  };

  const visibleSubscriptions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return subscriptions;
    return subscriptions.filter((sub) => {
      const haystacks = [
        sub.name,
        sub.category?.name ?? "",
        sub.payment_method?.name ?? "",
        sub.notes ?? "",
      ];
      return haystacks.some((h) => h.toLowerCase().includes(q));
    });
  }, [subscriptions, searchQuery]);

  const showToolbar = !loadError && (subscriptions.length > 0 || hasActiveFilters);

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-baseline gap-2.5">
            <h1 className="font-heading text-2xl font-bold leading-tight tracking-[-0.02em] text-foreground">
              {t("subscriptions.title")}
            </h1>
            {!loading && !loadError && visibleSubscriptions.length > 0 && (
              <span className="font-variant-numeric tabular-nums text-sm text-muted-foreground">
                {t("subscriptions.countSummary", {
                  count: visibleSubscriptions.length,
                })}
              </span>
            )}
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("subscriptions.subtitle")}
          </p>
        </div>
        <Button
          onClick={() => {
            setEditing(null);
            setFormOpen(true);
          }}
          className="self-start sm:self-auto"
        >
          <Plus className="size-4" aria-hidden="true" />
          {t("subscriptions.addSubscription")}
        </Button>
      </header>

      {showToolbar && (
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="relative flex-1 sm:max-w-xs">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t("subscriptions.searchPlaceholder")}
              aria-label={t("subscriptions.searchPlaceholder")}
              className="pl-9 pr-8 bg-card"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label={t("subscriptions.resetFilters")}
                className="absolute top-1/2 right-2 inline-flex size-6 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Select
              value={filterCategory != null ? String(filterCategory) : "__all__"}
              onValueChange={(v) =>
                setFilterCategory(v === "__all__" ? null : Number(v))
              }
            >
              <SelectTrigger className="w-[152px] bg-card">
                <SelectValue
                  label={
                    filterCategory != null
                      ? categories.find((c) => c.id === filterCategory)?.name
                      : t("subscriptions.allCategories")
                  }
                  placeholder={t("subscriptions.allCategories")}
                />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">
                  {t("subscriptions.allCategories")}
                </SelectItem>
                {categories.map((cat) => (
                  <SelectItem key={cat.id} value={String(cat.id)}>
                    {cat.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={filterStatus || "__all__"}
              onValueChange={(v) =>
                setFilterStatus(v === "__all__" ? "" : (v ?? ""))
              }
            >
              <SelectTrigger className="w-[140px] bg-card">
                <SelectValue
                  label={
                    filterStatus
                      ? t(`subscriptions.statuses.${filterStatus}`)
                      : t("subscriptions.allStatuses")
                  }
                  placeholder={t("subscriptions.allStatuses")}
                />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">
                  {t("subscriptions.allStatuses")}
                </SelectItem>
                {STATUSES.map((s) => (
                  <SelectItem key={s} value={s}>
                    {t(`subscriptions.statuses.${s}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {viewMode === "card" && (
              <div className="flex items-center gap-1.5">
                <Select
                  value={sortBy || "__default__"}
                  onValueChange={handleSortSelectChange}
                >
                  <SelectTrigger
                    className="w-[146px] bg-card"
                    aria-label={t("subscriptions.sortBy")}
                  >
                    <SelectValue
                      label={
                        sortBy
                          ? sortFieldLabels[sortBy]
                          : t("subscriptions.sortDefault")
                      }
                      placeholder={t("subscriptions.sortDefault")}
                    />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__default__">
                      {t("subscriptions.sortDefault")}
                    </SelectItem>
                    <SelectItem value="next_billing_date">
                      {t("subscriptions.sortNextBilling")}
                    </SelectItem>
                    <SelectItem value="converted_price">
                      {t("subscriptions.sortPrice")}
                    </SelectItem>
                    <SelectItem value="name">
                      {t("subscriptions.sortName")}
                    </SelectItem>
                  </SelectContent>
                </Select>
                {sortBy && (
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="bg-card text-text-secondary hover:text-foreground"
                    onClick={handleToggleSortOrder}
                    aria-label={`${t("subscriptions.toggleSortOrder")} (${
                      sortOrder === "asc"
                        ? t("subscriptions.sortOrderAsc")
                        : t("subscriptions.sortOrderDesc")
                    })`}
                    title={
                      sortOrder === "asc"
                        ? t("subscriptions.sortOrderAsc")
                        : t("subscriptions.sortOrderDesc")
                    }
                  >
                    {sortOrder === "asc" ? (
                      <ArrowUp className="size-4 text-primary" aria-hidden="true" />
                    ) : (
                      <ArrowDown className="size-4 text-primary" aria-hidden="true" />
                    )}
                  </Button>
                )}
              </div>
            )}

            {/* Segmented table / card switcher */}
            <div
              role="group"
              aria-label={t("subscriptions.viewTable")}
              className="ml-auto inline-flex items-center rounded-lg border border-border bg-muted/60 p-0.5 sm:ml-0"
            >
              <button
                type="button"
                onClick={() => handleViewModeChange("table")}
                aria-pressed={viewMode === "table"}
                aria-label={t("subscriptions.viewTable")}
                className={cn(
                  "inline-flex size-8 items-center justify-center rounded-md transition-[color,background-color] duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
                  viewMode === "table"
                    ? "bg-card text-foreground shadow-ledger-sm"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <List className="size-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => handleViewModeChange("card")}
                aria-pressed={viewMode === "card"}
                aria-label={t("subscriptions.viewCard")}
                className={cn(
                  "inline-flex size-8 items-center justify-center rounded-md transition-[color,background-color] duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
                  viewMode === "card"
                    ? "bg-card text-foreground shadow-ledger-sm"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <LayoutGrid className="size-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      )}

      {loading ? (
        viewMode === "card" ? (
          <div
            className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3"
            role="status"
            aria-live="polite"
            aria-label={t("subscriptions.loading")}
          >
            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="flex flex-col rounded-xl border border-border bg-card animate-pulse"
              >
                <div className="flex items-center gap-3 px-5 pt-5 pb-4">
                  <div className="size-10 shrink-0 rounded-lg bg-muted" />
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="h-3.5 w-2/3 rounded bg-muted" />
                    <div className="h-3 w-1/2 rounded bg-muted/70" />
                  </div>
                </div>
                <div className="px-5 pb-4">
                  <div className="h-6 w-28 rounded bg-muted" />
                </div>
                <div className="flex min-h-[56px] items-center justify-between border-t border-border/70 px-5 py-3">
                  <div className="space-y-1.5">
                    <div className="h-3 w-28 rounded bg-muted" />
                    <div className="h-3 w-16 rounded bg-muted/70" />
                  </div>
                  <div className="h-8 w-16 rounded-lg bg-muted" />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div
            className="space-y-2.5"
            role="status"
            aria-live="polite"
            aria-label={t("subscriptions.loading")}
          >
            {Array.from({ length: 5 }).map((_, i) => (
              <div
                key={i}
                className="h-14 rounded-xl border border-border bg-card/70 animate-pulse"
              />
            ))}
          </div>
        )
      ) : loadError ? (
        <ErrorBanner
          title={t("errors.loadFailed")}
          retryLabel={t("errors.retry")}
          onRetry={() => void fetchSubscriptions()}
        />
      ) : visibleSubscriptions.length === 0 ? (
        hasActiveFilters ? (
          <EmptyState
            icon={<Search className="size-6" />}
            title={t("subscriptions.noMatchTitle")}
            description={t("subscriptions.noMatchHint")}
            action={
              <Button variant="outline" onClick={resetFilters}>
                {t("subscriptions.resetFilters")}
              </Button>
            }
          />
        ) : (
          <EmptyState
            icon={<CreditCard className="size-6" />}
            title={t("subscriptions.noSubscriptions")}
            description={t("subscriptions.noSubscriptionsHint")}
            action={
              <Button
                onClick={() => {
                  setEditing(null);
                  setFormOpen(true);
                }}
              >
                <Plus className="size-4" aria-hidden="true" />
                {t("subscriptions.addSubscription")}
              </Button>
            }
          />
        )
      ) : viewMode === "card" ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {visibleSubscriptions.map((sub) => (
            <SubscriptionCard
              key={sub.id}
              subscription={sub}
              baseCurrency={baseCurrency}
              locale={i18n.language}
              onEdit={(s) => {
                setEditing(s);
                setFormOpen(true);
              }}
              onDelete={(target) => setDeleteTarget(target)}
              onAcknowledge={handleAcknowledge}
              onRenew={handleOpenRenew}
              isDueSoon={isDueSoon}
              formatCycle={formatCycle}
            />
          ))}
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/35 hover:bg-muted/35">
                <SortableHeader
                  field="name"
                  label={t("subscriptions.name")}
                  activeSort={sortBy}
                  order={sortOrder}
                  onSort={handleSort}
                />
                <SortableHeader
                  field="converted_price"
                  label={t("subscriptions.price")}
                  activeSort={sortBy}
                  order={sortOrder}
                  align="right"
                  onSort={handleSort}
                />
                <TableHead>{t("subscriptions.category")}</TableHead>
                <TableHead>{t("subscriptions.status")}</TableHead>
                <SortableHeader
                  field="next_billing_date"
                  label={t("subscriptions.nextBilling")}
                  activeSort={sortBy}
                  order={sortOrder}
                  onSort={handleSort}
                />
                <TableHead className="text-right">
                  {t("subscriptions.actions")}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visibleSubscriptions.map((sub) => {
                const dueSoon = isDueSoon(sub);
                const acknowledged =
                  sub.acknowledged_billing_date != null &&
                  sub.acknowledged_billing_date === sub.next_billing_date;
                return (
                  <TableRow key={sub.id}>
                    <TableCell className="font-medium">
                      <div className="flex items-center gap-2.5">
                        <Avatar className="size-8 shrink-0 rounded-lg after:rounded-lg">
                          <AvatarImage
                            src={sub.logo_url ?? undefined}
                            alt={sub.name}
                            className="rounded-lg object-contain"
                          />
                          <AvatarFallback className="rounded-lg bg-muted text-xs font-semibold text-text-secondary">
                            {sub.name.charAt(0).toUpperCase()}
                          </AvatarFallback>
                        </Avatar>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              className="max-w-[190px] truncate text-foreground"
                              title={sub.name}
                            >
                              {sub.name}
                            </span>
                            {dueSoon && (
                              <Badge
                                variant={acknowledged ? "success" : "pending"}
                              >
                                {acknowledged
                                  ? t("subscriptions.acknowledged")
                                  : formatDueLabel(sub.next_billing_date, t)}
                              </Badge>
                            )}
                          </div>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="text-right font-variant-numeric tabular-nums">
                      <div className="flex items-baseline justify-end gap-1">
                        <span className="font-semibold text-foreground">
                          {formatCurrency(sub.price, sub.currency, i18n.language)}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          / {formatCycle(sub.cycle_count, sub.cycle_unit)}
                        </span>
                      </div>
                      {sub.converted_price != null &&
                        sub.currency !== baseCurrency && (
                          <div className="text-xs text-muted-foreground">
                            ~
                            {new Intl.NumberFormat(i18n.language, {
                              style: "currency",
                              currency: baseCurrency,
                            }).format(sub.converted_price)}
                          </div>
                        )}
                    </TableCell>
                    <TableCell>
                      <div className="text-sm text-foreground">
                        {sub.category?.name ?? "—"}
                      </div>
                      {sub.payment_method?.name && (
                        <div className="text-xs text-muted-foreground">
                          {sub.payment_method.name}
                        </div>
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          sub.status === "active"
                            ? "default"
                            : sub.status === "trial"
                              ? "warning"
                              : "outline"
                        }
                      >
                        {t(`subscriptions.statuses.${sub.status}`)}
                      </Badge>
                    </TableCell>
                    <TableCell className="font-variant-numeric tabular-nums text-text-secondary">
                      <div className="flex items-center gap-2">
                        <span>
                          {formatNextBillingDate(
                            sub.next_billing_date,
                            i18n.language,
                            t
                          )}
                        </span>
                        <span
                          title={
                            sub.auto_renew
                              ? t("subscriptions.auto_renew_enabled")
                              : t("subscriptions.auto_renew_disabled")
                          }
                          aria-label={
                            sub.auto_renew
                              ? t("subscriptions.auto_renew_enabled")
                              : t("subscriptions.auto_renew_disabled")
                          }
                          role="img"
                          className="inline-flex shrink-0 items-center"
                        >
                          <RefreshCw
                            className={cn(
                              "size-3.5",
                              sub.auto_renew
                                ? "text-primary"
                                : "text-muted-foreground/50"
                            )}
                          />
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1.5">
                        {sub.status === "active" && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleOpenRenew(sub)}
                          >
                            <CalendarPlus
                              className="size-3.5 text-primary"
                              aria-hidden="true"
                            />
                            {t("renewals.renewAction")}
                          </Button>
                        )}
                        {dueSoon && !acknowledged && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleAcknowledge(sub.id)}
                          >
                            <CheckCircle2
                              className="size-3.5 text-primary"
                              aria-hidden="true"
                            />
                            {t("subscriptions.acknowledge")}
                          </Button>
                        )}
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setEditing(sub);
                            setFormOpen(true);
                          }}
                        >
                          {t("subscriptions.edit")}
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          className="text-muted-foreground hover:text-destructive"
                          onClick={() => setDeleteTarget(sub)}
                          aria-label={t("subscriptions.delete")}
                        >
                          <Trash2 className="size-4" aria-hidden="true" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      <SubscriptionForm
        key={editing?.id ?? "create"}
        open={formOpen}
        onOpenChange={(open) => {
          setFormOpen(open);
          if (!open) setEditing(null);
        }}
        subscription={editing}
        onSubmit={editing ? handleUpdate : handleCreate}
        onRequestRenew={handleOpenRenew}
        onSubscriptionMutated={handleSubscriptionMutated}
      />

      <RenewSubscriptionDialog
        open={renewingTarget !== null}
        onOpenChange={(open) => {
          if (!open) setRenewingTarget(null);
        }}
        subscription={renewingTarget}
        onRenewed={(res) => handleRenewed(res.subscription)}
      />

      <ConfirmDialog
        open={deleteTarget != null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title={t("subscriptions.confirmDeleteTitle")}
        message={t("subscriptions.confirmDeleteMessage", {
          name: deleteTarget?.name ?? "",
        })}
        confirmLabel={t("subscriptions.confirmDeleteConfirm")}
        cancelLabel={t("subscriptions.confirmDeleteCancel")}
        destructive
        onConfirm={async () => {
          if (deleteTarget) {
            await handleDelete(deleteTarget.id);
            setDeleteTarget(null);
          }
        }}
      />
    </div>
  );
}
