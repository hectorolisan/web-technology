import { describe, expect, it } from "vitest";
import { detect, type Signals, type Technology } from "./detect";

const EMPTY: Signals = {
  url: [],
  html: [],
  text: [],
  css: [],
  scripts: [],
  scriptSrc: [],
  xhr: [],
  js: {},
  cookies: {},
  headers: {},
  meta: {},
  dom: {},
};
const base = { cats: [1], website: "https://example.com" };

function run(technologies: Record<string, Partial<Technology>>, signals: Partial<Signals>) {
  const full = Object.fromEntries(Object.entries(technologies).map(([name, item]) => [name, { ...base, ...item }]));
  return detect({ ...EMPTY, ...signals }, full);
}
const names = (...args: Parameters<typeof run>) => run(...args).map(({ name }) => name);
const version = (pattern: string, value: string) =>
  run({ A: { scriptSrc: [pattern] } }, { scriptSrc: [value] })[0]?.version;

describe("evidence", () => {
  it.each<[string, Partial<Technology>, Partial<Signals>]>([
    ["url", { url: ["example\\.com"] }, { url: ["https://EXAMPLE.com/"] }],
    ["headers", { headers: { server: "^nginx" } }, { headers: { server: ["nginx/1.27"] } }],
    ["meta", { meta: { generator: "^WordPress" } }, { meta: { generator: ["Other", "WordPress 6.5"] } }],
    ["js", { js: { "A.b": "" } }, { js: { "A.b": [""] } }],
    ["cookies", { cookies: { PHPSESSID: "" } }, { cookies: { PHPSESSID: ["x"] } }],
    ["cookie patterns", { cookies: { "_ga_.*": "" } }, { cookies: { _ga_ABC: ["x"] } }],
    ["cookies with brackets", { cookies: { "mybb[lastvisit]": "" } }, { cookies: { "mybb[lastvisit]": ["1"] } }],
    ["dom", { dom: { ".a": { exists: "" } } }, { dom: { ".a": {} } }],
    ["dom text", { dom: { ".a": { text: "hi" } } }, { dom: { ".a": { text: ["oh hi"] } } }],
    [
      "dom attributes",
      { dom: { a: { attributes: { href: "x\\.js" } } } },
      { dom: { a: { attributes: { href: ["/x.js"] } } } },
    ],
    ["dom properties", { dom: { a: { properties: { _r: "" } } } }, { dom: { a: { properties: { _r: [""] } } } }],
  ])("reads %s", (_, technology, signals) => {
    expect(names({ A: technology }, signals)).toEqual(["A"]);
    expect(names({ A: technology }, {})).toEqual([]);
  });

  it("does not take a cookie name that only contains the pattern", () => {
    expect(names({ A: { cookies: { sid: "" } } }, { cookies: { mysid2: ["x"] } })).toEqual([]);
  });

  it("adds up the confidence of different patterns, once each", () => {
    const technology = { scriptSrc: ["a\\;confidence:30"], css: ["b\\;confidence:20"] };
    expect(run({ A: technology }, { scriptSrc: ["a", "a2"], css: ["b"] })[0]?.confidence).toBe(50);
  });
});

it("ignores mere hints", () => {
  expect(names({ A: { html: ["a\\;confidence:1"] } }, { html: ["a"] })).toEqual([]);
});

describe("version", () => {
  it.each([
    ["jquery-([\\d.]+)\\.js\\;version:\\1", "/jquery-3.7.1.js", "3.7.1"],
    ["a(b)?\\;version:\\1?Next:Old", "ab", "Next"],
    ["a(b)?\\;version:\\1?Next:Old", "a", "Old"],
    ["a(b)?\\;version:\\1?Next:", "a", ""],
    ["v(\\d)-(\\d)\\;version:\\1.\\2", "v4-2", "4.2"],
    ["\\?ver=(\\d+)\\;version:\\1", "?ver=1735400000", ""],
    ["\\?ver=(\\w+)\\;version:\\1", "?ver=0123456789abcdef", ""],
    ["\\?ver=(\\w+)\\;version:\\1", "?ver=0a1b2c3", ""],
  ])("resolves %s on %s", (pattern, value, expected) => {
    expect(version(pattern, value)).toBe(expected);
  });

  it("keeps the most precise one", () => {
    const technology = { js: { v: "(.+)\\;version:\\1" }, scriptSrc: ["-([\\d.]+)\\.js\\;version:\\1"] };
    expect(run({ A: technology }, { js: { v: ["6.5"] }, scriptSrc: ["a-6.5.2.js"] })[0]?.version).toBe("6.5.2");
  });
});

describe("relations", () => {
  const page = { html: ["alpha beta"] };

  it("adds implied technologies with the lowest confidence", () => {
    const technologies = { A: { html: ["alpha"], implies: ["B\\;confidence:50"] }, B: { implies: ["C"] }, C: {} };
    expect(run(technologies, page)).toEqual([
      { name: "A", version: "", confidence: 100 },
      { name: "B", version: "", confidence: 50 },
      { name: "C", version: "", confidence: 50 },
    ]);
  });

  it("prefers what was seen over what was implied", () => {
    const technologies = { A: { html: ["alpha"], implies: ["B"] }, B: { html: ["b(eta)\\;version:\\1"] } };
    expect(run(technologies, page)[1]).toEqual({ name: "B", version: "eta", confidence: 100 });
  });

  it("survives circular implications", () => {
    expect(names({ A: { html: ["alpha"], implies: ["B"] }, B: { implies: ["A"] } }, page)).toEqual(["A", "B"]);
  });

  it("drops technologies whose requirement is missing", () => {
    expect(names({ A: { html: ["alpha"], requires: ["B"] }, B: {} }, page)).toEqual([]);
    expect(names({ A: { html: ["alpha"], requiresCategory: [6] } }, page)).toEqual([]);
  });

  it("accepts requirements found later or implied", () => {
    const technologies = {
      A: { html: ["alpha"], requires: ["C"] },
      B: { html: ["beta"], implies: ["C"] },
      C: { cats: [6] },
      D: { html: ["alpha"], requiresCategory: [6] },
    };
    expect(names(technologies, page).toSorted()).toEqual(["A", "B", "C", "D"]);
  });

  it("removes excluded technologies, also when implied", () => {
    const technologies = {
      A: { html: ["alpha"], excludes: ["B"] },
      B: { html: ["beta"] },
      C: { html: ["a"], implies: ["B"] },
    };
    expect(names(technologies, page)).toEqual(["A", "C"]);
  });
});

it("is not frozen by a hostile page", () => {
  const start = performance.now();
  run({ A: { html: ["<a[^>]*b[^>]*c[^>]*d>"] } }, { html: ["<a" + "b".repeat(20_000)] });
  expect(performance.now() - start).toBeLessThan(2_000);
});
