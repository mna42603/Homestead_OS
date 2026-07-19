// @vitest-environment jsdom

import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FeedbackExperience } from "./FeedbackExperience";
import { installDemoStorage, type DemoStorageRuntime } from "./demoStorage";

let storage: DemoStorageRuntime | null = null;
afterEach(() => {
  storage?.destroy();
  storage = null;
  localStorage.clear();
  document.body.innerHTML = "";
  window.location.hash = "";
});

const button = (label: string) =>
  [...document.querySelectorAll("button")].find((item) => item.textContent?.includes(label)) as HTMLButtonElement;

describe("accessible feedback composer", () => {
  it("discloses the privacy boundary and supports the structured target list", async () => {
    window.location.hash = "tasks";
    storage = installDemoStorage(window);
    const host = document.createElement("div");
    host.id = "root";
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(<>
      <main data-feedback-id="page.tasks.root" data-feedback-type="page" data-feedback-label="Tasks" />
      <FeedbackExperience storage={storage!} />
    </>));

    await act(async () => button("Send feedback").click());
    expect(document.body.textContent).toContain("Never attached automatically");
    expect(document.body.textContent).toContain("Full localStorage");
    await act(async () => button("Choose from accessible list").click());
    expect(document.body.textContent).toContain("Selecting an item here never activates");
    expect(document.querySelector("[data-target-choice]")?.textContent).toContain("Tasks");
    await act(async () => (document.querySelector("[data-target-choice]") as HTMLButtonElement).click());
    expect(document.body.textContent).toContain("What happened at Tasks?");

    await act(async () => root.unmount());
  });

  it("intercepts point-selection clicks without activating the underlying control", async () => {
    window.location.hash = "tasks";
    storage = installDemoStorage(window);
    const activated = vi.fn();
    const host = document.createElement("div");
    host.id = "root";
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(<>
      <button
        type="button"
        onClick={activated}
        data-feedback-id="page.tasks.primary-action"
        data-feedback-type="action"
        data-feedback-label="Add a task"
      >Add a task</button>
      <FeedbackExperience storage={storage!} />
    </>));

    await act(async () => button("Send feedback").click());
    await act(async () => button("Point to an area").click());
    await act(async () => button("Use target list").click());
    expect(document.body.textContent).toContain("Choose the page area, control, or record");
    await act(async () => button("Point to an area").click());
    const underlying = [...document.querySelectorAll("button")]
      .find((item) => item.dataset.feedbackId === "page.tasks.primary-action") as HTMLButtonElement;
    await act(async () => underlying.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })));
    expect(activated).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("What happened at Add a task?");

    await act(async () => root.unmount());
  });
});
