import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import {
  Pie,
  PieChart,
  ResponsiveContainer,
  Sector,
  Tooltip,
} from "recharts";
import type { PieSectorShapeProps } from "recharts";
import type {
  AmortizationPeriod,
  DimensionBreakdownItem,
  StatisticsBreakdowns,
} from "@/api/types";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import {
  CHART_COLORS,
  formatBaseAmount,
  formatCycleBucketLabel,
  pickPeriodAmount,
} from "./helpers";

export type BreakdownDimension =
  | "category"
  | "payment_method"
  | "currency"
  | "cycle";

interface DimensionBreakdownProps {
  breakdowns: StatisticsBreakdowns;
  activeDimension: BreakdownDimension;
  onDimensionChange: (dim: BreakdownDimension) => void;
  baseCurrency: string;
  period: AmortizationPeriod;
  activeFilterKey: string | null;
  onToggleFilterItem: (
    dimension: BreakdownDimension,
    item: DimensionBreakdownItem
  ) => void;
}

interface PieDatum {
  key: string;
  name: string;
  value: number;
  percentage: number;
  count: number;
  raw: DimensionBreakdownItem;
}

export function DimensionBreakdown({
  breakdowns,
  activeDimension,
  onDimensionChange,
  baseCurrency,
  period,
  activeFilterKey,
  onToggleFilterItem,
}: DimensionBreakdownProps) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;
  const fmt = (value: number) => formatBaseAmount(value, baseCurrency, locale);

  const items: DimensionBreakdownItem[] = useMemo(() => {
    switch (activeDimension) {
      case "payment_method":
        return breakdowns.by_payment_method;
      case "currency":
        return breakdowns.by_currency;
      case "cycle":
        return breakdowns.by_cycle;
      default:
        return breakdowns.by_category;
    }
  }, [activeDimension, breakdowns]);

  const chartData: PieDatum[] = useMemo(() => {
    return items.map((item) => {
      let name: string;
      if (activeDimension === "category" && item.key === "uncategorized") {
        name = t("statistics.uncategorized");
      } else if (activeDimension === "cycle") {
        name = formatCycleBucketLabel(item.key, t);
      } else {
        name = item.label ?? t("statistics.uncategorized");
      }
      return {
        key: item.key,
        name,
        value: pickPeriodAmount(item, period),
        percentage: item.percentage,
        count: item.count,
        raw: item,
      };
    });
  }, [items, activeDimension, period, t]);

  return (
    <Card>
      <CardHeader className="space-y-3">
        <div>
          <CardTitle>{t("statistics.categoryDistribution")}</CardTitle>
          <CardDescription>
            {t("statistics.distributionSubtitle")}
          </CardDescription>
        </div>

        <Tabs
          value={activeDimension}
          onValueChange={(val) => onDimensionChange(val as BreakdownDimension)}
        >
          <TabsList className="w-full sm:w-fit">
            <TabsTrigger value="category" className="px-2.5">
              {t("statistics.dimCategory")}
            </TabsTrigger>
            <TabsTrigger value="payment_method" className="px-2.5">
              {t("statistics.dimPaymentMethod")}
            </TabsTrigger>
            <TabsTrigger value="currency" className="px-2.5">
              {t("statistics.dimCurrency")}
            </TabsTrigger>
            <TabsTrigger value="cycle" className="px-2.5">
              {t("statistics.dimCycle")}
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </CardHeader>

      <CardContent>
        {chartData.length > 0 ? (
          <>
            <ResponsiveContainer width="100%" height={240}>
              <PieChart>
                <Pie
                  data={chartData}
                  cx="50%"
                  cy="50%"
                  innerRadius={62}
                  outerRadius={96}
                  paddingAngle={2}
                  dataKey="value"
                  nameKey="name"
                  animationDuration={250}
                  cursor="pointer"
                  onClick={(_, index) => {
                    const target = chartData[index];
                    if (target) {
                      onToggleFilterItem(activeDimension, target.raw);
                    }
                  }}
                  shape={(props: PieSectorShapeProps, index: number) => {
                    const datum = chartData[index];
                    const isSelected =
                      activeFilterKey != null && datum?.key === activeFilterKey;
                    const dimmed =
                      activeFilterKey != null && !isSelected;
                    return (
                      <Sector
                        {...props}
                        fill={CHART_COLORS[index % CHART_COLORS.length]}
                        fillOpacity={dimmed ? 0.35 : 1}
                        stroke="var(--card)"
                        strokeWidth={2}
                      />
                    );
                  }}
                />
                <Tooltip
                  formatter={(value) => fmt(Number(value))}
                  contentStyle={{
                    backgroundColor: "var(--popover)",
                    border: "1px solid var(--border)",
                    borderRadius: "var(--radius)",
                    color: "var(--popover-foreground)",
                    fontSize: "12px",
                  }}
                  itemStyle={{
                    color: "var(--popover-foreground)",
                  }}
                  labelStyle={{
                    color: "var(--foreground)",
                    fontWeight: 600,
                  }}
                />
              </PieChart>
            </ResponsiveContainer>

            <ul className="mt-3 divide-y divide-border/70">
              {chartData.map((item, i) => {
                const isSelected = activeFilterKey === item.key;
                return (
                  <li key={item.key} className="py-1 first:pt-0 last:pb-0">
                    <button
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() =>
                        onToggleFilterItem(activeDimension, item.raw)
                      }
                      className={cn(
                        "flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left text-sm transition-[color,background-color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        isSelected
                          ? "bg-primary-subtle font-medium text-foreground"
                          : "hover:bg-muted/60"
                      )}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <span
                          className="size-2.5 shrink-0 rounded-full"
                          style={{
                            backgroundColor:
                              CHART_COLORS[i % CHART_COLORS.length],
                          }}
                          aria-hidden="true"
                        />
                        <span
                          className="truncate text-foreground"
                          title={item.name}
                        >
                          {item.name}
                        </span>
                        <span className="shrink-0 font-variant-numeric tabular-nums text-xs text-muted-foreground">
                          ({item.count})
                        </span>
                      </span>

                      <span className="shrink-0 font-variant-numeric tabular-nums text-text-secondary">
                        <span className="text-muted-foreground">
                          {item.percentage.toFixed(0)}%
                        </span>
                        <span className="mx-1.5 text-border-strong">·</span>
                        <span className="font-medium text-foreground">
                          {fmt(item.value)}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        ) : (
          <p className="py-12 text-center text-sm text-muted-foreground">
            {t("statistics.noData")}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
