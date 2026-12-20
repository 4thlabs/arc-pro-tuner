import { describe, expect, it } from "vitest";
import { EXPORT_REMINDER_DAYS, reminderOf, reminderText } from "#modules/backup/helpers/reminder.ts";

const now = new Date("2026-12-20T12:00:00.000Z");
const daysAgo = (days: number) => new Date(now.getTime() - days * 24 * 60 * 60 * 1000);

type ReminderInput = Parameters<typeof reminderOf>[0];

/** A loaded storage, with data, exported 2 days ago, in a persistent browser; `overrides` change it. */
const input = (overrides: Partial<ReminderInput> = {}): ReminderInput => ({
  loaded: true,
  hasData: true,
  lastExportAt: daysAgo(2),
  persistence: "persisted",
  ...overrides,
});

describe("reminderOf", () => {
  it("says nothing when there is no data to lose", () => {
    expect(reminderOf(input({ hasData: false, lastExportAt: null, persistence: "best-effort" }), now)).toBeNull();
  });

  it("waits until the storage was read", () => {
    expect(reminderOf(input({ loaded: false, lastExportAt: null, persistence: null }), now)).toBeNull();
  });

  it("reminds when the data was never exported, or long ago", () => {
    expect(reminderOf(input({ lastExportAt: null }), now)).toEqual({ daysSinceExport: null, unprotected: false });
    expect(reminderOf(input({ lastExportAt: daysAgo(EXPORT_REMINDER_DAYS) }), now)).toEqual({
      daysSinceExport: EXPORT_REMINDER_DAYS,
      unprotected: false,
    });
  });

  it("waits after a recent export, unless the browser may clear the data", () => {
    expect(reminderOf(input(), now)).toBeNull();
    expect(reminderOf(input({ persistence: "unsupported" }), now)).toEqual({ daysSinceExport: 2, unprotected: true });
  });

  it("is due after an export dated in the future, and counts no negative days", () => {
    expect(reminderOf(input({ lastExportAt: daysAgo(-3) }), now)).toEqual({ daysSinceExport: 0, unprotected: false });
  });

  it("does not count the browser as unprotected before it was asked", () => {
    expect(reminderOf(input({ persistence: null }), now)).toBeNull();
  });
});

describe("reminderText", () => {
  it("says when the data was last exported", () => {
    expect(reminderText({ daysSinceExport: null, unprotected: false })).toBe(
      "Your data is only in this browser (never exported): export it to back it up.",
    );
    expect(reminderText({ daysSinceExport: 1, unprotected: true })).toBe(
      "Your data is only in this browser, which may clear it (last exported 1 day ago). " +
        "Install the app, and export now and then.",
    );
  });
});
