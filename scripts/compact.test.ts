import { expect, it } from "vitest";
import { compact, slug } from "./compact";

const raw = { cats: [1], website: "https://example.com" };

it("keeps only the fields in use and normalizes keys", () => {
  const technology = compact("A", {
    ...raw,
    icon: "My Logo.svg",
    description: "text",
    dns: { MX: ["x"] },
    headers: { " X-Powered-By": "a" },
    cookies: { "_ga_*": "", "(?i)token": "", "S[a-f]*": "" },
    js: { "A.b ": "" },
    dom: [".a"],
  });
  expect(technology).toEqual({
    ...raw,
    logo: "my-logo",
    headers: { "x-powered-by": "a" },
    cookies: { "_ga_.*": "", token: "", "S[a-f]*": "" },
    js: { "A.b": "" },
    dom: { ".a": { exists: "" } },
  });
});

it.each([
  ["website", { ...raw, website: "javascript:alert(1)" }],
  ["categories", { ...raw, cats: [] }],
  ["regex", { ...raw, html: ["(a"] }],
  ["dom regex", { ...raw, dom: { a: { text: "(a" } } }],
  ["type", { ...raw, js: { a: 1 } }],
])("rejects a bad %s", (_, technology) => {
  expect(() => compact("A", technology)).toThrow();
});

it("makes safe file names", () => {
  expect(slug("../Ñandú & Co..png")).toBe("nandu-co");
});
