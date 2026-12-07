export interface TokenResponse {
  access_token: string;
  refresh_token: string;
  token_type: string;
}

export interface UserResponse {
  id: number;
  email: string;
  is_active: boolean;
  locale: string;
  base_currency: string;
  created_at: string;
}

export interface AuthError {
  detail: string;
}

export type CycleUnit = "day" | "week" | "month" | "year";
export type SubscriptionStatus = "active" | "cancelled" | "trial";

export interface Category {
  id: number;
  user_id: number;
  name: string;
  created_at: string;
}

export interface PaymentMethod {
  id: number;
  user_id: number;
  name: string;
  created_at: string;
}

export interface CategoryBrief {
  id: number;
  name: string;
}

export interface PaymentMethodBrief {
  id: number;
  name: string;
}

export interface Subscription {
  id: number;
  user_id: number;
  name: string;
  price: number;
  currency: string;
  cycle_count: number;
  cycle_unit: CycleUnit;
  category: CategoryBrief | null;
  payment_method: PaymentMethodBrief;
  status: SubscriptionStatus;
  start_date: string;
  next_billing_date: string | null;
  acknowledged_billing_date: string | null;
  auto_renew: boolean;
  reminder_enabled: boolean;
  reminder_mode: "default" | "custom";
  reminder_days: number | null;
  notes: string | null;
  logo_url: string | null;
  created_at: string;
  updated_at: string | null;
  converted_price: number | null;
}

export interface SubscriptionCreate {
  name: string;
  price: number;
  currency?: string;
  cycle_count: number;
  cycle_unit: CycleUnit;
  category_id?: number | null;
  payment_method_id: number;
  status?: SubscriptionStatus;
  start_date: string;
  next_billing_date?: string;
  auto_renew?: boolean;
  reminder_enabled?: boolean;
  reminder_mode?: "default" | "custom";
  reminder_days?: number | null;
  notes?: string | null;
  logo_url?: string | null;
}

export interface SubscriptionUpdate {
  name?: string;
  price?: number;
  currency?: string;
  cycle_count?: number;
  cycle_unit?: CycleUnit;
  category_id?: number | null;
  payment_method_id?: number;
  status?: SubscriptionStatus;
  start_date?: string;
  next_billing_date?: string;
  auto_renew?: boolean;
  reminder_enabled?: boolean;
  reminder_mode?: "default" | "custom";
  reminder_days?: number | null;
  notes?: string | null;
  logo_url?: string | null;
}

export interface SubscriptionBrief {
  name: string;
  amount: number;
}

export interface SubscriptionStats {
  total_monthly: number;
  total_yearly: number;
  by_category: Record<string, number>;
  count: number;
  due_soon: Subscription[];
  base_currency: string;
  avg_monthly: number;
  most_expensive: SubscriptionBrief | null;
  cheapest: SubscriptionBrief | null;
  top3_percentage: number;
  monthly_prices: SubscriptionBrief[];
}

export interface ForecastChargeItem {
  subscription_id: number;
  name: string;
  billing_date: string;
  amount: number;
}

export interface MonthlyForecast {
  year_month: string;
  total: number;
  items: ForecastChargeItem[];
}

export interface SubscriptionForecast {
  base_currency: string;
  months: MonthlyForecast[];
  next_30_days_total: number;
}

export interface LogoCandidate {
  thumbnail: string;
  image: string;
  width: number | null;
  height: number | null;
}

export interface NotificationSettings {
  reminders_enabled: boolean;
  reminder_days: number;
  reminder_time: string;
  timezone: string;
  reminder_email_enabled: boolean;
  reminder_telegram_enabled: boolean;
  telegram_chat_id: string | null;
  telegram_bot_token: string | null;
  smtp_host: string | null;
  smtp_port: number | null;
  smtp_user: string | null;
  smtp_password: string | null;
}

export type NotificationSettingsUpdate = Partial<NotificationSettings>;

export type BillingCycleBucket =
  | "daily"
  | "weekly"
  | "monthly"
  | "quarterly"
  | "yearly"
  | "custom";

export type AmortizationPeriod = "daily" | "monthly" | "yearly";

export interface StatisticsQuery {
  category_id?: number;
  uncategorized?: boolean;
  payment_method_id?: number;
  currency?: string;
  billing_cycle?: BillingCycleBucket;
  include_trial?: boolean;
  auto_renew?: boolean;
  forecast_months?: 6 | 12;
}

export interface PortfolioOverview {
  total_count: number;
  active_count: number;
  trial_count: number;
  cancelled_count: number;
  cancelled_monthly_saved: number;
  trial_monthly_potential: number;
}

export interface PeakMonthSummary {
  year_month: string;
  total: number;
}

export interface SubscriptionHighlight {
  subscription_id: number;
  name: string;
  monthly_amount: number;
}

export interface StatisticsSummary {
  count: number;
  total_monthly: number;
  total_yearly: number;
  total_daily: number;
  avg_monthly: number;
  top3_percentage: number;
  auto_renew_count: number;
  auto_renew_monthly: number;
  manual_renew_count: number;
  manual_renew_monthly: number;
  peak_month: PeakMonthSummary | null;
  next_30_days_total: number;
  most_expensive: SubscriptionHighlight | null;
  cheapest: SubscriptionHighlight | null;
}

export interface DimensionBreakdownItem {
  key: string;
  id: number | null;
  label: string | null;
  monthly_amount: number;
  yearly_amount: number;
  daily_amount: number;
  percentage: number;
  count: number;
}

export interface StatisticsBreakdowns {
  by_category: DimensionBreakdownItem[];
  by_payment_method: DimensionBreakdownItem[];
  by_currency: DimensionBreakdownItem[];
  by_cycle: DimensionBreakdownItem[];
}

export interface StackCategoryMeta {
  key: string;
  label: string | null;
  color_index: number;
}

export interface ForecastCategoryAmount {
  key: string;
  label: string | null;
  amount: number;
}

export interface StatisticsForecastItem {
  subscription_id: number;
  name: string;
  logo_url: string | null;
  billing_date: string;
  amount: number;
  original_price: number;
  currency: string;
  cycle_count: number;
  cycle_unit: CycleUnit;
  category_key: string;
  category_name: string | null;
  auto_renew: boolean;
  status: SubscriptionStatus;
}

export interface StatisticsForecastMonth {
  year_month: string;
  total: number;
  by_category: ForecastCategoryAmount[];
  items: StatisticsForecastItem[];
}

export interface StatisticsForecast {
  months_count: number;
  months: StatisticsForecastMonth[];
  stack_categories: StackCategoryMeta[];
}

export interface RankingItem {
  subscription_id: number;
  name: string;
  logo_url: string | null;
  category_key: string;
  category_name: string | null;
  payment_method_name: string;
  status: SubscriptionStatus;
  auto_renew: boolean;
  price: number;
  currency: string;
  cycle_count: number;
  cycle_unit: CycleUnit;
  billing_cycle: BillingCycleBucket;
  converted_price: number;
  monthly_amount: number;
  yearly_amount: number;
  daily_amount: number;
  share_percentage: number;
  next_billing_date: string | null;
}

export interface StatisticsFilters {
  category_id: number | null;
  uncategorized: boolean;
  payment_method_id: number | null;
  currency: string | null;
  billing_cycle: BillingCycleBucket | null;
  include_trial: boolean;
  auto_renew: boolean | null;
  forecast_months: number;
}

export interface StatisticsOverview {
  base_currency: string;
  applied_filters: StatisticsFilters;
  portfolio: PortfolioOverview;
  summary: StatisticsSummary;
  breakdowns: StatisticsBreakdowns;
  forecast: StatisticsForecast;
  ranking: RankingItem[];
}

export type RenewalSource = "manual" | "auto";
export type RenewalMode = "cycle" | "duration" | "date";
export type RenewalAnchor = "billing_date" | "today";

export interface RenewalCreate {
  mode: RenewalMode;
  anchor?: RenewalAnchor;
  period_count?: number;
  period_unit?: CycleUnit;
  target_date?: string;
  paid_at?: string;
  amount?: number;
  currency?: string;
  payment_method_id?: number;
  notes?: string | null;
}

export interface RenewalUpdate {
  paid_at?: string;
  amount?: number;
  currency?: string;
  payment_method_id?: number | null;
  notes?: string | null;
}

export interface RenewalRecord {
  id: number;
  subscription_id: number;
  source: RenewalSource;
  paid_at: string;
  amount: number;
  currency: string;
  converted_amount: number;
  payment_method_id: number | null;
  payment_method_name: string | null;
  period_count: number | null;
  period_unit: CycleUnit | null;
  previous_billing_date: string | null;
  new_billing_date: string;
  notes: string | null;
  created_at: string;
  updated_at: string | null;
  can_revert_billing_date: boolean;
}

export interface RenewalHistoryResponse {
  records: RenewalRecord[];
  total_count: number;
  total_spent: number;
  base_currency: string;
}

export interface RenewSubscriptionResponse {
  subscription: Subscription;
  record: RenewalRecord;
}

export interface DeleteRenewalResponse {
  subscription: Subscription;
  reverted: boolean;
}
