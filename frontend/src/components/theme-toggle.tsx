import { useTranslation } from "react-i18next";
import { useTheme } from "@/theme-hook";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sun, Moon, Monitor, Check } from "lucide-react";
import { cn } from "@/lib/utils";

export default function ThemeToggle({
  align = "end",
  side = "bottom",
  showLabel = false,
  className,
}: {
  align?: "start" | "center" | "end";
  side?: "top" | "bottom" | "left" | "right";
  showLabel?: boolean;
  className?: string;
}) {
  const { t } = useTranslation();
  const { theme, setTheme, resolvedTheme } = useTheme();

  const themes = [
    { value: "light", label: t("theme.light"), icon: Sun },
    { value: "dark", label: t("theme.dark"), icon: Moon },
    { value: "system", label: t("theme.system"), icon: Monitor },
  ] as const;

  const CurrentIcon =
    themes.find((th) => th.value === resolvedTheme)?.icon ??
    themes.find((th) => th.value === "system")!.icon;

  const currentLabel =
    themes.find((th) => th.value === theme)?.label ?? t("theme.system");

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={cn(
          "inline-flex items-center justify-center gap-2 rounded-lg text-sm text-text-secondary transition-[color,background-color] duration-150 outline-none hover:bg-sidebar-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
          showLabel ? "h-9 w-full justify-start px-2.5" : "size-8",
          className
        )}
        aria-label={t("theme.toggleLabel")}
      >
        <CurrentIcon className="size-4 shrink-0" />
        {showLabel && <span className="truncate">{currentLabel}</span>}
      </DropdownMenuTrigger>
      <DropdownMenuContent align={align} side={side}>
        {themes.map(({ value, label, icon: Icon }) => (
          <DropdownMenuItem
            key={value}
            className={cn(
              "flex items-center gap-2",
              theme === value && "font-medium text-foreground"
            )}
            aria-checked={theme === value}
            role="menuitemradio"
            onClick={() => setTheme(value)}
          >
            <Icon className="size-4" />
            <span>{label}</span>
            {theme === value && (
              <Check className="ml-auto size-3.5 text-primary" aria-hidden="true" />
            )}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
