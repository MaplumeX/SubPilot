import { useState, useEffect, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { AlertCircle, RotateCcw } from "lucide-react";
import type {
  Subscription,
  SubscriptionCreate,
  CycleUnit,
  SubscriptionStatus,
  LogoCandidate,
  Category,
  PaymentMethod,
} from "@/api/types";
import { uploadLogo, searchLogo, cacheLogo } from "@/api/subscriptions";
import { listCategories } from "@/api/categories";
import { listPaymentMethods } from "@/api/payment_methods";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetBody,
  SheetFooter,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Avatar,
  AvatarImage,
  AvatarFallback,
} from "@/components/ui/avatar";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { SUPPORTED_CURRENCIES, currencyLabel } from "@/lib/currencies";
import { computeDefaultNextBillingDate } from "@/lib/renewal";
import { cn, isNonAuthError, toastError } from "@/lib/utils";
import RenewalHistoryTab from "@/components/RenewalHistoryTab";

type ReminderMode = "default" | "custom";

interface SubscriptionFormProps {
  key?: React.Key;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  subscription?: Subscription | null;
  onSubmit: (data: SubscriptionCreate) => Promise<void>;
  onRequestRenew?: (sub: Subscription) => void;
  onSubscriptionMutated?: (updated: Subscription) => void;
  initialTab?: "settings" | "history";
}

const CYCLE_UNITS: CycleUnit[] = ["day", "week", "month", "year"];

type PresetKey = "weekly" | "monthly" | "quarterly" | "yearly" | "custom";

const ERROR_KEY_MAP: Record<string, string> = {
  "Invalid credentials": "errors.invalidCredentials",
  "Email already registered": "errors.emailRegistered",
  "Subscription not found": "errors.subscriptionNotFound",
  "Invalid file type. Allowed: JPG, PNG, GIF, WebP":
    "subscriptionForm.invalidFileType",
  "File size exceeds 2MB limit": "subscriptionForm.fileTooLarge",
  "Query must not be empty": "subscriptionForm.logoSearchFailed",
  "Image URL host is not allowed": "subscriptionForm.cacheLogoFailed",
};

const PRESET_MAP: Record<
  string,
  { cycle_count: number; cycle_unit: CycleUnit }
> = {
  weekly: { cycle_count: 1, cycle_unit: "week" },
  monthly: { cycle_count: 1, cycle_unit: "month" },
  quarterly: { cycle_count: 3, cycle_unit: "month" },
  yearly: { cycle_count: 1, cycle_unit: "year" },
};

function inferPreset(cycle_count: number, cycle_unit: CycleUnit): PresetKey {
  for (const [key, val] of Object.entries(PRESET_MAP)) {
    if (val.cycle_count === cycle_count && val.cycle_unit === cycle_unit) {
      return key as PresetKey;
    }
  }
  return "custom";
}

export default function SubscriptionForm({
  open,
  onOpenChange,
  subscription,
  onSubmit,
  onRequestRenew,
  onSubscriptionMutated,
  initialTab = "settings",
}: SubscriptionFormProps) {
  const { t, i18n } = useTranslation();
  const isEdit = !!subscription;
  const [activeTab, setActiveTab] = useState<"settings" | "history">(
    isEdit ? initialTab : "settings"
  );
  const [currentSub, setCurrentSub] = useState<Subscription | null>(
    subscription ?? null
  );

  const [name, setName] = useState(subscription?.name ?? "");
  const [price, setPrice] = useState(subscription?.price?.toString() ?? "");
  const [currency, setCurrency] = useState(subscription?.currency ?? "CNY");
  const [preset, setPreset] = useState<PresetKey>(
    subscription
      ? inferPreset(subscription.cycle_count, subscription.cycle_unit)
      : "monthly"
  );
  const [cycleCount, setCycleCount] = useState(
    subscription?.cycle_count?.toString() ?? "1"
  );
  const [cycleUnit, setCycleUnit] = useState<CycleUnit>(
    subscription?.cycle_unit ?? "month"
  );
  const [category, setCategory] = useState<number | null>(
    subscription?.category?.id ?? null
  );
  const [paymentMethod, setPaymentMethod] = useState<number | null>(
    subscription?.payment_method?.id ?? null
  );
  const [subStatus, setSubStatus] = useState<SubscriptionStatus>(
    subscription?.status ?? "active"
  );
  const [startDate, setStartDate] = useState(subscription?.start_date ?? "");
  const [nextBillingDate, setNextBillingDate] = useState(
    subscription?.next_billing_date ?? ""
  );
  const [nextBillingTouched, setNextBillingTouched] = useState(!!subscription);
  const [notes, setNotes] = useState(subscription?.notes ?? "");
  const [logoUrl, setLogoUrl] = useState(subscription?.logo_url ?? "");
  const [logoTab, setLogoTab] = useState("search");
  const [searchDomain, setSearchDomain] = useState("");
  const [searchResults, setSearchResults] = useState<LogoCandidate[]>([]);
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [cachingIndex, setCachingIndex] = useState<number | null>(null);
  const [searchError, setSearchError] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const [uploading, setUploading] = useState(false);
  const [autoRenew, setAutoRenew] = useState(subscription?.auto_renew ?? true);
  const [reminderEnabled, setReminderEnabled] = useState(
    subscription?.reminder_enabled ?? true
  );
  const [reminderMode, setReminderMode] = useState<ReminderMode>(
    subscription?.reminder_mode ?? "default"
  );
  const [reminderDays, setReminderDays] = useState<string>(
    subscription?.reminder_days != null
      ? String(subscription.reminder_days)
      : ""
  );
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [existingCategories, setExistingCategories] = useState<Category[]>([]);
  const [existingPaymentMethods, setExistingPaymentMethods] = useState<
    PaymentMethod[]
  >([]);
  const prevOpenRef = useRef(false);
  const prevSubIdRef = useRef<number | null>(null);

  // Re-sync all form state when the sheet opens or switches to a different
  // subscription, without kicking the user off the Renewal History tab when
  // the same open subscription is mutated in-place (e.g. rollback delete).
  useEffect(() => {
    if (!open) {
      prevOpenRef.current = false;
      prevSubIdRef.current = null;
      return;
    }
    const subId = subscription?.id ?? null;
    const isFreshOpen = !prevOpenRef.current || prevSubIdRef.current !== subId;
    prevOpenRef.current = true;
    prevSubIdRef.current = subId;

    if (isFreshOpen) {
      setActiveTab(subscription ? initialTab : "settings");
    }
    setCurrentSub(subscription ?? null);
    setName(subscription?.name ?? "");
    setPrice(subscription?.price?.toString() ?? "");
    setCurrency(subscription?.currency ?? "CNY");
    setPreset(
      subscription
        ? inferPreset(subscription.cycle_count, subscription.cycle_unit)
        : "monthly"
    );
    setCycleCount(subscription?.cycle_count?.toString() ?? "1");
    setCycleUnit(subscription?.cycle_unit ?? "month");
    setCategory(subscription?.category?.id ?? null);
    setPaymentMethod(subscription?.payment_method?.id ?? null);
    setSubStatus(subscription?.status ?? "active");
    setStartDate(subscription?.start_date ?? "");
    setNextBillingDate(subscription?.next_billing_date ?? "");
    setNextBillingTouched(!!subscription);
    setNotes(subscription?.notes ?? "");
    setLogoUrl(subscription?.logo_url ?? "");
    setLogoTab("search");
    setSearchDomain("");
    setSearchResults([]);
    setSearching(false);
    setHasSearched(false);
    setCachingIndex(null);
    setSearchError("");
    setLinkUrl("");
    setUploading(false);
    setAutoRenew(subscription?.auto_renew ?? true);
    setReminderEnabled(subscription?.reminder_enabled ?? true);
    setReminderMode(subscription?.reminder_mode ?? "default");
    setReminderDays(
      subscription?.reminder_days != null
        ? String(subscription.reminder_days)
        : ""
    );
    setError("");
    setSubmitting(false);
  }, [open, subscription, initialTab]);

  // On create, keep next_billing_date auto-derived from start_date + cycle
  // until the user edits it manually. On edit, never overwrite implicitly.
  // See ADR 2026-12-07-early-renewal-and-ledger.
  const computedDefaultNextBilling = useMemo(() => {
    const countNum = parseInt(cycleCount, 10);
    if (!startDate || Number.isNaN(countNum) || countNum < 1) return null;
    return computeDefaultNextBillingDate(startDate, countNum, cycleUnit);
  }, [startDate, cycleCount, cycleUnit]);

  useEffect(() => {
    if (!open || isEdit || nextBillingTouched) return;
    if (computedDefaultNextBilling) {
      setNextBillingDate(computedDefaultNextBilling);
    }
  }, [open, isEdit, nextBillingTouched, computedDefaultNextBilling]);

  useEffect(() => {
    listCategories()
      .then(setExistingCategories)
      .catch((err) => {
        if (isNonAuthError(err)) {
          toastError(err, t);
        }
      });
    listPaymentMethods()
      .then(setExistingPaymentMethods)
      .catch((err) => {
        if (isNonAuthError(err)) {
          toastError(err, t);
        }
      });
  }, [t]);

  const previewUrl = logoUrl || null;

  const handleSearchLogo = async () => {
    if (!searchDomain.trim()) return;
    setSearching(true);
    setSearchError("");
    setHasSearched(true);
    try {
      const { results } = await searchLogo(searchDomain.trim());
      setSearchResults(results);
    } catch (err: unknown) {
      const detail =
        (err as { response?: { data?: { detail?: string } } })?.response?.data
          ?.detail ?? "";
      const key = ERROR_KEY_MAP[detail];
      setSearchError(key ? t(key) : t("subscriptionForm.logoSearchFailed"));
      setSearchResults([]);
    } finally {
      setSearching(false);
    }
  };

  const handlePickLogo = async (candidate: LogoCandidate, index: number) => {
    setCachingIndex(index);
    setSearchError("");
    try {
      const { logo_url } = await cacheLogo(candidate.image);
      setLogoUrl(logo_url);
    } catch (err: unknown) {
      const detail =
        (err as { response?: { data?: { detail?: string } } })?.response?.data
          ?.detail ?? "";
      const key = ERROR_KEY_MAP[detail];
      setSearchError(key ? t(key) : t("subscriptionForm.cacheLogoFailed"));
    } finally {
      setCachingIndex(null);
    }
  };

  const handleUploadLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const allowedTypes = ["image/jpeg", "image/png", "image/gif", "image/webp"];
    if (!allowedTypes.includes(file.type)) {
      setError(t("subscriptionForm.invalidFileType"));
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setError(t("subscriptionForm.fileTooLarge"));
      return;
    }

    setUploading(true);
    setError("");
    try {
      const result = await uploadLogo(file);
      setLogoUrl(result.logo_url);
    } catch (err: unknown) {
      const detail =
        (err as { response?: { data?: { detail?: string } } })?.response?.data
          ?.detail ?? "Upload failed";
      const key = ERROR_KEY_MAP[detail];
      setError(key ? t(key) : t("subscriptionForm.uploadFailed"));
    } finally {
      setUploading(false);
    }
  };

  const handleLinkLogo = () => {
    if (!linkUrl.trim()) return;
    setLogoUrl(linkUrl.trim());
  };

  const handleRemoveLogo = () => {
    setLogoUrl("");
    setSearchDomain("");
    setSearchResults([]);
    setHasSearched(false);
    setSearchError("");
    setLinkUrl("");
  };

  const handlePresetChange = (p: PresetKey) => {
    setPreset(p);
    if (p !== "custom" && PRESET_MAP[p]) {
      setCycleCount(PRESET_MAP[p].cycle_count.toString());
      setCycleUnit(PRESET_MAP[p].cycle_unit);
    }
  };

  const handleSubmit = async (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError("");

    if (!name.trim()) {
      setError(t("subscriptionForm.nameRequired"));
      return;
    }
    const priceNum = parseFloat(price);
    if (isNaN(priceNum) || priceNum < 0) {
      setError(t("subscriptionForm.pricePositive"));
      return;
    }
    const countNum = parseInt(cycleCount, 10);
    if (isNaN(countNum) || countNum < 1) {
      setError(t("subscriptionForm.cycleCountMin"));
      return;
    }
    if (!startDate) {
      setError(t("subscriptionForm.startDateRequired"));
      return;
    }
    if (!paymentMethod) {
      if (existingPaymentMethods.length === 0) {
        setError(t("subscriptionForm.emptyPaymentMethodHint"));
        return;
      }
      setError(t("subscriptionForm.paymentMethodRequired"));
      return;
    }
    if (reminderEnabled && reminderMode === "custom") {
      const daysNum = parseInt(reminderDays, 10);
      if (isNaN(daysNum) || daysNum < 1 || daysNum > 90) {
        setError(t("subscriptionForm.reminderDaysRange"));
        return;
      }
    }

    setSubmitting(true);
    try {
      const payload: SubscriptionCreate = {
        name: name.trim(),
        price: priceNum,
        currency,
        cycle_count: countNum,
        cycle_unit: cycleUnit,
        category_id: category,
        payment_method_id: paymentMethod,
        status: subStatus,
        start_date: startDate,
        next_billing_date: nextBillingDate || undefined,
        auto_renew: autoRenew,
        notes: notes || null,
        logo_url: logoUrl || null,
        reminder_enabled: reminderEnabled,
        reminder_mode: reminderMode,
        reminder_days: reminderMode === "custom" ? Number(reminderDays) : null,
      };
      await onSubmit(payload);
      onOpenChange(false);
    } catch (err: unknown) {
      const detail =
        (err as { response?: { data?: { detail?: string } } })?.response?.data
          ?.detail ?? "Failed to save subscription";
      const key = ERROR_KEY_MAP[detail];
      setError(key ? t(key) : t("subscriptionForm.saveFailed"));
    } finally {
      setSubmitting(false);
    }
  };

  const presetButtons: { key: PresetKey; label: string }[] = [
    { key: "weekly", label: t("subscriptions.cycles.weekly") },
    { key: "monthly", label: t("subscriptions.cycles.monthly") },
    { key: "quarterly", label: t("subscriptions.cycles.quarterly") },
    { key: "yearly", label: t("subscriptions.cycles.yearly") },
    { key: "custom", label: t("subscriptionForm.customCycle") },
  ];

  const formId = "subscription-sheet-form";

  return (
    /* Slide-over Sheet form replaces centered modal so long fields breathe cleanly.
       See ADR 2026-12-06-twilight-indigo-design-system. */
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right">
        <SheetHeader>
          <SheetTitle>
            {isEdit
              ? t("subscriptionForm.editTitle")
              : t("subscriptionForm.addTitle")}
          </SheetTitle>
          <SheetDescription className="sr-only">
            {t("subscriptions.subtitle")}
          </SheetDescription>
        </SheetHeader>

        <SheetBody>
          {isEdit && (
            <div
              role="tablist"
              aria-label={t("subscriptionForm.editTitle")}
              className="mb-5 grid w-full grid-cols-2 gap-1 rounded-lg border border-border bg-muted p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "settings"}
                onClick={() => setActiveTab("settings")}
                className={cn(
                  "h-8 rounded-md border px-3 text-sm font-medium transition-[color,background-color,border-color] duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
                  activeTab === "settings"
                    ? "border-border bg-card font-semibold text-foreground shadow-ledger-sm dark:border-border-strong"
                    : "border-transparent text-text-secondary hover:text-foreground"
                )}
              >
                {t("subscriptionForm.tabSettings")}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "history"}
                onClick={() => setActiveTab("history")}
                className={cn(
                  "h-8 rounded-md border px-3 text-sm font-medium transition-[color,background-color,border-color] duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
                  activeTab === "history"
                    ? "border-border bg-card font-semibold text-foreground shadow-ledger-sm dark:border-border-strong"
                    : "border-transparent text-text-secondary hover:text-foreground"
                )}
              >
                {t("subscriptionForm.tabHistory")}
              </button>
            </div>
          )}

          {isEdit && activeTab === "history" && currentSub ? (
            <RenewalHistoryTab
              subscription={currentSub}
              paymentMethods={existingPaymentMethods}
              locale={i18n.language}
              onRequestRenew={onRequestRenew}
              onSubscriptionMutated={(updated) => {
                setCurrentSub(updated);
                setNextBillingDate(updated.next_billing_date ?? "");
                onSubscriptionMutated?.(updated);
              }}
            />
          ) : (
            <form
              id={formId}
              onSubmit={handleSubmit}
              className="flex flex-col gap-6"
            >
            {error && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-lg border border-destructive-border bg-destructive-surface px-3.5 py-2.5 text-sm text-destructive"
              >
                <AlertCircle
                  className="mt-0.5 size-4 shrink-0"
                  aria-hidden="true"
                />
                <span>{error}</span>
              </div>
            )}

            {/* Section 1: Basic Details */}
            <section className="space-y-4">
              <h3 className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                {t("subscriptionForm.sectionBasic")}
              </h3>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="name" className="text-text-secondary">
                  {t("subscriptionForm.name")}
                </Label>
                <Input
                  id="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="price" className="text-text-secondary">
                    {t("subscriptionForm.price")}
                  </Label>
                  <Input
                    id="price"
                    type="number"
                    step="0.01"
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    className="tabular-nums"
                    required
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label className="text-text-secondary">
                    {t("subscriptionForm.currency")}
                  </Label>
                  <Select
                    value={currency}
                    onValueChange={(v) => setCurrency(v ?? "CNY")}
                  >
                    <SelectTrigger>
                      <SelectValue
                        label={currencyLabel(currency, i18n.language)}
                      />
                    </SelectTrigger>
                    <SelectContent>
                      {SUPPORTED_CURRENCIES.map((c) => (
                        <SelectItem key={c} value={c}>
                          {currencyLabel(c, i18n.language)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <Label className="text-text-secondary">
                  {t("subscriptionForm.status")}
                </Label>
                <Select
                  value={subStatus}
                  onValueChange={(v) => setSubStatus(v as SubscriptionStatus)}
                >
                  <SelectTrigger>
                    <SelectValue
                      label={t(`subscriptions.statuses.${subStatus}`)}
                    />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="active">
                      {t("subscriptions.statuses.active")}
                    </SelectItem>
                    <SelectItem value="cancelled">
                      {t("subscriptions.statuses.cancelled")}
                    </SelectItem>
                    <SelectItem value="trial">
                      {t("subscriptions.statuses.trial")}
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </section>

            {/* Section 2: Billing Schedule */}
            <section className="space-y-4 border-t border-border pt-5">
              <h3 className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                {t("subscriptionForm.sectionBilling")}
              </h3>

              <div className="flex flex-col gap-2">
                <Label className="text-text-secondary">
                  {t("subscriptionForm.billingCycle")}
                </Label>
                <div className="flex flex-wrap gap-2">
                  {presetButtons.map(({ key, label }) => {
                    const selected = preset === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => handlePresetChange(key)}
                        className={cn(
                          "inline-flex h-8 items-center rounded-lg border px-3 text-xs font-medium transition-[color,background-color,border-color] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                          selected
                            ? "border-primary bg-primary-subtle font-semibold text-primary"
                            : "border-border-strong bg-card text-text-secondary hover:bg-muted hover:text-foreground"
                        )}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
                {preset === "custom" && (
                  <div className="mt-1 grid grid-cols-2 gap-3">
                    <Input
                      type="number"
                      min="1"
                      value={cycleCount}
                      onChange={(e) => setCycleCount(e.target.value)}
                      placeholder={t("subscriptionForm.cycleCount")}
                      className="tabular-nums"
                    />
                    <Select
                      value={cycleUnit}
                      onValueChange={(v) => setCycleUnit(v as CycleUnit)}
                    >
                      <SelectTrigger>
                        <SelectValue
                          label={t(`subscriptions.cycle_units.${cycleUnit}`)}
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
                )}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="start_date" className="text-text-secondary">
                    {t("subscriptionForm.startDate")}
                  </Label>
                  <Input
                    id="start_date"
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="tabular-nums"
                    required
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <Label
                      htmlFor="next_billing_date"
                      className="text-text-secondary"
                    >
                      {t("subscriptionForm.nextBillingDate")}
                    </Label>
                    {computedDefaultNextBilling &&
                      computedDefaultNextBilling !== nextBillingDate && (
                        <button
                          type="button"
                          onClick={() => {
                            setNextBillingDate(computedDefaultNextBilling);
                            if (!isEdit) setNextBillingTouched(false);
                          }}
                          className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                        >
                          <RotateCcw className="size-3" aria-hidden="true" />
                          <span>{t("subscriptionForm.recalculateBillingDate")}</span>
                        </button>
                      )}
                  </div>
                  <Input
                    id="next_billing_date"
                    type="date"
                    value={nextBillingDate}
                    onChange={(e) => {
                      setNextBillingDate(e.target.value);
                      setNextBillingTouched(true);
                    }}
                    className="tabular-nums"
                  />
                </div>
              </div>
              <p className="-mt-2 text-xs text-muted-foreground">
                {t("subscriptionForm.nextBillingDateHint")}
              </p>

              <div className="flex items-center justify-between rounded-lg border border-border bg-muted/35 px-3.5 py-2.5">
                <Label className="text-foreground">
                  {t("subscriptionForm.auto_renew")}
                </Label>
                <Switch checked={autoRenew} onCheckedChange={setAutoRenew} />
              </div>
            </section>

            {/* Section 3: Organization & Reminders */}
            <section className="space-y-4 border-t border-border pt-5">
              <h3 className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                {t("subscriptionForm.sectionOrganization")}
              </h3>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <Label className="text-text-secondary">
                    {t("subscriptionForm.category")}
                  </Label>
                  {existingCategories.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      {t("subscriptionForm.emptyCategoryHint")}
                    </p>
                  ) : (
                    <Select
                      value={category != null ? String(category) : "__none__"}
                      onValueChange={(v) =>
                        setCategory(v === "__none__" ? null : Number(v))
                      }
                    >
                      <SelectTrigger>
                        <SelectValue
                          label={
                            category != null
                              ? existingCategories.find(
                                  (c) => c.id === category
                                )?.name
                              : t("subscriptionForm.none")
                          }
                        />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__none__">
                          {t("subscriptionForm.none")}
                        </SelectItem>
                        {existingCategories.map((cat) => (
                          <SelectItem key={cat.id} value={String(cat.id)}>
                            {cat.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label className="text-text-secondary">
                    {t("subscriptionForm.paymentMethod")}
                  </Label>
                  {existingPaymentMethods.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      {t("subscriptionForm.emptyPaymentMethodHint")}{" "}
                      <Link
                        to="/settings"
                        onClick={() => onOpenChange(false)}
                        className="font-medium text-primary underline underline-offset-4"
                      >
                        {t("layout.settings")}
                      </Link>
                    </p>
                  ) : (
                    <Select
                      value={
                        paymentMethod != null ? String(paymentMethod) : null
                      }
                      onValueChange={(v) =>
                        setPaymentMethod(v != null ? Number(v) : null)
                      }
                    >
                      <SelectTrigger>
                        <SelectValue
                          label={
                            paymentMethod != null
                              ? existingPaymentMethods.find(
                                  (p) => p.id === paymentMethod
                                )?.name
                              : undefined
                          }
                          placeholder={t("subscriptionForm.selectPaymentMethod")}
                        />
                      </SelectTrigger>
                      <SelectContent>
                        {existingPaymentMethods.map((pm) => (
                          <SelectItem key={pm.id} value={String(pm.id)}>
                            {pm.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </div>
              </div>

              <div className="space-y-3 rounded-xl border border-border bg-muted/35 p-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <Label className="text-foreground">
                      {t("subscriptionForm.reminder")}
                    </Label>
                    <p className="text-xs text-muted-foreground">
                      {t("subscriptionForm.reminderDescription")}
                    </p>
                  </div>
                  <Switch
                    checked={reminderEnabled}
                    onCheckedChange={setReminderEnabled}
                  />
                </div>
                {reminderEnabled && (
                  <div className="grid grid-cols-1 gap-3 border-t border-border/80 pt-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label className="text-text-secondary">
                        {t("subscriptionForm.reminderMode")}
                      </Label>
                      <Select
                        value={reminderMode}
                        onValueChange={(v) =>
                          setReminderMode(v as ReminderMode)
                        }
                      >
                        <SelectTrigger className="w-full bg-card">
                          <SelectValue
                            label={
                              reminderMode === "custom"
                                ? t("subscriptionForm.reminderModeCustom")
                                : t("subscriptionForm.reminderModeDefault")
                            }
                          />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="default">
                            {t("subscriptionForm.reminderModeDefault")}
                          </SelectItem>
                          <SelectItem value="custom">
                            {t("subscriptionForm.reminderModeCustom")}
                          </SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    {reminderMode === "custom" && (
                      <div className="space-y-1.5">
                        <Label className="text-text-secondary">
                          {t("subscriptionForm.reminderDays")}
                        </Label>
                        <Input
                          type="number"
                          min={1}
                          max={90}
                          value={reminderDays}
                          onChange={(e) => setReminderDays(e.target.value)}
                          placeholder="1-90"
                          className="bg-card tabular-nums"
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>
            </section>

            {/* Section 4: Logo & Notes */}
            <section className="space-y-4 border-t border-border pt-5">
              <h3 className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                {t("subscriptionForm.sectionMedia")}
              </h3>

              <div className="flex flex-col gap-2">
                <Label className="text-text-secondary">
                  {t("subscriptionForm.logo")}
                </Label>
                {previewUrl ? (
                  <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/35 p-2.5">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Avatar className="size-8 shrink-0 rounded-lg after:rounded-lg">
                        <AvatarImage
                          src={previewUrl}
                          alt={name}
                          className="rounded-lg object-contain"
                        />
                        <AvatarFallback className="rounded-lg bg-muted text-xs font-semibold">
                          {name.charAt(0).toUpperCase()}
                        </AvatarFallback>
                      </Avatar>
                      <span className="truncate text-xs text-muted-foreground">
                        {previewUrl}
                      </span>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={handleRemoveLogo}
                    >
                      {t("subscriptionForm.removeLogo")}
                    </Button>
                  </div>
                ) : (
                  <Tabs value={logoTab} onValueChange={setLogoTab}>
                    <TabsList>
                      <TabsTrigger value="search">
                        {t("subscriptionForm.logoSearch")}
                      </TabsTrigger>
                      <TabsTrigger value="upload">
                        {t("subscriptionForm.logoUpload")}
                      </TabsTrigger>
                      <TabsTrigger value="link">
                        {t("subscriptionForm.logoLink")}
                      </TabsTrigger>
                    </TabsList>
                    <TabsContent value="search" className="mt-2.5">
                      <div className="flex gap-2">
                        <Input
                          placeholder={t(
                            "subscriptionForm.logoSearchPlaceholder"
                          )}
                          value={searchDomain}
                          onChange={(e) => setSearchDomain(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              handleSearchLogo();
                            }
                          }}
                          disabled={searching}
                        />
                        <Button
                          type="button"
                          variant="outline"
                          onClick={handleSearchLogo}
                          disabled={searching}
                        >
                          {searching
                            ? t("subscriptionForm.searching")
                            : t("subscriptionForm.search")}
                        </Button>
                      </div>
                      {searchError && (
                        <p className="mt-2 text-xs text-destructive">
                          {searchError}
                        </p>
                      )}
                      {searching && (
                        <p className="mt-2 text-xs text-muted-foreground">
                          {t("subscriptionForm.searching")}
                        </p>
                      )}
                      {!searching &&
                        hasSearched &&
                        searchResults.length === 0 &&
                        !searchError && (
                          <p className="mt-2 text-xs text-muted-foreground">
                            {t("subscriptionForm.noLogos")}
                          </p>
                        )}
                      {searchResults.length > 0 && (
                        <div className="mt-2.5 grid grid-cols-4 gap-2 sm:grid-cols-6">
                          {searchResults.map((candidate, i) => (
                            <button
                              key={i}
                              type="button"
                              onClick={() => handlePickLogo(candidate, i)}
                              disabled={cachingIndex !== null}
                              aria-label={t("subscriptionForm.selectLogo", {
                                index: i + 1,
                              })}
                              className="rounded-lg border border-border bg-card p-1.5 transition-colors hover:border-border-strong hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              <img
                                src={candidate.thumbnail}
                                alt=""
                                loading="lazy"
                                className="aspect-square w-full object-contain"
                              />
                            </button>
                          ))}
                        </div>
                      )}
                    </TabsContent>
                    <TabsContent value="upload" className="mt-2.5">
                      <Input
                        type="file"
                        accept=".jpg,.jpeg,.png,.gif,.webp"
                        onChange={handleUploadLogo}
                        disabled={uploading}
                      />
                    </TabsContent>
                    <TabsContent value="link" className="mt-2.5">
                      <div className="flex gap-2">
                        <Input
                          placeholder="https://..."
                          value={linkUrl}
                          onChange={(e) => setLinkUrl(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              handleLinkLogo();
                            }
                          }}
                        />
                        <Button
                          type="button"
                          variant="outline"
                          onClick={handleLinkLogo}
                        >
                          {t("subscriptionForm.confirm")}
                        </Button>
                      </div>
                    </TabsContent>
                  </Tabs>
                )}
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="notes" className="text-text-secondary">
                  {t("subscriptionForm.notes")}
                </Label>
                <Textarea
                  id="notes"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  rows={3}
                />
              </div>
            </section>
          </form>
          )}
        </SheetBody>

        {(!isEdit || activeTab === "settings") && (
          <SheetFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              {t("settings.cancel")}
            </Button>
            <Button type="submit" form={formId} disabled={submitting}>
              {submitting
                ? t("subscriptionForm.saving")
                : isEdit
                  ? t("subscriptionForm.update")
                  : t("subscriptionForm.create")}
            </Button>
          </SheetFooter>
        )}
      </SheetContent>
    </Sheet>
  );
}
