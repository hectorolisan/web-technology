import { analyzeTab, canAnalyze, CATEGORIES, showCount, TECHNOLOGIES } from "./analyze";
import { CATEGORY_NAMES } from "./categories";
import type { Detection } from "./detect";

export interface Group {
  title: string;
  detections: Detection[];
}

function element<T extends HTMLElement>(id: string, type: new () => T): T {
  const found = document.getElementById(id);
  if (!(found instanceof type)) throw new Error(`Missing #${id}`);
  return found;
}

const priority = (id: number) => CATEGORIES[id]?.priority ?? Infinity;

/** Each technology goes only under its main category, the first one in the dataset. */
export function groupByCategory(detections: Detection[]): Group[] {
  const groups = new Map<number, Detection[]>();
  for (const detection of detections.toSorted((a, b) => a.name.localeCompare(b.name))) {
    const id = TECHNOLOGIES[detection.name]?.cats[0];
    if (id === undefined) continue;
    const group = groups.get(id);
    if (group) group.push(detection);
    else groups.set(id, [detection]);
  }
  return [...groups]
    .toSorted(([a], [b]) => priority(a) - priority(b) || a - b)
    .map(([id, items]) => ({ title: CATEGORY_NAMES[id] ?? CATEGORIES[id]?.name ?? "Otros", detections: items }));
}

export function toMarkdown(host: string, groups: Group[]) {
  const sections = groups.map(({ title, detections }) =>
    [`## ${title}`, "", ...detections.map(({ name, version }) => `- ${name}${version && ` ${version}`}`)].join("\n"),
  );
  return `${[`# ${host}`, ...sections].join("\n\n")}\n`;
}

function create<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = "") {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

function renderLogo(name: string, logo: string | undefined) {
  if (!logo) {
    const initial = create("span", "grid size-5 shrink-0 place-items-center rounded-sm bg-muted text-[10px]", name[0]);
    initial.ariaHidden = "true";
    return initial;
  }
  // logos are drawn for a white background, also in dark mode
  const image = create("img", "size-5 shrink-0 rounded-sm bg-white object-contain p-0.5");
  image.alt = "";
  image.src = `logos/${logo}.webp`;
  return image;
}

function renderDetection({ name, version, confidence }: Detection) {
  const { website, logo } = TECHNOLOGIES[name]!;
  const item = create("li", "flex items-center gap-2 text-xs");
  const link = create("a", "flex-1 wrap-break-word hover:underline", name);
  link.href = website;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  item.append(renderLogo(name, logo), link);
  const addNote = (text: string, title: string) => {
    const note = create("span", "min-w-0 truncate font-mono text-[11px] text-muted-foreground", text);
    note.title = title;
    item.append(note);
  };
  if (version) addNote(version, `Versión ${version}`);
  if (confidence < 100) addNote(`${confidence}%`, "Confianza de la detección");
  return item;
}

function renderGroup({ title, detections }: Group) {
  const section = create(
    "section",
    "mb-2 break-inside-avoid overflow-hidden rounded-xl border bg-card p-2.5 shadow-xs",
  );
  const list = create("ul", "flex flex-col gap-1.5");
  list.append(...detections.map(renderDetection));
  section.append(create("h2", "mb-1.5 text-[11px] font-medium text-muted-foreground", title), list);
  return section;
}

export async function initPopup() {
  const copy = element("copy", HTMLButtonElement);
  const status = element("status", HTMLElement);
  const results = element("results", HTMLElement);

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id === undefined || !canAnalyze(tab.url)) {
      status.textContent = "Esta página no se puede analizar. Abre una web y prueba de nuevo.";
      return;
    }
    const { host } = new URL(tab.url);
    const { detections, hasHeaders } = await analyzeTab(tab.id, tab.url, true);
    void showCount(tab.id, detections.length);

    const groups = groupByCategory(detections);
    results.replaceChildren(...groups.map(renderGroup));
    const count = detections.length;
    const found = `${count} ${count === 1 ? "tecnología" : "tecnologías"} en ${host}`;
    status.textContent = count ? found : `Sin tecnologías conocidas en ${host}`;
    if (!hasHeaders) status.textContent += ". Recarga la página para analizar también el servidor.";
    copy.disabled = !count;

    copy.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(toMarkdown(host, groups));
        status.textContent = "Lista copiada";
      } catch {
        status.textContent = "No se pudo copiar. Inténtalo de nuevo.";
      }
    });
  } catch {
    status.textContent = "El navegador no permite analizar esta página. Recárgala y prueba de nuevo.";
  }
}
