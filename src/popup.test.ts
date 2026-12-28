// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from "vitest";
import html from "../index.html?raw";
import * as analyze from "./analyze";
import type { Detection } from "./detect";
import { groupByCategory, initPopup, toMarkdown } from "./popup";

const query = vi.fn<() => Promise<{ id?: number; url?: string }[]>>();
const writeText = vi.fn<(text: string) => Promise<void>>();
const analyzeTab = vi.spyOn(analyze, "analyzeTab");
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const detection = (name: string, version = "", confidence = 100): Detection => ({ name, version, confidence });
const DETECTIONS = [detection("jQuery", "3.7.1"), detection("WordPress", "6.5"), detection("AOS", "", 50)];

beforeEach(() => {
  query.mockReset().mockResolvedValue([{ id: 7, url: "https://example.com/a?b=c" }]);
  writeText.mockReset().mockResolvedValue();
  analyzeTab.mockReset().mockResolvedValue({ detections: DETECTIONS, hasHeaders: true });
  vi.stubGlobal("chrome", { tabs: { query }, action: { setBadgeText: vi.fn<() => Promise<void>>() } });
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  document.documentElement.innerHTML = html;
});

it("groups by main category, in order of priority", () => {
  const groups = groupByCategory(DETECTIONS).map(({ title, detections }) => [
    title,
    detections.map(({ name }) => name),
  ]);
  expect(groups).toEqual([
    ["CMS", ["WordPress"]],
    ["Librerías de JavaScript", ["AOS", "jQuery"]],
  ]);
});

it("shows each technology with its logo, version and doubtful confidence", async () => {
  await initPopup();
  expect(analyzeTab).toHaveBeenCalledWith(7, "https://example.com/a?b=c", true);
  expect($("status").textContent).toBe("3 tecnologías en example.com");
  const items = [...document.querySelectorAll("li")];
  expect(items.map((item) => item.textContent)).toEqual(["WordPress6.5", "AOS50%", "jQuery3.7.1"]);
  expect(items[0]?.querySelector("img")?.getAttribute("src")).toBe("logos/wordpress.webp");
  expect(items[0]?.querySelector("a")?.href).toBe("https://wordpress.org/");
});

it("shows the initial of technologies without a logo", async () => {
  analyzeTab.mockResolvedValue({ detections: [detection("HSTS")], hasHeaders: true });
  await initPopup();
  expect(document.querySelector("li img")).toBeNull();
  expect(document.querySelector("li")?.textContent).toBe("HHSTS");
});

it("never renders what the page sends as markup", async () => {
  analyzeTab.mockResolvedValue({ detections: [detection("jQuery", "<img src=x>")], hasHeaders: true });
  await initPopup();
  expect(document.querySelectorAll("li img")).toHaveLength(1);
});

it("copies the list as markdown", async () => {
  await initPopup();
  $("copy").click();
  await vi.waitFor(() => expect($("status").textContent).toBe("Lista copiada"));
  expect(writeText).toHaveBeenCalledWith(toMarkdown("example.com", groupByCategory(DETECTIONS)));
  expect(toMarkdown("a.com", groupByCategory(DETECTIONS.slice(0, 2)))).toBe(
    "# a.com\n\n## CMS\n\n- WordPress 6.5\n\n## Librerías de JavaScript\n\n- jQuery 3.7.1\n",
  );
});

it("explains pages it cannot read, missing headers and empty results", async () => {
  query.mockResolvedValueOnce([{ id: 7, url: "chrome://extensions" }]);
  await initPopup();
  expect($("status").textContent).toContain("no se puede analizar");

  analyzeTab.mockRejectedValueOnce(new Error("Cannot access"));
  await initPopup();
  expect($("status").textContent).toContain("no permite analizar");

  analyzeTab.mockResolvedValueOnce({ detections: [], hasHeaders: false });
  await initPopup();
  expect($("status").textContent).toContain("Sin tecnologías conocidas en example.com. Recarga");
  expect($<HTMLButtonElement>("copy").disabled).toBe(true);
});
