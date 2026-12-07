import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  AlertCircle,
  ArrowRight,
  CalendarPlus,
  CreditCard,
  History,
  Pencil,
  Trash2,
} from "lucide-react";
import type {
  CycleUnit,
  PaymentMethod,
  RenewalHistoryResponse,
  RenewalRecord,
  Subscription,
} from "@/api/types";
import {
  deleteRenewalRecord,
  listRenewalRecords,
  updateRenewalRecord,
} from "@/api/subscriptions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ErrorBanner } from "@/components/StateViews";
import { toast } from "@/components/ui/toast-store";
import {
  SUPPORTED_CURRENCIES,
  currencyLabel,
  formatCurrency,
} from "@/lib/currencies";
import { formatBillingDate } from "@/lib/due";
import { isNonAuthError, toastError } from "@/lib/utils";

interface RenewalHistoryTabProps {
  subscription: Subscription;
  paymentMethods: PaymentMethod[];
  locale: string;
  onRequestRenew?: (sub: Subscription) => void;
  onSubscriptionMutated?: (updated: Subscription) => void;
}

function formatDurationTag(
  count: number | null,
  unit: CycleUnit | null,
  t: (key: string, opts?: Record<string, unknown>) => string
): string | null {
  if (count == null || unit == null) return null;
  return `+${count} ${t(`subscriptions.cycle_units.${unit}`)}`;
}

// Inline edit and inline delete confirmation keep all interactions inside the
// existing z-40 Sheet, preventing nested @base-ui/react/dialog focus-trap contention.
// See ADR 2026-12-07-early-renewal-and-ledger.
export default function RenewalHistoryTab({
  subscription,
  paymentMethods,
  locale,
  onRequestRenew,
  onSubscriptionMutated,
}: RenewalHistoryTabProps) {
  const { t } = useTranslation();

  const [history, setHistory] = useState<RenewalHistoryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  // Inline edit state
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editPaidAt, setEditPaidAt] = useState("");
  const [editAmount, setEditAmount] = useState("");
  const [editCurrency, setEditCurrency] = useState("CNY");
  const [editPaymentMethodId, setEditPaymentMethodId] = useState<number | null>(
    null
  );
  const [editNotes, setEditNotes] = useState("");
  const [editError, setEditError] = useState("");
  const [editSaving, setEditSaving] = useState(false);

  // Inline delete confirm state
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [revertBillingDate, setRevertBillingDate] = useState(true);
  const [deleteError, setDeleteError] = useState("");
  const [deleteBusy, setDeleteBusy] = useState(false);

  const fetchHistory = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const data = await listRenewalRecords(subscription.id);
      setHistory(data);
    } catch (err) {
      setLoadError(true);
      if (isNonAuthError(err)) {
        toastError(err, t);
      }
    } finally {
      setLoading(false);
    }
  }, [subscription.id, t]);

  useEffect(() => {
    setEditingId(null);
    setDeletingId(null);
    void fetchHistory();
  }, [fetchHistory]);

  const startEdit = (record: RenewalRecord) => {
    setDeletingId(null);
    setDeleteError("");
    setEditingId(record.id);
    setEditPaidAt(record.paid_at);
    setEditAmount(String(record.amount));
    setEditCurrency(record.currency);
    setEditPaymentMethodId(record.payment_method_id);
    setEditNotes(record.notes ?? "");
    setEditError("");
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditError("");
  };

  const saveEdit = async (record: RenewalRecord) => {
    setEditError("");
    const amountNum = parseFloat(editAmount);
    if (Number.isNaN(amountNum) || amountNum < 0) {
      setEditError(t("renewals.amountInvalid"));
      return;
    }
    if (!editPaidAt) {
      setEditError(t("renewals.paidAtRequired"));
      return;
    }

    setEditSaving(true);
    try {
      await updateRenewalRecord(subscription.id, record.id, {
        paid_at: editPaidAt,
        amount: amountNum,
        currency: editCurrency,
        payment_method_id: editPaymentMethodId,
        notes: editNotes.trim() ? editNotes.trim() : null,
      });
      setEditingId(null);
      toast({ title: t("renewals.recordUpdated") });
      await fetchHistory();
    } catch (err: unknown) {
      const detail =
        (err as { response?: { data?: { detail?: string } } })?.response?.data
          ?.detail ?? "";
      setEditError(detail || t("renewals.updateFailed"));
    } finally {
      setEditSaving(false);
    }
  };

  const startDelete = (record: RenewalRecord) => {
    setEditingId(null);
    setEditError("");
    setDeletingId(record.id);
    setRevertBillingDate(record.can_revert_billing_date);
    setDeleteError("");
  };

  const confirmDelete = async (record: RenewalRecord) => {
    setDeleteError("");
    setDeleteBusy(true);
    try {
      const shouldRevert = record.can_revert_billing_date && revertBillingDate;
      const res = await deleteRenewalRecord(
        subscription.id,
        record.id,
        shouldRevert
      );
      setDeletingId(null);
      toast({
        title: res.reverted
          ? t("renewals.recordDeletedReverted")
          : t("renewals.recordDeleted"),
      });
      onSubscriptionMutated?.(res.subscription);
      await fetchHistory();
    } catch (err: unknown) {
      const detail =
        (err as { response?: { data?: { detail?: string } } })?.response?.data
          ?.detail ?? "";
      setDeleteError(detail || t("renewals.deleteFailed"));
    } finally {
      setDeleteBusy(false);
    }
  };

  const canRenew = subscription.status === "active" && Boolean(onRequestRenew);

  if (loading) {
    return (
      <div
        className="space-y-3"
        role="status"
        aria-live="polite"
        aria-label={t("renewals.loadingHistory")}
      >
        <div className="h-16 animate-pulse rounded-xl border border-border bg-muted/40" />
        <div className="h-24 animate-pulse rounded-xl border border-border bg-card/70" />
        <div className="h-24 animate-pulse rounded-xl border border-border bg-card/70" />
      </div>
    );
  }

  if (loadError) {
    return (
      <ErrorBanner
        title={t("errors.loadFailed")}
        retryLabel={t("errors.retry")}
        onRetry={() => void fetchHistory()}
      />
    );
  }

  const records = history?.records ?? [];
  const baseCurrency = history?.base_currency ?? "CNY";

  if (records.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-muted/25 px-5 py-10 text-center">
        <div className="flex size-10 items-center justify-center rounded-xl border border-border bg-card text-muted-foreground">
          <History className="size-5" aria-hidden="true" />
        </div>
        <p className="mt-3 text-sm font-semibold text-foreground">
          {t("renewals.emptyTitle")}
        </p>
        <p className="mt-1 max-w-xs text-xs leading-relaxed text-muted-foreground">
          {t("renewals.emptyDescription")}
        </p>
        {canRenew && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-4"
            onClick={() => onRequestRenew?.(subscription)}
          >
            <CalendarPlus className="size-3.5 text-primary" aria-hidden="true" />
            {t("renewals.recordFirstRenewal")}
          </Button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Cumulative summary strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-muted/35 px-4 py-3">
        <div className="space-y-0.5">
          <p className="text-xs text-muted-foreground">
            {t("renewals.summaryCount", { count: history?.total_count ?? 0 })}
          </p>
          <p className="font-heading text-base font-bold font-variant-numeric tabular-nums text-foreground">
            {t("renewals.summaryTotal", {
              amount: formatCurrency(
                history?.total_spent ?? 0,
                baseCurrency,
                locale
              ),
            })}
          </p>
        </div>
        {canRenew && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onRequestRenew?.(subscription)}
          >
            <CalendarPlus className="size-3.5 text-primary" aria-hidden="true" />
            {t("renewals.renewAction")}
          </Button>
        )}
      </div>

      {/* Records timeline */}
      <ul className="space-y-3" role="list">
        {records.map((rec) => {
          const isEditing = editingId === rec.id;
          const isDeleting = deletingId === rec.id;
          const durationTag = formatDurationTag(
            rec.period_count,
            rec.period_unit,
            t
          );
          const showConverted = rec.currency !== baseCurrency;

          return (
            <li
              key={rec.id}
              className="rounded-xl border border-border bg-card p-3.5 space-y-2.5"
            >
              {isEditing ? (
                <div className="space-y-3">
                  {editError && (
                    <div
                      role="alert"
                      className="flex items-start gap-2 rounded-lg border border-destructive-border bg-destructive-surface px-3 py-2 text-xs text-destructive"
                    >
                      <AlertCircle
                        className="mt-0.5 size-3.5 shrink-0"
                        aria-hidden="true"
                      />
                      <span>{editError}</span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <Label
                        htmlFor={`edit-paid-at-${rec.id}`}
                        className="text-xs text-text-secondary"
                      >
                        {t("renewals.paidAt")}
                      </Label>
                      <Input
                        id={`edit-paid-at-${rec.id}`}
                        type="date"
                        value={editPaidAt}
                        onChange={(e) => setEditPaidAt(e.target.value)}
                        className="tabular-nums"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label
                        htmlFor={`edit-amount-${rec.id}`}
                        className="text-xs text-text-secondary"
                      >
                        {t("renewals.amount")}
                      </Label>
                      <Input
                        id={`edit-amount-${rec.id}`}
                        type="number"
                        step="0.01"
                        min={0}
                        value={editAmount}
                        onChange={(e) => setEditAmount(e.target.value)}
                        className="tabular-nums"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <Label className="text-xs text-text-secondary">
                        {t("renewals.currency")}
                      </Label>
                      <Select
                        value={editCurrency}
                        onValueChange={(v) =>
                          setEditCurrency(v ?? rec.currency)
                        }
                      >
                        <SelectTrigger>
                          <SelectValue
                            label={currencyLabel(editCurrency, locale)}
                          />
                        </SelectTrigger>
                        <SelectContent>
                          {SUPPORTED_CURRENCIES.map((c) => (
                            <SelectItem key={c} value={c}>
                              {currencyLabel(c, locale)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs text-text-secondary">
                        {t("renewals.paymentMethod")}
                      </Label>
                      <Select
                        value={
                          editPaymentMethodId != null
                            ? String(editPaymentMethodId)
                            : "__none__"
                        }
                        onValueChange={(v) =>
                          setEditPaymentMethodId(
                            v === "__none__" ? null : Number(v)
                          )
                        }
                      >
                        <SelectTrigger>
                          <SelectValue
                            label={
                              editPaymentMethodId != null
                                ? paymentMethods.find(
                                    (p) => p.id === editPaymentMethodId
                                  )?.name ?? rec.payment_method_name ?? "—"
                                : t("subscriptionForm.none")
                            }
                          />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__none__">
                            {t("subscriptionForm.none")}
                          </SelectItem>
                          {paymentMethods.map((pm) => (
                            <SelectItem key={pm.id} value={String(pm.id)}>
                              {pm.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <Label
                      htmlFor={`edit-notes-${rec.id}`}
                      className="text-xs text-text-secondary"
                    >
                      {t("renewals.notes")}
                    </Label>
                    <Textarea
                      id={`edit-notes-${rec.id}`}
                      value={editNotes}
                      onChange={(e) => setEditNotes(e.target.value)}
                      rows={2}
                    />
                  </div>

                  <div className="flex justify-end gap-2 pt-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={editSaving}
                      onClick={cancelEdit}
                    >
                      {t("settings.cancel")}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      disabled={editSaving}
                      onClick={() => void saveEdit(rec)}
                    >
                      {editSaving
                        ? t("subscriptionForm.saving")
                        : t("renewals.saveRecord")}
                    </Button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-variant-numeric tabular-nums text-sm font-semibold text-foreground">
                        {formatBillingDate(rec.paid_at, locale)}
                      </span>
                      <Badge
                        variant={
                          rec.source === "manual" ? "secondary" : "outline"
                        }
                      >
                        {rec.source === "manual"
                          ? t("renewals.sourceManual")
                          : t("renewals.sourceAuto")}
                      </Badge>
                      {durationTag && (
                        <Badge variant="outline" className="tabular-nums">
                          {durationTag}
                        </Badge>
                      )}
                    </div>

                    <div className="shrink-0 text-right font-variant-numeric tabular-nums">
                      <p className="text-sm font-bold text-foreground">
                        {formatCurrency(rec.amount, rec.currency, locale)}
                      </p>
                      {showConverted && (
                        <p className="text-xs text-muted-foreground">
                          ≈{" "}
                          {formatCurrency(
                            rec.converted_amount,
                            baseCurrency,
                            locale
                          )}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-text-secondary">
                    <span className="inline-flex items-center gap-1 font-variant-numeric tabular-nums">
                      <span>
                        {rec.previous_billing_date
                          ? formatBillingDate(rec.previous_billing_date, locale)
                          : "—"}
                      </span>
                      <ArrowRight
                        className="size-3 text-muted-foreground"
                        aria-hidden="true"
                      />
                      <span className="font-medium text-foreground">
                        {formatBillingDate(rec.new_billing_date, locale)}
                      </span>
                    </span>
                    {rec.payment_method_name && (
                      <>
                        <span className="text-border-strong" aria-hidden="true">
                          ·
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <CreditCard
                            className="size-3 text-muted-foreground"
                            aria-hidden="true"
                          />
                          <span>{rec.payment_method_name}</span>
                        </span>
                      </>
                    )}
                  </div>

                  {rec.notes && rec.notes.trim() && (
                    <p className="rounded-lg bg-muted/45 px-2.5 py-1.5 text-xs leading-relaxed text-text-secondary whitespace-pre-wrap break-words">
                      {rec.notes.trim()}
                    </p>
                  )}

                  {isDeleting ? (
                    <div className="space-y-2.5 rounded-lg border border-destructive-border bg-destructive-surface p-3">
                      <p className="text-xs font-medium text-destructive">
                        {t("renewals.confirmDeletePrompt")}
                      </p>
                      {rec.can_revert_billing_date &&
                        rec.previous_billing_date && (
                          <label className="flex cursor-pointer items-start gap-2 text-xs text-foreground">
                            <input
                              type="checkbox"
                              checked={revertBillingDate}
                              onChange={(e) =>
                                setRevertBillingDate(e.target.checked)
                              }
                              className="mt-0.5 size-3.5 rounded border-border accent-primary"
                            />
                            <span>
                              {t("renewals.revertBillingDateOption", {
                                date: formatBillingDate(
                                  rec.previous_billing_date,
                                  locale
                                ),
                              })}
                            </span>
                          </label>
                        )}
                      {deleteError && (
                        <p
                          role="alert"
                          className="text-xs font-medium text-destructive"
                        >
                          {deleteError}
                        </p>
                      )}
                      <div className="flex justify-end gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={deleteBusy}
                          onClick={() => {
                            setDeletingId(null);
                            setDeleteError("");
                          }}
                        >
                          {t("settings.cancel")}
                        </Button>
                        <Button
                          type="button"
                          variant="destructive"
                          size="sm"
                          disabled={deleteBusy}
                          onClick={() => void confirmDelete(rec)}
                        >
                          {deleteBusy
                            ? t("renewals.deleting")
                            : t("renewals.confirmDelete")}
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-end gap-1 border-t border-border/70 pt-2">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => startEdit(rec)}
                      >
                        <Pencil className="size-3.5" aria-hidden="true" />
                        {t("subscriptions.edit")}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="text-muted-foreground hover:text-destructive"
                        onClick={() => startDelete(rec)}
                      >
                        <Trash2 className="size-3.5" aria-hidden="true" />
                        {t("subscriptions.delete")}
                      </Button>
                    </div>
                  )}
                </>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
