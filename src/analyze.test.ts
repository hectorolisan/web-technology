import { beforeEach, expect, it, vi } from "vitest";
import { analyzeTab, canAnalyze, saveHeaders } from "./analyze";
import type { GlobalsRead, PageRead } from "./page";

const SITE = "https://example.com/";
const page: PageRead = { html: "", text: "", css: [], scripts: [], scriptSrc: [], xhr: [], meta: {}, dom: {} };
let globals: GlobalsRead;
let store: Record<string, unknown>;

const executeScript = vi.fn<(injection: { world?: string }) => Promise<{ result: unknown }[]>>();
const getAll = vi.fn<() => Promise<{ name: string; value: string }[]>>();

beforeEach(() => {
  store = {};
  globals = { js: {}, properties: {} };
  executeScript.mockReset().mockImplementation(async ({ world }) => [{ result: world === "MAIN" ? globals : page }]);
  getAll.mockReset().mockResolvedValue([]);
  vi.stubGlobal("chrome", {
    cookies: { getAll },
    scripting: { executeScript },
    storage: {
      session: {
        set: async (items: object) => void Object.assign(store, items),
        get: async (key: string) => ({ [key]: store[key] }),
      },
    },
  });
});

const names = async () =>
  (await analyzeTab(1, SITE)).detections.map(({ name, version }) => `${name} ${version}`.trim());

it("puts together headers, cookies and globals", async () => {
  await saveHeaders(1, SITE, [{ name: "Server", value: "nginx/1.27.0" }]);
  getAll.mockResolvedValue([{ name: "PHPSESSID", value: "x" }]);
  globals.js = { "jQuery.fn.jquery": ["3.7.1"] };
  expect(await names()).toEqual(expect.arrayContaining(["Nginx 1.27.0", "PHP", "jQuery 3.7.1"]));
});

it("ignores the headers of another site and says they are missing", async () => {
  await saveHeaders(1, "https://other.com/", [{ name: "Server", value: "nginx/1.27.0" }]);
  expect(await analyzeTab(1, SITE)).toEqual({ detections: [], hasHeaders: false });
});

it("fails when the page cannot be read", async () => {
  executeScript.mockResolvedValue([]);
  await expect(analyzeTab(1, SITE)).rejects.toThrow("could not be read");
});

it("only analyzes web pages", () => {
  expect(["https://a.com", "http://a.com", "chrome://a", "file:///a", undefined].map(canAnalyze)).toEqual([
    true,
    true,
    false,
    false,
    false,
  ]);
});
