export interface DomRule {
  exists?: string;
  text?: string;
  attributes?: Record<string, string>;
  properties?: Record<string, string>;
}

type Patterns = Record<string, string>;

export interface Technology {
  cats: number[];
  website: string;
  logo?: string;
  implies?: string[];
  requires?: string[];
  requiresCategory?: number[];
  excludes?: string[];
  url?: string[];
  html?: string[];
  text?: string[];
  css?: string[];
  scripts?: string[];
  scriptSrc?: string[];
  xhr?: string[];
  js?: Patterns;
  cookies?: Patterns;
  headers?: Patterns;
  meta?: Patterns;
  dom?: Record<string, DomRule>;
}

export interface Category {
  name: string;
  priority: number;
}

type Values = Record<string, string[]>;

export interface DomHit {
  text?: string[];
  attributes?: Values;
  properties?: Values;
}

/** Everything read from a page. */
export interface Signals {
  url: string[];
  html: string[];
  text: string[];
  css: string[];
  scripts: string[];
  scriptSrc: string[];
  xhr: string[];
  js: Values;
  cookies: Values;
  headers: Values;
  meta: Values;
  dom: Record<string, DomHit>;
}

export interface Detection {
  name: string;
  version: string;
  confidence: number;
}

interface Pattern {
  regex: RegExp;
  confidence: number;
  version: string;
}

type Evidence = [pattern: string, values: string[]];

const LISTS = ["url", "html", "text", "css", "scripts", "scriptSrc", "xhr"] as const;
const EXISTS = [""];
// the dataset uses 0 and 1 for mere hints
const MIN_CONFIDENCE = 25;

const patterns = new Map<string, Pattern>();

const readTag = (tags: string[], name: string) =>
  tags.find((tag) => tag.startsWith(`${name}:`))?.slice(name.length + 1);

/** Dataset syntax: `regex\;version:\1\;confidence:50`. */
function parse(raw: string): Pattern {
  let pattern = patterns.get(raw);
  if (!pattern) {
    const [source = "", ...tags] = raw.split("\\;");
    // the page is untrusted: open-ended repetitions could freeze the extension
    const bounded = source.replace(/\\.|\[(?:\\.|[^\]\\])*\]|[*+]/g, (token) =>
      token === "+" ? "{1,250}" : token === "*" ? "{0,250}" : token,
    );
    pattern = {
      regex: new RegExp(bounded, "i"),
      confidence: Number(readTag(tags, "confidence") ?? 100),
      version: readTag(tags, "version") ?? "",
    };
    patterns.set(raw, pattern);
  }
  return pattern;
}

/** Fills a version template: `\1` is a group and `\1?a:b` depends on whether it matched. */
function resolveVersion(template: string, groups: RegExpExecArray) {
  const version = template
    .replace(/\\(\d)\?([^:]*):(.*)$/, (_, group: string, yes: string, no: string) => (groups[Number(group)] ? yes : no))
    .replace(/\\(\d)/g, (_, group: string) => groups[Number(group)] ?? "")
    .trim();
  // long values and huge majors are hashes or timestamps used to skip the cache
  const isNoise = version.length > 15 || /^[\da-f]{7,}$/i.test(version) || Number.parseInt(version, 10) >= 10_000;
  return isNoise ? "" : version;
}

function cookieValues(cookies: Values, name: string) {
  const regex = new RegExp(`^(?:${name})$`, "i");
  return Object.keys(cookies)
    .filter((cookie) => cookie === name || regex.test(cookie))
    .flatMap((cookie) => cookies[cookie] ?? []);
}

function* evidence(technology: Technology, signals: Signals): Generator<Evidence> {
  // first: a global gives the version that is running, a file name may not
  for (const [path, pattern] of Object.entries(technology.js ?? {})) yield [pattern, signals.js[path] ?? []];
  for (const field of ["headers", "meta"] as const) {
    for (const [name, pattern] of Object.entries(technology[field] ?? {})) yield [pattern, signals[field][name] ?? []];
  }
  for (const [name, pattern] of Object.entries(technology.cookies ?? {})) {
    yield [pattern, cookieValues(signals.cookies, name)];
  }
  for (const field of LISTS) for (const pattern of technology[field] ?? []) yield [pattern, signals[field]];
  for (const [selector, rule] of Object.entries(technology.dom ?? {})) {
    const hit = signals.dom[selector];
    if (!hit) continue;
    if (rule.exists !== undefined) yield [rule.exists, EXISTS];
    if (rule.text !== undefined) yield [rule.text, hit.text ?? []];
    for (const [name, pattern] of Object.entries(rule.attributes ?? {})) yield [pattern, hit.attributes?.[name] ?? []];
    for (const [name, pattern] of Object.entries(rule.properties ?? {})) yield [pattern, hit.properties?.[name] ?? []];
  }
}

function match(name: string, technology: Technology, signals: Signals): Detection | null {
  let confidence = 0;
  let version = "";
  for (const [raw, values] of evidence(technology, signals)) {
    if (!values.length) continue;
    const pattern = parse(raw);
    let matched = false;
    for (const value of values) {
      const result = pattern.regex.exec(value);
      if (!result) continue;
      matched = true;
      const found = resolveVersion(pattern.version, result);
      // 6.5.2 says more than 6.5
      if (found.length > version.length) version = found;
    }
    if (matched) confidence += pattern.confidence;
  }
  return confidence >= MIN_CONFIDENCE ? { name, version, confidence: Math.min(confidence, 100) } : null;
}

export function detect(signals: Signals, technologies: Record<string, Technology>): Detection[] {
  const pending = new Map<string, Detection>();
  for (const [name, technology] of Object.entries(technologies)) {
    const detection = match(name, technology, signals);
    if (detection) pending.set(name, detection);
  }

  const excluded = new Set<string>();
  for (const name of pending.keys()) {
    if (excluded.has(name)) continue;
    for (const other of technologies[name]?.excludes ?? []) excluded.add(other);
  }
  for (const name of excluded) pending.delete(name);

  const found = new Map<string, Detection>();
  const categories = new Set<number>();
  const allowed = ({ requires, requiresCategory }: Technology) =>
    (!requires && !requiresCategory) ||
    requires?.some((name) => found.has(name)) ||
    requiresCategory?.some((id) => categories.has(id));

  function add(detection: Detection) {
    const technology = technologies[detection.name];
    if (!technology || excluded.has(detection.name) || found.has(detection.name)) return;
    found.set(detection.name, detection);
    for (const id of technology.cats) categories.add(id);
    for (const raw of technology.implies ?? []) {
      const [name = "", ...tags] = raw.split("\\;");
      // seen in the page: its own version and confidence are better
      if (pending.has(name) && allowed(technologies[name]!)) continue;
      const confidence = Math.min(detection.confidence, Number(readTag(tags, "confidence") ?? 100));
      add({ name, version: readTag(tags, "version") ?? "", confidence });
    }
  }

  // a requirement may be met by something found later, even by an implied technology
  for (let size = -1; size !== found.size;) {
    size = found.size;
    for (const [name, detection] of pending) {
      if (allowed(technologies[name]!)) add(detection);
    }
  }
  return [...found.values()];
}
