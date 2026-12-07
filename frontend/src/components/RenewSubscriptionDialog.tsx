import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { AlertCircle, ArrowRight, CalendarPlus, Info } from "lucide-react";
import type {
  CycleUnit,
  PaymentMethod,
  RenewalAnchor,
  RenewalCreate,
  RenewalMode,
  RenewSubscriptionResponse,
  Subscription,
} from "@/api/types";
import { renewSubscription } from "@/api/subscriptions";
import { listPaymentMethods } from "@/api/payment_methods";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { SUPPORTED_CURRENCIES, currencyLabel } from "@/lib/currencies";
import { toISODate } from "@/lib/calendar";
import { formatBillingDate } from "@/lib/due";
import { computeRenewedDate, isSubscriptionExpired } from "@/lib/renewal";
import { cn, isNonAuthError, toastError } from "@/lib/utils";

const CYCLE_UNITS: CycleUnit[] = ["day", "week", "month", "year"];

interface RenewSubscriptionDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  subscription: Subscription | null;
  paymentMethods?: PaymentMethod[];
  onRenewed: (result: RenewSubscriptionResponse) => void | Promise<void>;
}

// Standalone z-40 dialog kept mutually exclusive with Sheet drawers so
// @base-ui/react/dialog focus traps never contend.
// See ADR 2026-12-07-early-renewal-and-ledger.
export default function RenewSubscriptionDialog({
  open,
  onOpenChange,
  subscription,
  paymentMethods: externalPaymentMethods,
  onRenewed,
}: RenewSubscriptionDialogProps) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;

  const [fetchedPaymentMethods, setFetchedPaymentMethods] = useState<
    PaymentMethod[]
  >([]);
  const paymentMethods = externalPaymentMethods ?? fetchedPaymentMethods;

  const [mode, setMode] = useState<RenewalMode>("cycle");
  const [anchor, setAnchor] = useState<RenewalAnchor>("billing_date");
  const [customCount, setCustomCount] = useState("1");
  const [customUnit, setCustomUnit] = useState<CycleUnit>("month");
  const [targetDate, setTargetDate] = useState("");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState("CNY");
  const [paidAt, setPaidAt] = useState("");
  const [paymentMethodId, setPaymentMethodId] = useState<number | null>(null);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const today = useMemo(() => new Date(), [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const expired = subscription
    ? isSubscriptionExpired(subscription.next_billing_date, today)
    : false;

  useEffect(() => {
    if (!open || !subscription) return;
    const defaultAnchor: RenewalAnchor = isSubscriptionExpired(
      subscription.next_billing_date,
      today
    )
      ? "today"
      : "billing_date";
    const defaultTarget =
      computeRenewedDate({
        mode: "cycle",
        anchor: defaultAnchor,
        currentNextBillingDate: subscription.next_billing_date,
        cycleCount: subscription.cycle_count,
        cycleUnit: subscription.cycle_unit,
        today,
      }) ?? toISODate(today);

    setMode("cycle");
    setAnchor(defaultAnchor);
    setCustomCount("1");
    setCustomUnit("month");
    setTargetDate(defaultTarget);
    setAmount(String(subscription.price));
    setCurrency(subscription.currency);
    setPaidAt(toISODate(today));
    setPaymentMethodId(subscription.payment_method?.id ?? null);
    setNotes("");
    setError("");
    setSubmitting(false);
  }, [open, subscription, today]);

  useEffect(() => {
    if (!open || externalPaymentMethods) return;
    listPaymentMethods()
      .then(setFetchedPaymentMethods)
      .catch((err) => {
        if (isNonAuthError(err)) {
          toastError(err, t);
        }
      });
  }, [open, externalPaymentMethods, t]);

  const previewDate = useMemo(() => {
    if (!subscription) return null;
    const countNum = parseInt(customCount, 10);
    return computeRenewedDate({
      mode,
      anchor,
      currentNextBillingDate: subscription.next_billing_date,
      cycleCount: subscription.cycle_count,
      cycleUnit: subscription.cycle_unit,
      customCount: Number.isNaN(countNum) ? 0 : countNum,
      customUnit,
      targetDate,
      today,
    });
  }, [
    subscription,
    mode,
    anchor,
    customCount,
    customUnit,
    targetDate,
    today,
  ]);

  const isTargetNotLater =
    mode === "date" &&
    Boolean(previewDate) &&
    Boolean(subscription?.next_billing_date) &&
    previewDate! <= subscription!.next_billing_date!;

  const regularCycleLabel = subscription
    ? subscription.cycle_count === 1
      ? t(`subscriptions.cycle_single.${subscription.cycle_unit}`)
      : t("subscriptions.cycle_multi", {
          count: subscription.cycle_count,
          unit: t(`subscriptions.cycle_units.${subscription.cycle_unit}`),
        })
    : "";

  const handleSubmit = async (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!subscription) return;
    setError("");

    const amountNum = parseFloat(amount);
    if (Number.isNaN(amountNum) || amountNum < 0) {
      setError(t("renewals.amountInvalid"));
      return;
    }
    if (!paidAt) {
      setError(t("renewals.paidAtRequired"));
      return;
    }

    const payload: RenewalCreate = {
      mode,
      anchor,
      paid_at: paidAt,
      amount: amountNum,
      currency,
      payment_method_id: paymentMethodId ?? undefined,
      notes: notes.trim() ? notes.trim() : null,
    };

    if (mode === "duration") {
      const countNum = parseInt(customCount, 10);
      if (Number.isNaN(countNum) || countNum < 1) {
        setError(t("renewals.durationInvalid"));
        return;
      }
      payload.period_count = countNum;
      payload.period_unit = customUnit;
    } else if (mode === "date") {
      if (!targetDate) {
        setError(t("renewals.targetDateRequired"));
        return;
      }
      payload.target_date = targetDate;
    }

    setSubmitting(true);
    try {
      const res = await renewSubscription(subscription.id, payload);
      await onRenewed(res);
      onOpenChange(false);
    } catch (err: unknown) {
      const detail =
        (err as { response?: { data?: { detail?: string } } })?.response?.data
          ?.detail ?? "";
      setError(detail || t("renewals.renewFailed"));
    } finally {
      setSubmitting(false);
    }
  };

  const modeOptions: { key: RenewalMode; label: string }[] = [
    { key: "cycle", label: t("renewals.modeCycle") },
    { key: "duration", label: t("renewals.modeDuration") },
    { key: "date", label: t("renewals.modeDate") },
  ];

  const formId = "renew-subscription-dialog-form";

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!submitting) onOpenChange(nextOpen);
      }}
    >
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CalendarPlus className="size-4 text-primary" aria-hidden="true" />
            <span className="truncate">
              {t("renewals.dialogTitle", { name: subscription?.name ?? "" })}
            </span>
          </DialogTitle>
          <DialogDescription>
            {t("renewals.dialogDescription")}
          </DialogDescription>
        </DialogHeader>

        {subscription && (
          <form
            id={formId}
            onSubmit={handleSubmit}
            className="flex flex-col gap-4"
          >
            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-destructive-border bg-destructive-surface px-3 py-2 text-xs text-destructive"
              >
                <AlertCircle
                  className="mt-0.5 size-4 shrink-0"
                  aria-hidden="true"
                />
                <span>{error}</span>
              </div>
            )}

            {/* Mode selector */}
            <div className="space-y-2">
              <Label className="text-text-secondary">
                {t("renewals.modeLabel")}
              </Label>
              <div
                role="group"
                aria-label={t("renewals.modeLabel")}
                className="grid grid-cols-3 gap-1.5 rounded-lg border border-border bg-muted/45 p-1"
              >
                {modeOptions.map((opt) => {
                  const active = mode === opt.key;
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setMode(opt.key)}
                      className={cn(
                        "h-8 rounded-md px-2 text-xs font-medium transition-[color,background-color] duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
                        active
                          ? "bg-card font-semibold text-foreground shadow-ledger-sm"
                          : "text-text-secondary hover:text-foreground"
                      )}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Mode-specific controls */}
            {mode === "cycle" && (
              <p className="text-xs text-muted-foreground">
                {t("renewals.modeCycleHint", { cycle: regularCycleLabel })}
              </p>
            )}

            {mode === "duration" && (
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label
                    htmlFor="renew-duration-count"
                    className="text-text-secondary"
                  >
                    {t("renewals.durationCount")}
                  </Label>
                  <Input
                    id="renew-duration-count"
                    type="number"
                    min={1}
                    value={customCount}
                    onChange={(e) => setCustomCount(e.target.value)}
                    className="tabular-nums"
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-text-secondary">
                    {t("renewals.durationUnit")}
                  </Label>
                  <Select
                    value={customUnit}
                    onValueChange={(v) => setCustomUnit(v as CycleUnit)}
                  >
                    <SelectTrigger>
                      <SelectValue
                        label={t(`subscriptions.cycle_units.${customUnit}`)}
                      />
                    </SelectTrigger>
                    <SelectContent>
                      {CYCLE_UNITS.map((u) => (
                        <SelectItem key={u} value={u}>
                          {t(`subscriptions.cycle_units.${u}`)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            )}

            {mode === "date" && (
              <div className="space-y-1.5">
                <Label
                  htmlFor="renew-target-date"
                  className="text-text-secondary"
                >
                  {t("renewals.targetDate")}
                </Label>
                <Input
                  id="renew-target-date"
                  type="date"
                  value={targetDate}
                  onChange={(e) => setTargetDate(e.target.value)}
                  className="tabular-nums"
                  required
                />
              </div>
            )}

            {/* Anchor toggle (for cycle / duration modes when billing date exists) */}
            {mode !== "date" && subscription.next_billing_date && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-text-secondary">
                  {t("renewals.anchorLabel")}
                  {expired && (
                    <span className="ml-1.5 font-medium text-pending">
                      ({t("renewals.expiredTag")})
                    </span>
                  )}
                </span>
                <div
                  role="group"
                  aria-label={t("renewals.anchorLabel")}
                  className="inline-flex items-center rounded-lg border border-border bg-muted/45 p-0.5"
                >
                  <button
                    type="button"
                    aria-pressed={anchor === "billing_date"}
                    onClick={() => setAnchor("billing_date")}
                    className={cn(
                      "rounded-md px-2.5 py-1 text-xs font-medium transition-[color,background-color] duration-150",
                      anchor === "billing_date"
                        ? "bg-card text-foreground shadow-ledger-sm"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {t("renewals.anchorBillingDate")}
                  </button>
                  <button
                    type="button"
                    aria-pressed={anchor === "today"}
                    onClick={() => setAnchor("today")}
                    className={cn(
                      "rounded-md px-2.5 py-1 text-xs font-medium transition-[color,background-color] duration-150",
                      anchor === "today"
                        ? "bg-card text-foreground shadow-ledger-sm"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {t("renewals.anchorToday")}
                  </button>
                </div>
              </div>
            )}

            {/* Live date transition preview */}
            <div className="rounded-lg border border-border bg-muted/40 px-3.5 py-3">
              <p className="text-xs font-medium text-muted-foreground">
                {t("renewals.datePreviewLabel")}
              </p>
              <div className="mt-1 flex flex-wrap items-center gap-2 font-variant-numeric tabular-nums text-sm">
                <span className="text-text-secondary">
                  {subscription.next_billing_date
                    ? formatBillingDate(subscription.next_billing_date, locale)
                    : "—"}
                </span>
                <ArrowRight
                  className="size-4 text-primary"
                  aria-hidden="true"
                />
                <span className="font-semibold text-foreground">
                  {previewDate ? formatBillingDate(previewDate, locale) : "—"}
                </span>
              </div>
              {isTargetNotLater && (
                <p className="mt-2 flex items-start gap-1.5 rounded-md border border-pending-border bg-pending-surface px-2.5 py-1.5 text-xs text-pending">
                  <Info
                    className="mt-0.5 size-3.5 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{t("renewals.targetNotLaterHint")}</span>
                </p>
              )}
            </div>

            {/* Payment details */}
            <div className="grid grid-cols-1 gap-3 border-t border-border pt-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="renew-amount" className="text-text-secondary">
                  {t("renewals.amount")}
                </Label>
                <Input
                  id="renew-amount"
                  type="number"
                  step="0.01"
                  min={0}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="tabular-nums"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-text-secondary">
                  {t("renewals.currency")}
                </Label>
                <Select
                  value={currency}
                  onValueChange={(v) => setCurrency(v ?? subscription.currency)}
                >
                  <SelectTrigger>
                    <SelectValue label={currencyLabel(currency, locale)} />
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
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="renew-paid-at" className="text-text-secondary">
                  {t("renewals.paidAt")}
                </Label>
                <Input
                  id="renew-paid-at"
                  type="date"
                  value={paidAt}
                  onChange={(e) => setPaidAt(e.target.value)}
                  className="tabular-nums"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-text-secondary">
                  {t("renewals.paymentMethod")}
                </Label>
                <Select
                  value={paymentMethodId != null ? String(paymentMethodId) : null}
                  onValueChange={(v) =>
                    setPaymentMethodId(v != null ? Number(v) : null)
                  }
                >
                  <SelectTrigger>
                    <SelectValue
                      label={
                        paymentMethodId != null
                          ? paymentMethods.find((p) => p.id === paymentMethodId)
                              ?.name ?? subscription.payment_method?.name
                          : undefined
                      }
                      placeholder={t("subscriptionForm.selectPaymentMethod")}
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {paymentMethods.map((pm) => (
                      <SelectItem key={pm.id} value={String(pm.id)}>
                        {pm.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="renew-notes" className="text-text-secondary">
                {t("renewals.notes")}
              </Label>
              <Textarea
                id="renew-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={t("renewals.notesPlaceholder")}
                rows={2}
              />
            </div>
          </form>
        )}

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={submitting}
            onClick={() => onOpenChange(false)}
          >
            {t("settings.cancel")}
          </Button>
          <Button
            type="submit"
            form={formId}
            disabled={submitting || !previewDate}
          >
            {submitting
              ? t("renewals.submitting")
              : t("renewals.confirmRenew")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
