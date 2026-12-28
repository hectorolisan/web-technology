import type { DomRule, Technology } from "../src/detect.ts";

/** Fields used from the webappanalyzer schema. The rest need DNS, extra requests or are not shown. */
export interface RawTechnology {
  cats: number[];
  website: string;
  icon?: string;
  dom?: string[] | Record<string, DomRule>;
  [field: string]: unknown;
}

const LISTS = ["implies", "requires", "excludes", "url", "html", "text", "css", "scripts", "scriptSrc", "xhr"] as const;
const MAPS = ["js", "cookies", "headers", "meta"] as const;

export const slug = (file: string) =>
  file
    .replace(/\.\w+$/, "")
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

function checkPattern(name: string, pattern: unknown) {
  if (typeof pattern !== "string") throw new Error(`${name}: pattern is not a string`);
  // throws when the syntax is wrong
  RegExp(pattern.split("\\;")[0]!, "i");
}

function key(field: (typeof MAPS)[number], raw: string) {
  const name = raw.trim();
  if (field === "js") return name;
  if (field !== "cookies") return name.toLowerCase();
  // cookie names are patterns too: no inline flags in JavaScript, and "_ga_*" means any suffix
  return name.replace(/^\(\?i\)/, "").replace(/(?<=\w)\*/g, ".*");
}

/** Keeps what the extension uses and rejects anything that would break it. The dataset is untrusted input. */
export function compact(name: string, raw: RawTechnology): Technology {
  if (!/^https?:\/\//.test(raw.website)) throw new Error(`${name}: bad website`);
  if (!Array.isArray(raw.cats) || !raw.cats.length || !raw.cats.every(Number.isInteger)) {
    throw new Error(`${name}: bad categories`);
  }
  const technology: Technology = { cats: raw.cats, website: raw.website };
  if (raw.icon) technology.logo = slug(raw.icon);
  if (raw.requiresCategory) technology.requiresCategory = raw.requiresCategory as number[];
  for (const field of LISTS) {
    const patterns = raw[field] as string[] | undefined;
    if (!patterns) continue;
    for (const pattern of patterns) checkPattern(name, pattern);
    technology[field] = patterns;
  }
  for (const field of MAPS) {
    const patterns = raw[field] as Record<string, string> | undefined;
    if (!patterns) continue;
    technology[field] = {};
    for (const [rawKey, pattern] of Object.entries(patterns)) {
      checkPattern(name, pattern);
      technology[field][key(field, rawKey)] = pattern;
    }
  }
  if (raw.dom) {
    technology.dom = Array.isArray(raw.dom)
      ? Object.fromEntries(raw.dom.map((selector) => [selector, { exists: "" }]))
      : raw.dom;
    for (const { exists, text, attributes, properties } of Object.values(technology.dom)) {
      const patterns = [exists, text, ...Object.values(attributes ?? {}), ...Object.values(properties ?? {})];
      for (const pattern of patterns) if (pattern !== undefined) checkPattern(name, pattern);
    }
  }
  return technology;
}
