// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { readGlobals, readPage } from "./page";

const query = (selector: string, text = false, attributes: string[] = []) => ({ selector, text, attributes });
const resource = (name: string, initiatorType: string) => ({ name, initiatorType });

beforeEach(() => {
  document.head.innerHTML = `
    <meta name="Generator" content="WordPress 6.5" />
    <meta property="og:type" content="website" />
    <style>.a { --tw-ring: 0 }</style>`;
  document.body.innerHTML = `
    <div id="app" class="one"></div><div class="one" data-x="2">Hola</div>
    <script type="text/plain">inline()</script>
    <script type="text/plain" src="/own.js"></script>`;
  vi.stubGlobal("requestIdleCallback", (run: () => void) => setTimeout(run));
  performance.getEntriesByType = () =>
    [
      resource("https://cdn.example.com/lib-1.2.js", "script"),
      resource("https://api.example.com/v1", "fetch"),
      resource("https://img.example.com/a.png", "img"),
    ] as unknown as PerformanceEntryList;
});

afterEach(() => vi.unstubAllGlobals());

it("reads metas, scripts, requests and styles", async () => {
  const page = await readPage([], false);
  expect(page.meta).toEqual({ generator: ["WordPress 6.5"], "og:type": ["website"] });
  expect(page.scripts).toEqual(["inline()"]);
  expect(page.scriptSrc).toEqual([`${location.origin}/own.js`, "https://cdn.example.com/lib-1.2.js"]);
  expect(page.xhr).toEqual(["api.example.com"]);
  expect(page.css.join("")).toContain("--tw-ring");
  expect(page.html).toContain('id="app"');
});

it("returns only the selectors that match, and skips invalid ones", async () => {
  const queries = [query("#app"), query("#nope"), query("[["), query(".one", true, ["data-x"])];
  expect((await readPage(queries, false)).dom).toEqual({
    "#app": {},
    ".one": { text: ["", "Hola"], attributes: { "data-x": ["2"] } },
  });
});

it("reads the code of same-origin scripts only when deep", async () => {
  const fetch = vi.fn<(url: string) => Promise<Response>>(async () => new Response("own code"));
  vi.stubGlobal("fetch", fetch);
  await readPage([], false);
  expect(fetch).not.toHaveBeenCalled();
  expect((await readPage([], true)).scripts).toEqual(["inline()", "own code"]);
  expect(fetch.mock.calls.map(([url]) => url)).toEqual([`${location.origin}/own.js`]);
});

it("reads globals by path and ignores what is missing, inherited or broken", () => {
  Object.assign(window, { Lib: { version: "1.2.3", on: true, off: false }, count: 3 });
  Object.defineProperty(window, "Bad", {
    configurable: true,
    get: () => {
      throw new Error("no");
    },
  });
  const paths = ["Lib", "Lib.version", "Lib.on", "Lib.off", "Lib.x.y", "count", "Bad", "Lib.toString"];
  expect(readGlobals(paths, []).js).toEqual({
    Lib: [""],
    "Lib.version": ["1.2.3"],
    "Lib.on": [""],
    count: ["3"],
  });
});

it("finds element properties by prefix and path", () => {
  Object.assign(document.getElementById("app")!, { __reactContainer$abc: {}, __vue_app__: { version: "3.5.1" } });
  const properties: [string, string][] = [
    ["div", "__reactContainer$"],
    ["div", "__vue_app__.version"],
    ["div", "__vue_app__.nope.nope"],
  ];
  expect(readGlobals([], properties).properties).toEqual({
    div: { __reactContainer$: [""], "__vue_app__.version": ["3.5.1"] },
  });
});
