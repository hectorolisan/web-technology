import { expect, it } from "vitest";
import technologies from "./data/technologies.json";
import type { Technology } from "./detect";
import { EXTRA, withExtra } from "./extra";

const website = "https://example.com";

it("adds to what upstream has instead of replacing it", () => {
  const upstream = { A: { cats: [1], website, html: ["a"], js: { a: "" } } };
  expect(withExtra(upstream, { A: { html: ["b"], js: { b: "" }, css: ["c"] }, B: { cats: [2], website } })).toEqual({
    A: { cats: [1], website, html: ["a", "b"], js: { a: "", b: "" }, css: ["c"] },
    B: { cats: [2], website },
  });
});

it("leaves every technology complete, also after an upstream rename", () => {
  const merged = withExtra(technologies as unknown as Record<string, Technology>);
  for (const name of Object.keys(EXTRA)) {
    expect(merged[name]?.website, name).toMatch(/^https:/);
    expect(merged[name]?.cats.length, name).toBeGreaterThan(0);
  }
});
