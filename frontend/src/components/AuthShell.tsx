import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Logo } from "@/components/Logo";
import ThemeToggle from "@/components/theme-toggle";

interface AuthShellProps {
  title: string;
  subtitle: string;
  children: ReactNode;
}

export default function AuthShell({
  title,
  subtitle,
  children,
}: AuthShellProps) {
  const { t } = useTranslation();

  return (
    <div className="grid min-h-dvh grid-cols-1 bg-background lg:grid-cols-12">
      {/* Editorial Midnight Indigo cover panel — same-hue lavender tints on deep indigo for >= 4.5:1 contrast. */}
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-[#1e1b4b] p-10 text-[#f1f2f8] lg:col-span-5 lg:flex xl:p-14">
        {/* Subtle geometric radar rings in same-hue low-contrast linework */}
        <svg
          aria-hidden="true"
          viewBox="0 0 400 400"
          className="pointer-events-none absolute -right-24 -bottom-24 size-[420px] text-[#35307a]"
          fill="none"
        >
          <circle cx="200" cy="200" r="180" stroke="currentColor" strokeWidth="1" />
          <circle cx="200" cy="200" r="128" stroke="currentColor" strokeWidth="1" />
          <circle cx="200" cy="200" r="76" stroke="currentColor" strokeWidth="1" />
          <path d="M200 200L328 72" stroke="currentColor" strokeWidth="1.25" />
          <circle cx="200" cy="200" r="5" fill="currentColor" />
        </svg>

        <div className="relative flex items-center gap-2.5">
          <Logo variant="inverted" />
          <span className="font-heading text-lg font-semibold tracking-[-0.01em] text-[#ffffff]">
            {t("layout.appName")}
          </span>
        </div>

        <div className="relative max-w-sm">
          <h2 className="font-heading text-3xl font-bold leading-tight tracking-[-0.02em] text-[#ffffff]">
            {t("auth.brandHeadline")}
          </h2>
          <p className="mt-4 text-sm leading-relaxed text-[#d5d2ff]">
            {t("auth.brandBody")}
          </p>
        </div>

        <p className="relative text-xs font-medium tracking-wider text-[#bdb8f7]">
          {t("auth.brandFooter")}
        </p>
      </aside>

      {/* Form canvas */}
      <div className="relative flex flex-col justify-center px-6 py-12 sm:px-10 lg:col-span-7">
        <div className="absolute top-4 right-4 sm:top-6 sm:right-6">
          <ThemeToggle />
        </div>

        <div className="mx-auto w-full max-w-sm">
          <div className="mb-8 flex items-center gap-2.5 lg:hidden">
            <Logo />
            <span className="font-heading text-lg font-semibold tracking-[-0.01em] text-foreground">
              {t("layout.appName")}
            </span>
          </div>

          <h1 className="font-heading text-2xl font-bold leading-tight tracking-[-0.02em] text-foreground">
            {title}
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
            {subtitle}
          </p>

          <div className="mt-7">{children}</div>
        </div>
      </div>
    </div>
  );
}
