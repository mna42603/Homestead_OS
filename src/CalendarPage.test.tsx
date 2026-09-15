// @vitest-environment jsdom

import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CalendarPage } from "./CalendarPage";
import { initializeContextAuthority } from "./contextModel";
import { createEvent } from "./eventRepository";

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 8, 13, 23, 30));
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  sessionStorage.clear();
  document.body.innerHTML = "";
  initializeContextAuthority(localStorage);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => { await act(async () => root.unmount()); vi.useRealTimers(); });

describe("Calendar event form", () => {
  it("keeps event essentials visible and places optional planning controls in a collapsed disclosure", async () => {
    await act(async () => root.render(<CalendarPage />));
    const addEvent = [...document.querySelectorAll("button")].find((button) => button.textContent?.includes("Create event"));
    await act(async () => addEvent?.click());

    const dialog = document.querySelector<HTMLElement>('.event-form[role="dialog"]');
    expect(dialog?.getAttribute("aria-modal")).toBe("true");
    expect(dialog?.getAttribute("aria-labelledby")).toBe("calendar-event-form-title");
    expect(document.getElementById("calendar-event-form-title")?.textContent).toBe("Add to calendar");
    expect(document.body.textContent).toContain("Add the event, where it happens, and when it starts.");
    expect([...document.querySelectorAll<HTMLInputElement>('input[type="date"]')].some(input => input.value === "2026-09-13")).toBe(true);
    expect(document.querySelector<HTMLInputElement>('input[required][aria-describedby="event-title-guidance"]')).toBeTruthy();
    const advanced = document.querySelector<HTMLDetailsElement>("details.event-form-advanced");
    expect(advanced?.open).toBe(false);
    expect(advanced?.querySelector("summary")?.textContent).toContain("More planning options");
    expect(advanced?.textContent).toContain("Visibility");
    expect(advanced?.textContent).toContain("Reminder");
    expect(advanced?.textContent).toContain("Repeats");
  });

  it("dismisses the event form with Escape and returns focus to its trigger", async () => {
    await act(async () => root.render(<CalendarPage />));
    const addEvent = [...document.querySelectorAll("button")].find((button) => button.textContent?.includes("Create event"));
    expect(addEvent).toBeTruthy();

    await act(async () => addEvent?.click());
    expect(document.querySelector(".event-form")).toBeTruthy();

    await act(async () => window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    expect(document.querySelector(".event-form")).toBeNull();
    expect(document.activeElement).toBe(addEvent);
  });

  it("returns focus to an event opener when event details close by button or Escape", async () => {
    createEvent({
      title: "Restore calendar event focus",
      description: "",
      categoryId: "general",
      startDate: "2026-09-13",
      startTime: "",
      endDate: "",
      endTime: "",
      allDay: true,
      participantIds: [],
      visibility: "household",
      recurrence: "none",
      reminderMinutes: null,
      source: "manual",
      sourceRecordId: null,
      sourceRoutineId: null,
      generated: false,
      linkedTaskIds: [],
      location: "",
    });
    await act(async () => root.render(<CalendarPage />));
    const eventButton = [...document.querySelectorAll<HTMLButtonElement>(".calendar-item.event")].find((button) => button.textContent?.includes("Restore calendar event focus"))!;

    await act(async () => eventButton.click());
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!;
    const close = document.querySelector<HTMLButtonElement>('[aria-label="Close event details"]')!;
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(dialog.getAttribute("aria-labelledby")).toBe("calendar-event-detail-title");
    expect(document.getElementById("calendar-event-detail-title")?.textContent).toBe("Restore calendar event focus");
    expect(document.activeElement).toBe(close);
    await act(async () => close.click());
    expect(document.activeElement).toBe(eventButton);

    await act(async () => eventButton.click());
    await act(async () => window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    expect(document.querySelector(".record-detail")).toBeNull();
    expect(document.activeElement).toBe(eventButton);
  });
  it("offers Event Plan creation without replacing the fast standalone event path", async () => {
    await act(async () => root.render(<CalendarPage />));
    const plan = [...document.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent === "Plan event work")!;
    await act(async () => plan.click());
    expect(document.getElementById("calendar-event-form-title")?.textContent).toBe("Plan an event and its work");
    expect(document.body.textContent).toContain("Preparation work");
    expect(document.body.textContent).toContain("First preparation Task");
    expect(document.body.textContent).toContain("no more visible than the event");
    const repeat = document.querySelector<HTMLSelectElement>("select[aria-label=\"Repeat this Event Plan\"]");
    expect(repeat?.value).toBe("none");
    expect([...repeat!.options].map((option) => option.value)).toEqual(["none", "monthly", "quarterly", "semiannual", "annual", "custom"]);
  });
});
