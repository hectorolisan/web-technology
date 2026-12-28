import { beforeAll, beforeEach, expect, it, vi } from "vitest";
import * as analyze from "./analyze";

const analyzeTab = vi.spyOn(analyze, "analyzeTab");
const setBadgeText = vi.fn<(details: object) => Promise<void>>();
const set = vi.fn<(items: object) => Promise<void>>();
const remove = vi.fn<(key: string) => Promise<void>>();
type Listener = (...args: unknown[]) => unknown;
const listeners: Record<string, Listener> = {};
const event = (name: string) => ({ addListener: (listener: Listener) => (listeners[name] = listener) });

beforeAll(async () => {
  vi.stubGlobal("chrome", {
    webRequest: { onResponseStarted: event("response") },
    tabs: { onRemoved: event("removed"), onUpdated: event("updated") },
    runtime: { onInstalled: event("installed") },
    storage: { session: { set, remove } },
    action: { setBadgeText },
  });
  await import("./background");
});

beforeEach(() => vi.clearAllMocks());

it("remembers the headers of each tab and forgets them when it closes", () => {
  const response = { url: "https://a.com/x", responseHeaders: [{ name: "Server", value: "nginx" }] };
  listeners.response!({ ...response, tabId: 3 });
  listeners.response!({ ...response, tabId: -1 });
  expect(set.mock.calls).toEqual([[{ "headers:3": { origin: "https://a.com", headers: { server: ["nginx"] } } }]]);
  listeners.removed!(3);
  expect(remove).toHaveBeenCalledWith("headers:3");
});

it("shows the count when a web page has loaded", async () => {
  const detection = { name: "Nginx", version: "", confidence: 100 };
  analyzeTab.mockResolvedValue({ detections: [detection, detection], hasHeaders: true });
  await listeners.updated!(3, { status: "loading" }, { url: "https://a.com" });
  await listeners.updated!(3, { status: "complete" }, { url: "chrome://newtab" });
  expect(analyzeTab).not.toHaveBeenCalled();
  await listeners.updated!(3, { status: "complete" }, { url: "https://a.com" });
  expect(setBadgeText).toHaveBeenCalledWith({ tabId: 3, text: "2" });
});

it("stays quiet when the page cannot be read", async () => {
  analyzeTab.mockRejectedValue(new Error("Cannot access"));
  await listeners.updated!(3, { status: "complete" }, { url: "https://a.com" });
  expect(setBadgeText).not.toHaveBeenCalled();
});
