import { useEffect, useState, useCallback, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { AlertCircle } from "lucide-react";
import { useAuth } from "@/auth-hook";
import { updateLocale, updateBaseCurrency } from "@/api/auth";
import {
  listCategories,
  createCategory,
  renameCategory,
  deleteCategory,
} from "@/api/categories";
import {
  listPaymentMethods,
  createPaymentMethod,
  renamePaymentMethod,
  deletePaymentMethod,
} from "@/api/payment_methods";
import type {
  Category,
  PaymentMethod,
  NotificationSettings,
} from "@/api/types";
import EntityManagerCard from "@/components/EntityManagerCard";
import { ErrorBanner } from "@/components/StateViews";
import { Card, CardContent } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast-store";
import { SUPPORTED_CURRENCIES, currencyLabel } from "@/lib/currencies";
import { isNonAuthError, toastError } from "@/lib/utils";
import {
  getNotificationSettings,
  updateNotificationSettings,
  testNotificationChannel,
} from "@/api/notifications";

type ChannelKey = "email" | "telegram";

const TIMEZONES = [
  { value: "Asia/Shanghai", label: "Asia/Shanghai (UTC+8)" },
  { value: "Asia/Tokyo", label: "Asia/Tokyo (UTC+9)" },
  { value: "Asia/Hong_Kong", label: "Asia/Hong_Kong (UTC+8)" },
  { value: "Asia/Singapore", label: "Asia/Singapore (UTC+8)" },
  { value: "Asia/Kolkata", label: "Asia/Kolkata (UTC+5:30)" },
  { value: "Europe/London", label: "Europe/London" },
  { value: "Europe/Paris", label: "Europe/Paris" },
  { value: "Europe/Berlin", label: "Europe/Berlin" },
  { value: "America/New_York", label: "America/New_York" },
  { value: "America/Chicago", label: "America/Chicago" },
  { value: "America/Denver", label: "America/Denver" },
  { value: "America/Los_Angeles", label: "America/Los_Angeles" },
  { value: "America/Sao_Paulo", label: "America/Sao_Paulo" },
  { value: "Australia/Sydney", label: "Australia/Sydney" },
  { value: "Pacific/Auckland", label: "Pacific/Auckland" },
  { value: "UTC", label: "UTC" },
] as const;

function SettingsSection({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <section className="grid grid-cols-1 gap-5 border-t border-border pt-7 first:border-t-0 first:pt-0 md:grid-cols-[210px_minmax(0,1fr)] md:gap-8">
      <div className="space-y-1">
        <h2 className="font-heading text-base font-semibold tracking-[-0.01em] text-foreground">
          {title}
        </h2>
        <p className="text-sm leading-relaxed text-muted-foreground">
          {description}
        </p>
      </div>
      <div className="space-y-4">{children}</div>
    </section>
  );
}

export default function SettingsPage() {
  const { t, i18n } = useTranslation();
  const { user, refreshUser } = useAuth();

  const handleLanguageChange = async (locale: string | null) => {
    if (!locale) return;
    i18n.changeLanguage(locale);
    if (user) {
      try {
        await updateLocale(locale);
      } catch (err) {
        if (isNonAuthError(err)) {
          toastError(err, t);
        }
      }
    }
  };

  const handleBaseCurrencyChange = async (currency: string | null) => {
    if (!currency || !user) return;
    try {
      await updateBaseCurrency(currency);
      await refreshUser();
    } catch (err) {
      if (isNonAuthError(err)) {
        toastError(err, t);
      }
    }
  };

  const baseCurrency = user?.base_currency ?? "CNY";

  return (
    <div className="max-w-4xl space-y-8">
      <header>
        <h1 className="font-heading text-2xl font-bold leading-tight tracking-[-0.02em] text-foreground">
          {t("settings.title")}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {t("settings.subtitle")}
        </p>
      </header>

      <div className="space-y-8">
        <SettingsSection
          title={t("settings.preferences")}
          description={t("settings.preferencesDescription")}
        >
          <Card>
            <CardContent className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label className="text-text-secondary">
                  {t("settings.language")}
                </Label>
                <Select
                  value={i18n.language}
                  onValueChange={handleLanguageChange}
                >
                  <SelectTrigger>
                    <SelectValue
                      label={
                        i18n.language === "zh-CN"
                          ? t("settings.chinese")
                          : t("settings.english")
                      }
                    />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="en">{t("settings.english")}</SelectItem>
                    <SelectItem value="zh-CN">
                      {t("settings.chinese")}
                    </SelectItem>
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  {t("settings.languageDescription")}
                </p>
              </div>

              <div className="flex flex-col gap-1.5">
                <Label className="text-text-secondary">
                  {t("settings.baseCurrency")}
                </Label>
                <Select
                  value={baseCurrency}
                  onValueChange={handleBaseCurrencyChange}
                >
                  <SelectTrigger>
                    <SelectValue
                      label={currencyLabel(baseCurrency, i18n.language)}
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {SUPPORTED_CURRENCIES.map((code) => (
                      <SelectItem key={code} value={code}>
                        {currencyLabel(code, i18n.language)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  {t("settings.baseCurrencyDescription")}
                </p>
              </div>
            </CardContent>
          </Card>
        </SettingsSection>

        <SettingsSection
          title={t("notifications.title")}
          description={t("notifications.description")}
        >
          <NotificationsCard />
        </SettingsSection>

        <SettingsSection
          title={t("settings.organization")}
          description={t("settings.organizationDescription")}
        >
          <CategoryManagerCard />
          <PaymentMethodManagerCard />
        </SettingsSection>
      </div>
    </div>
  );
}

function CategoryManagerCard() {
  const { t } = useTranslation();
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(() => {
    listCategories()
      .then(setCategories)
      .catch((err) => {
        if (isNonAuthError(err)) {
          toastError(err, t);
        }
      })
      .finally(() => setLoading(false));
  }, [t]);

  useEffect(() => {
    reload();
  }, [reload]);

  return (
    <EntityManagerCard
      title={t("settings.categories")}
      description={t("settings.categoryDescription")}
      entities={categories}
      loading={loading}
      i18n={{
        add: t("settings.addCategory"),
        rename: t("settings.rename"),
        delete: t("settings.delete"),
        emptyHint: t("settings.emptyHint"),
        namePlaceholder: t("settings.categoryNamePlaceholder"),
      }}
      onCreate={async (name) => {
        await createCategory(name);
        reload();
      }}
      onRename={async (id, name) => {
        await renameCategory(id, name);
        reload();
      }}
      onDelete={async (id) => {
        await deleteCategory(id);
        reload();
      }}
    />
  );
}

function PaymentMethodManagerCard() {
  const { t } = useTranslation();
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>([]);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(() => {
    listPaymentMethods()
      .then(setPaymentMethods)
      .catch((err) => {
        if (isNonAuthError(err)) {
          toastError(err, t);
        }
      })
      .finally(() => setLoading(false));
  }, [t]);

  useEffect(() => {
    reload();
  }, [reload]);

  return (
    <EntityManagerCard
      title={t("settings.paymentMethods")}
      description={t("settings.paymentMethodDescription")}
      entities={paymentMethods}
      loading={loading}
      i18n={{
        add: t("settings.addPaymentMethod"),
        rename: t("settings.rename"),
        delete: t("settings.delete"),
        emptyHint: t("settings.emptyHint"),
        namePlaceholder: t("settings.paymentMethodNamePlaceholder"),
      }}
      onCreate={async (name) => {
        await createPaymentMethod(name);
        reload();
      }}
      onRename={async (id, name) => {
        await renamePaymentMethod(id, name);
        reload();
      }}
      onDelete={async (id) => {
        await deletePaymentMethod(id);
        reload();
      }}
    />
  );
}

function NotificationsCard() {
  const { t } = useTranslation();
  const [settings, setSettings] = useState<NotificationSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState<ChannelKey | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchSettings = useCallback(() => {
    setLoading(true);
    setLoadError(false);
    getNotificationSettings()
      .then((data) => {
        setSettings(data);
      })
      .catch((err) => {
        setLoadError(true);
        if (isNonAuthError(err)) {
          toastError(err, t);
        }
      })
      .finally(() => {
        setLoading(false);
      });
  }, [t]);

  useEffect(() => {
    fetchSettings();
  }, [fetchSettings]);

  const update = <K extends keyof NotificationSettings>(
    key: K,
    value: NotificationSettings[K]
  ) => {
    setSettings((prev) => (prev ? { ...prev, [key]: value } : prev));
  };

  const handleSave = async () => {
    if (!settings) return;
    setSaving(true);
    setError(null);
    try {
      const saved = await updateNotificationSettings(settings);
      setSettings(saved);
      toast({ title: t("notifications.savedToast") });
    } catch (err: unknown) {
      const detail =
        (err as { response?: { data?: { detail?: string } } })?.response?.data
          ?.detail ?? t("notifications.saveFailed");
      setError(detail);
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async (channel: ChannelKey) => {
    if (!settings) return;
    setTesting(channel);
    setError(null);
    try {
      const saved = await updateNotificationSettings(settings);
      setSettings(saved);
      await testNotificationChannel(channel);
      toast({ title: t("notifications.testSentToast") });
    } catch (err: unknown) {
      const detail =
        (err as { response?: { data?: { detail?: string } } })?.response?.data
          ?.detail ?? t("notifications.testFailed");
      setError(detail);
    } finally {
      setTesting(null);
    }
  };

  if (loading) {
    return (
      <div
        className="h-56 rounded-xl border border-border bg-card/70 animate-pulse"
        role="status"
        aria-live="polite"
        aria-label={t("notifications.loading")}
      />
    );
  }

  if (loadError || !settings) {
    return (
      <ErrorBanner
        title={t("errors.loadFailed")}
        retryLabel={t("errors.retry")}
        onRetry={fetchSettings}
      />
    );
  }

  const emailEnabled = settings.reminder_email_enabled;
  const telegramEnabled = settings.reminder_telegram_enabled;

  return (
    <Card>
      <CardContent className="space-y-6">
        <div className="flex items-center justify-between gap-4 border-b border-border pb-5">
          <div className="space-y-0.5">
            <Label className="text-foreground">
              {t("notifications.masterSwitch")}
            </Label>
            <p className="text-xs text-muted-foreground">
              {t("notifications.masterSwitchDescription")}
            </p>
          </div>
          <Switch
            checked={settings.reminders_enabled}
            onCheckedChange={(v) => update("reminders_enabled", v)}
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-[120px_140px_minmax(0,1fr)]">
          <div className="space-y-1.5">
            <Label className="text-text-secondary">
              {t("notifications.reminderDays")}
            </Label>
            <Input
              type="number"
              min={1}
              max={90}
              value={settings.reminder_days}
              onChange={(e) => update("reminder_days", Number(e.target.value))}
              className="tabular-nums"
            />
          </div>

          <div className="space-y-1.5">
            <Label className="text-text-secondary">
              {t("notifications.reminderTime")}
            </Label>
            <Input
              type="time"
              step={60}
              value={settings.reminder_time.slice(0, 5)}
              onChange={(e) =>
                update("reminder_time", e.target.value.slice(0, 5))
              }
              className="tabular-nums"
            />
          </div>

          <div className="space-y-1.5">
            <Label className="text-text-secondary">
              {t("notifications.timezone")}
            </Label>
            <Select
              value={settings.timezone}
              onValueChange={(v) => {
                if (v) update("timezone", v);
              }}
            >
              <SelectTrigger>
                <SelectValue
                  label={
                    TIMEZONES.find((z) => z.value === settings.timezone)
                      ?.label ?? settings.timezone
                  }
                />
              </SelectTrigger>
              <SelectContent>
                {TIMEZONES.map((z) => (
                  <SelectItem key={z.value} value={z.value}>
                    {z.label}
                  </SelectItem>
                ))}
                {!TIMEZONES.some((z) => z.value === settings.timezone) && (
                  <SelectItem value={settings.timezone}>
                    {settings.timezone}
                  </SelectItem>
                )}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="space-y-4 rounded-xl border border-border bg-muted/35 p-4">
          <div className="flex items-center justify-between">
            <Label className="text-foreground">
              {t("notifications.emailChannel")}
            </Label>
            <Switch
              checked={emailEnabled}
              onCheckedChange={(v) => update("reminder_email_enabled", v)}
            />
          </div>
          {emailEnabled && (
            <div className="grid grid-cols-1 gap-3 border-t border-border/80 pt-3 sm:grid-cols-2">
              <div className="space-y-1 sm:col-span-2">
                <Label className="text-text-secondary">
                  {t("notifications.smtpHost")}
                </Label>
                <Input
                  value={settings.smtp_host ?? ""}
                  onChange={(e) => update("smtp_host", e.target.value)}
                  placeholder="smtp.example.com"
                  className="bg-card"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-text-secondary">
                  {t("notifications.smtpPort")}
                </Label>
                <Input
                  type="number"
                  value={settings.smtp_port ?? ""}
                  onChange={(e) =>
                    update(
                      "smtp_port",
                      e.target.value ? Number(e.target.value) : null
                    )
                  }
                  placeholder="587"
                  className="bg-card tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-text-secondary">
                  {t("notifications.smtpUser")}
                </Label>
                <Input
                  value={settings.smtp_user ?? ""}
                  onChange={(e) => update("smtp_user", e.target.value)}
                  placeholder="you@example.com"
                  className="bg-card"
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label className="text-text-secondary">
                  {t("notifications.smtpPassword")}
                </Label>
                <Input
                  type="password"
                  value={settings.smtp_password ?? ""}
                  onChange={(e) => update("smtp_password", e.target.value)}
                  placeholder="••••••••"
                  className="bg-card"
                />
              </div>
              <div className="sm:col-span-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handleTest("email")}
                  disabled={testing === "email"}
                >
                  {testing === "email"
                    ? t("notifications.testing")
                    : t("notifications.sendTest")}
                </Button>
              </div>
            </div>
          )}
        </div>

        <div className="space-y-4 rounded-xl border border-border bg-muted/35 p-4">
          <div className="flex items-center justify-between">
            <Label className="text-foreground">
              {t("notifications.telegramChannel")}
            </Label>
            <Switch
              checked={telegramEnabled}
              onCheckedChange={(v) => update("reminder_telegram_enabled", v)}
            />
          </div>
          {telegramEnabled && (
            <div className="grid grid-cols-1 gap-3 border-t border-border/80 pt-3">
              <div className="space-y-1">
                <Label className="text-text-secondary">
                  {t("notifications.telegramBotToken")}
                </Label>
                <Input
                  value={settings.telegram_bot_token ?? ""}
                  onChange={(e) => update("telegram_bot_token", e.target.value)}
                  placeholder="123456:ABC-DEF..."
                  className="bg-card"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-text-secondary">
                  {t("notifications.telegramChatId")}
                </Label>
                <Input
                  value={settings.telegram_chat_id ?? ""}
                  onChange={(e) => update("telegram_chat_id", e.target.value)}
                  placeholder="123456789"
                  className="bg-card tabular-nums"
                />
              </div>
              <div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handleTest("telegram")}
                  disabled={testing === "telegram"}
                >
                  {testing === "telegram"
                    ? t("notifications.testing")
                    : t("notifications.sendTest")}
                </Button>
              </div>
            </div>
          )}
        </div>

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

        <div className="flex justify-end border-t border-border pt-4">
          <Button onClick={handleSave} disabled={saving}>
            {saving ? t("notifications.saving") : t("notifications.save")}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
