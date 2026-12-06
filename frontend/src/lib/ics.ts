import type { Subscription } from "../api/types.ts";
import {
  daysInMonth,
  parseISODate,
  projectRangeEvents,
  toISODate,
} from "./calendar.ts";

// Exports 12 months of explicit all-day VALUE=DATE events instead of RRULE to avoid
// client-specific month-end (29/30/31) drift across Apple, Google, and Outlook calendars.
// See ADR 2026-12-07-calendar-enhancement.

export interface IcsBuildOptions {
  today: Date;
  reminderDays: number;
  baseCurrency: string;
  months?: number;
  calendarName?: string;
}

export function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r\n/g, "\\n")
    .replace(/\r/g, "\\n")
    .replace(/\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
}

const textEncoder = new TextEncoder();

/** Fold an RFC 5545 content line so each folded segment is <= 75 UTF-8 octets. */
export function foldIcsLine(line: string): string {
  if (textEncoder.encode(line).length <= 75) return line;
  const segments: string[] = [];
  let current = "";
  let currentBytes = 0;
  let limit = 75;

  for (const ch of line) {
    const chBytes = textEncoder.encode(ch).length;
    if (currentBytes + chBytes > limit && current.length > 0) {
      segments.push(current);
      current = " " + ch;
      currentBytes = 1 + chBytes;
      limit = 75;
    } else {
      current += ch;
      currentBytes += chBytes;
    }
  }
  if (current.length > 0) {
    segments.push(current);
  }
  return segments.join("\r\n");
}

function compactISODate(iso: string): string {
  return iso.replace(/-/g, "");
}

function nextCompactISODate(iso: string): string {
  const date = parseISODate(iso);
  const next = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);
  return compactISODate(toISODate(next));
}

function formatUtcTimestamp(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  const hh = String(date.getUTCHours()).padStart(2, "0");
  const mm = String(date.getUTCMinutes()).padStart(2, "0");
  const ss = String(date.getUTCSeconds()).padStart(2, "0");
  return `${y}${m}${d}T${hh}${mm}${ss}Z`;
}

function formatPlainAmount(price: number, currency: string): string {
  const fixed = Number.isInteger(price) ? String(price) : price.toFixed(2);
  return `${currency} ${fixed}`;
}

export function buildIcsContent(
  subscriptions: readonly Subscription[],
  options: IcsBuildOptions
): { content: string; eventCount: number } {
  const months = Math.max(1, Math.floor(options.months ?? 12));
  const rangeStart = new Date(
    options.today.getFullYear(),
    options.today.getMonth(),
    options.today.getDate()
  );
  const endMonthAnchor = new Date(
    options.today.getFullYear(),
    options.today.getMonth() + months - 1,
    1
  );
  const rangeEnd = new Date(
    endMonthAnchor.getFullYear(),
    endMonthAnchor.getMonth(),
    daysInMonth(endMonthAnchor.getFullYear(), endMonthAnchor.getMonth())
  );

  const events = projectRangeEvents(subscriptions, rangeStart, rangeEnd, {
    today: options.today,
    reminderDays: options.reminderDays,
    baseCurrency: options.baseCurrency,
  });

  const dtstamp = formatUtcTimestamp(options.today);
  const calName = options.calendarName ?? "SubPilot Renewals";
  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//SubPilot//Subscription Calendar//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeIcsText(calName)}`,
  ];

  for (const event of events) {
    const sub = event.subscription;
    const compactStart = compactISODate(event.billingDate);
    const compactEnd = nextCompactISODate(event.billingDate);
    const amountText = formatPlainAmount(sub.price, sub.currency);
    const summaryPrefix = sub.status === "trial" ? "[Trial] " : "";
    const summary = `${summaryPrefix}${sub.name} (${amountText})`;

    const descParts: string[] = [
      `Amount: ${amountText}`,
      `Payment Method: ${sub.payment_method.name}`,
    ];
    if (sub.category) {
      descParts.push(`Category: ${sub.category.name}`);
    }
    if (sub.status === "trial") {
      descParts.push("Status: Trial");
    } else if (!sub.auto_renew) {
      descParts.push("Renewal: Manual");
    }
    if (sub.notes && sub.notes.trim()) {
      descParts.push(`Notes: ${sub.notes.trim()}`);
    }

    lines.push("BEGIN:VEVENT");
    lines.push(`UID:subpilot-${sub.id}-${compactStart}@subpilot`);
    lines.push(`DTSTAMP:${dtstamp}`);
    lines.push(`DTSTART;VALUE=DATE:${compactStart}`);
    lines.push(`DTEND;VALUE=DATE:${compactEnd}`);
    lines.push(`SUMMARY:${escapeIcsText(summary)}`);
    lines.push(`DESCRIPTION:${escapeIcsText(descParts.join("\n"))}`);
    if (sub.category) {
      lines.push(`CATEGORIES:${escapeIcsText(sub.category.name)}`);
    }

    if (sub.reminder_enabled && event.effectiveReminderDays > 0) {
      lines.push("BEGIN:VALARM");
      lines.push("ACTION:DISPLAY");
      lines.push(`TRIGGER:-P${event.effectiveReminderDays}D`);
      lines.push(`DESCRIPTION:${escapeIcsText(summary)}`);
      lines.push("END:VALARM");
    }

    lines.push("END:VEVENT");
  }

  lines.push("END:VCALENDAR");

  const folded = lines.map(foldIcsLine).join("\r\n") + "\r\n";
  return { content: folded, eventCount: events.length };
}

export function downloadIcsFile(content: string, filename: string): void {
  const blob = new Blob([content], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
