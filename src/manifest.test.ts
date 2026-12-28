import { existsSync } from "node:fs";
import { expect, it } from "vitest";
import manifest from "../public/manifest.json";

it("asks only for the permissions it needs", () => {
  expect(manifest.permissions).toEqual(["cookies", "scripting", "storage", "webRequest"]);
  expect(manifest.host_permissions).toEqual(["http://*/*", "https://*/*"]);
  const keys = Object.keys(manifest);
  for (const key of ["optional_permissions", "content_scripts", "externally_connectable"]) {
    expect(keys).not.toContain(key);
  }
});

it("ships every icon it declares", () => {
  for (const icon of Object.values(manifest.icons)) expect(existsSync(`public/${icon}`), icon).toBe(true);
});
