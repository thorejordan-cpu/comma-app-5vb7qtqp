import { afterEach, beforeEach, expect, test } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { App } from "./App";
import { createMockComma, type MockComma } from "./comma/mock";
import { sampleBrief, validateBrief } from "./lib/brief";
let mock: MockComma;
beforeEach(() => {
  mock = createMockComma();
  Object.defineProperty(globalThis, "comma", {
    value: mock,
    configurable: true,
  });
});
afterEach(() => {
  cleanup();
  Reflect.deleteProperty(globalThis, "comma");
});
const settle = (run: () => void) =>
  act(async () => {
    run();
  });
test("validates sample and rejects malformed dates, duplicate ids and invalid times", () => {
  expect(validateBrief(sampleBrief()).schema_version).toBe(1);
  for (const patch of [
    { date: "2026-02-30" },
    { focus: [{ ...sampleBrief().focus[0], when: "bad" }] },
    { focus: [sampleBrief().focus[0], sampleBrief().focus[0]] },
  ])
    expect(() => validateBrief({ ...sampleBrief(), ...patch })).toThrow();
});
test("shows sample across sections and persists a reversible check-off separately", async () => {
  await settle(() => render(<App />));
  expect(screen.getAllByText("Fictional preview").length).toBeGreaterThan(0);
  await settle(() =>
    fireEvent.click(screen.getByRole("checkbox", { name: /Mark Send Lena/ })),
  );
  expect([...mock.mock.stores.user.keys()][0]).toContain("checks/sample/");
  await settle(() =>
    fireEvent.click(screen.getByRole("button", { name: "Timeline" })),
  );
  expect(screen.getByText(/135 min free/)).toBeTruthy();
  await settle(() =>
    fireEvent.click(screen.getByRole("button", { name: "Inbox & Notes" })),
  );
  expect(screen.getByText("Lena Weber")).toBeTruthy();
  await settle(() =>
    fireEvent.click(screen.getByRole("button", { name: "Sources" })),
  );
  expect(screen.getByText("Four sources. One clearer day.")).toBeTruthy();
});

test("a real brief replaces sample and unreadable stored data has a retry", async () => {
  let brief: unknown = { ...sampleBrief(), summary: "Real daily overview" };
  mock = createMockComma({ backend: () => Response.json({ brief }) });
  Object.defineProperty(globalThis, "comma", {
    value: mock,
    configurable: true,
  });
  await settle(() => render(<App />));
  expect(screen.getByText("Real daily overview")).toBeTruthy();
  expect(screen.queryByText("Fictional preview")).toBeNull();
  brief = { broken: true };
  await settle(() =>
    fireEvent.click(
      screen.getAllByRole("button", { name: "Refresh brief" })[0]!,
    ),
  );
  expect(screen.getAllByRole("alert").length).toBeGreaterThan(0);
  brief = sampleBrief();
  await settle(() =>
    fireEvent.click(screen.getAllByRole("button", { name: "Try again" })[0]!),
  );
  expect(screen.queryByRole("alert")).toBeNull();
});

test("imports a validated private brief, rejects bad JSON, and retains it after reopening", async () => {
  await settle(() => render(<App />));
  await settle(() =>
    fireEvent.click(
      screen.getAllByRole("button", { name: "Import" })[0]!,
    ),
  );
  fireEvent.change(screen.getByLabelText("Brief JSON"), {
    target: { value: "{}" },
  });
  await settle(() =>
    fireEvent.click(
      screen.getAllByRole("button", { name: "Import" }).at(-1)!,
    ),
  );
  expect(screen.getByText(/Invalid brief/)).toBeTruthy();
  expect(mock.mock.stores.user.size).toBe(0);
  const brief = { ...sampleBrief(), summary: "Imported real overview" };
  fireEvent.change(screen.getByLabelText("Brief JSON"), {
    target: { value: JSON.stringify(brief) },
  });
  await settle(() =>
    fireEvent.click(
      screen.getAllByRole("button", { name: "Import" }).at(-1)!,
    ),
  );
  expect(screen.getByText("Imported real overview")).toBeTruthy();
  expect(
    mock.mock.stores.user.get("briefs/" + brief.date)?.value,
  ).toMatchObject({ summary: "Imported real overview" });
  expect(screen.queryByText("Fictional preview")).toBeNull();
  await settle(() => cleanup());
  await settle(() => render(<App />));
  expect(screen.getByText("Imported real overview")).toBeTruthy();
  expect(
    mock.mock.calls.some(
      (c) =>
        c.op === "backend.fetch" &&
        (c.args as { path?: string }).path === "/briefs/pull",
    ),
  ).toBe(false);
});
