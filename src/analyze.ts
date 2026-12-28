import categories from "./data/categories.json";
import technologies from "./data/technologies.json";
import { type Category, detect, type Signals, type Technology } from "./detect";
import { withExtra } from "./extra";
import { type DomQuery, readGlobals, readPage } from "./page";

export const TECHNOLOGIES = withExtra(technologies as unknown as Record<string, Technology>);
export const CATEGORIES: Record<string, Category> = categories;

type Headers = Signals["headers"];

const headersKey = (tabId: number) => `headers:${tabId}`;

export function saveHeaders(tabId: number, url: string, list: chrome.webRequest.HttpHeader[]) {
  const headers: Headers = {};
  for (const { name, value } of list) if (value) (headers[name.toLowerCase()] ??= []).push(value);
  return chrome.storage.session.set({ [headersKey(tabId)]: { origin: new URL(url).origin, headers } });
}

export const forgetHeaders = (tabId: number) => chrome.storage.session.remove(headersKey(tabId));

async function loadHeaders(tabId: number, url: string): Promise<Headers | null> {
  const key = headersKey(tabId);
  const saved = (await chrome.storage.session.get(key))[key] as { origin: string; headers: Headers } | undefined;
  return saved?.origin === new URL(url).origin ? saved.headers : null;
}

async function loadCookies(url: string) {
  const cookies: Signals["cookies"] = {};
  for (const { name, value } of await chrome.cookies.getAll({ url })) (cookies[name] ??= []).push(value);
  return cookies;
}

/** What has to be looked up in the page, without repeats. */
function buildQueries() {
  const paths = new Set<string>();
  const queries = new Map<string, DomQuery>();
  const properties: [string, string][] = [];
  for (const { js, dom } of Object.values(TECHNOLOGIES)) {
    for (const path of Object.keys(js ?? {})) paths.add(path);
    for (const [selector, rule] of Object.entries(dom ?? {})) {
      for (const name of Object.keys(rule.properties ?? {})) properties.push([selector, name]);
      if (rule.exists === undefined && rule.text === undefined && !rule.attributes) continue;
      const query = queries.get(selector) ?? { selector, text: false, attributes: [] };
      query.text ||= rule.text !== undefined;
      query.attributes = [...new Set([...query.attributes, ...Object.keys(rule.attributes ?? {})])];
      queries.set(selector, query);
    }
  }
  return { paths: [...paths], queries: [...queries.values()], properties };
}

export const canAnalyze = (url: string | undefined): url is string => /^https?:/.test(url ?? "");

/** `deep` is slower and finds more versions: only for when someone is waiting for the result. */
export async function analyzeTab(tabId: number, url: string, deep = false) {
  const { paths, queries, properties } = buildQueries();
  const target = { tabId };
  const [headers, cookies, [page], [globals]] = await Promise.all([
    loadHeaders(tabId, url),
    loadCookies(url),
    chrome.scripting.executeScript({ target, func: readPage, args: [queries, deep] }),
    chrome.scripting.executeScript({ target, world: "MAIN", func: readGlobals, args: [paths, properties] }),
  ]);
  if (!page?.result) throw new Error("The page could not be read");

  const { html, text, dom, ...rest } = page.result;
  for (const [selector, values] of Object.entries(globals?.result?.properties ?? {})) {
    dom[selector] = { ...dom[selector], properties: values };
  }
  const signals: Signals = {
    ...rest,
    url: [url],
    html: [html],
    text: [text],
    js: globals?.result?.js ?? {},
    cookies,
    headers: headers ?? {},
    dom,
  };
  return { detections: detect(signals, TECHNOLOGIES), hasHeaders: headers !== null };
}

export async function showCount(tabId: number, count: number) {
  await chrome.action.setBadgeText({ tabId, text: count ? String(count) : "" });
}
