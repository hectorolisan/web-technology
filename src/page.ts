import type { DomHit } from "./detect";

/* oxlint-disable unicorn/consistent-function-scoping */
// Both functions are injected into the page as text: no imports or outside names in their bodies.

export interface DomQuery {
  selector: string;
  text: boolean;
  attributes: string[];
}

export interface PageRead {
  html: string;
  text: string;
  css: string[];
  scripts: string[];
  scriptSrc: string[];
  xhr: string[];
  meta: Record<string, string[]>;
  dom: Record<string, DomHit>;
}

/**
 * Reads what can be seen from the isolated world, in small slices so the page stays responsive.
 * `deep` also reads the same-origin scripts and stylesheets, which the browser already has in its cache.
 */
export async function readPage(queries: DomQuery[], deep: boolean): Promise<PageRead> {
  const MAX_ELEMENTS = 50;
  // both ends: what identifies a page is in the head or in the footer
  const clip = (value: string, max: number) =>
    value.length > max ? `${value.slice(0, max / 2)}\n${value.slice(-max / 2)}` : value;

  const meta: Record<string, string[]> = {};
  for (const tag of document.querySelectorAll("meta[content]")) {
    const name = (tag.getAttribute("name") ?? tag.getAttribute("property"))?.toLowerCase();
    if (name) (meta[name] ??= []).push(clip(tag.getAttribute("content") ?? "", 2_000));
  }

  const scriptSrc = new Set<string>();
  const scripts: string[] = [];
  for (const script of document.querySelectorAll("script")) {
    if (script.src) scriptSrc.add(script.src);
    else if (script.textContent) scripts.push(clip(script.textContent, 100_000));
  }
  const xhr = new Set<string>();
  for (const { name, initiatorType } of performance.getEntriesByType("resource") as PerformanceResourceTiming[]) {
    if (/^(?:xmlhttprequest|fetch|beacon)$/.test(initiatorType)) xhr.add(new URL(name, location.href).hostname);
    else if (initiatorType === "script" || /\.m?js(?:\?|$)/.test(name)) scriptSrc.add(name);
  }

  const css: string[] = [];
  const cssHref: string[] = [];
  let rules = "";
  for (const sheet of document.styleSheets) {
    if (sheet.href) cssHref.push(sheet.href);
    // the source keeps the comments, where the version often is
    const source = sheet.ownerNode instanceof HTMLStyleElement && sheet.ownerNode.textContent;
    if (source) {
      css.push(clip(source, 300_000));
      continue;
    }
    try {
      for (const rule of sheet.cssRules) {
        if (rules.length > 300_000) break;
        rules += `${rule.cssText}\n`;
      }
    } catch {
      // stylesheets from other origins cannot be read
    }
  }
  css.push(rules);

  if (deep) {
    const readFiles = async (urls: string[]) => {
      const own = urls.filter((url) => url.startsWith(`${location.origin}/`)).slice(0, 30);
      const read = async (url: string) => {
        const response = await fetch(url, { cache: "force-cache", signal: AbortSignal.timeout(2_000) });
        return response.ok ? clip(await response.text(), 500_000) : "";
      };
      const files = await Promise.allSettled(own.map(read));
      return files.map((file) => (file.status === "fulfilled" ? file.value : ""));
    };
    const [scriptFiles, cssFiles] = await Promise.all([readFiles([...scriptSrc]), readFiles(cssHref)]);
    scripts.push(...scriptFiles);
    css.push(...cssFiles);
  }

  const dom: Record<string, DomHit> = {};
  let sliceEnd = performance.now() + 10;
  for (const { selector, text, attributes } of queries) {
    if (performance.now() > sliceEnd) {
      await new Promise((resolve) => requestIdleCallback(resolve, { timeout: 100 }));
      sliceEnd = performance.now() + 10;
    }
    let elements: Element[];
    try {
      if (!document.querySelector(selector)) continue;
      elements = text || attributes.length ? [...document.querySelectorAll(selector)].slice(0, MAX_ELEMENTS) : [];
    } catch {
      continue; // selector this browser does not support
    }
    const hit: DomHit = {};
    if (text) hit.text = elements.map((element) => clip(element.textContent ?? "", 10_000));
    if (attributes.length) {
      hit.attributes = {};
      for (const name of attributes) {
        const values = elements.map((element) => element.getAttribute(name)).filter((value) => value !== null);
        hit.attributes[name] = values.map((value) => clip(value, 2_000));
      }
    }
    dom[selector] = hit;
  }

  return {
    html: clip(document.documentElement.outerHTML, 1_000_000),
    text: clip(document.body?.innerText ?? "", 100_000),
    css,
    scripts,
    scriptSrc: [...scriptSrc].map((src) => clip(src, 2_000)),
    xhr: [...xhr],
    meta,
    dom,
  };
}

export interface GlobalsRead {
  js: Record<string, string[]>;
  properties: Record<string, Record<string, string[]>>;
}

/** Runs in the page's own world, the only one that sees its variables. What it returns is untrusted. */
export function readGlobals(paths: string[], properties: [selector: string, name: string][]): GlobalsRead {
  const describe = (value: unknown) =>
    typeof value === "string" || typeof value === "number" ? String(value).slice(0, 200) : "";
  const isMissing = (value: unknown) => value === undefined || value === null || value === false;

  const js: GlobalsRead["js"] = {};
  for (const path of paths) {
    try {
      let value: unknown = window;
      for (const step of path.split(".")) {
        // own properties only: elements with an id are inherited globals too
        value = !isMissing(value) && Object.hasOwn(Object(value), step) ? (value as never)[step] : undefined;
        if (value === undefined) break;
      }
      if (!isMissing(value)) js[path] = [describe(value)];
    } catch {
      // a getter of the page failed
    }
  }

  const found: GlobalsRead["properties"] = {};
  for (const [selector, name] of properties) {
    try {
      for (const element of [...document.querySelectorAll(selector)].slice(0, 50)) {
        const [prefix = "", ...steps] = name.split(".");
        // prefix: React adds a random suffix to its keys
        const key = Object.keys(element).find((item) => item.startsWith(prefix));
        if (!key) continue;
        const value = steps.reduce<unknown>((parent, step) => (parent as never)?.[step], (element as never)[key]);
        if (!isMissing(value)) ((found[selector] ??= {})[name] ??= []).push(describe(value));
      }
    } catch {
      // selector this browser does not support
    }
  }
  return { js, properties: found };
}
