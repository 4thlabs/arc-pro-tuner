import { describe, expect, it } from "vitest";
import { EXPORT_REMINDER_DAYS, reminderOf, reminderText } from "#modules/backup/helpers/reminder.ts";

const now = new Date("2026-12-20T12:00:00.000Z");
const daysAgo = (days: number) => new Date(now.getTime() - days * 24 * 60 * 60 * 1000);

describe("reminderOf", () => {
  it("says nothing when there is no data to lose", () => {
    expect(reminderOf({ hasData: false, lastExportAt: null, persistence: "best-effort" }, now)).toBeNull();
  });

  it("reminds when the data was never exported, or long ago", () => {
    expect(reminderOf({ hasData: true, lastExportAt: null, persistence: "persisted" }, now)).toEqual({
      daysSinceExport: null,
      unprotected: false,
    });
    expect(reminderOf({ hasData: true, lastExportAt: daysAgo(EXPORT_REMINDER_DAYS), persistence: "persisted" }, now))
      .toEqual({ daysSinceExport: EXPORT_REMINDER_DAYS, unprotected: false });
  });

  it("waits after a recent export, unless the browser may clear the data", () => {
    expect(reminderOf({ hasData: true, lastExportAt: daysAgo(2), persistence: "persisted" }, now)).toBeNull();
    expect(reminderOf({ hasData: true, lastExportAt: daysAgo(2), persistence: "unsupported" }, now)).toEqual({
      daysSinceExport: 2,
      unprotected: true,
    });
  });

  it("does not count the browser as unprotected before it was asked", () => {
    expect(reminderOf({ hasData: true, lastExportAt: daysAgo(2), persistence: null }, now)).toBeNull();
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
