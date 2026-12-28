import type { Technology } from "./detect";

/** Fingerprints missing upstream, same syntax. Each one was checked on a real site. */
export const EXTRA: Record<string, Partial<Technology>> = {
  Astro: { html: ["\\sdata-astro-cid-|[\"'=/]_astro/"] },
  Bootstrap: { css: ["Bootstrap\\s+v([\\d.]+) \\(https?://getbootstrap\\.com\\;version:\\1"] },
  Htmx: { js: { "htmx.version": "^([\\d.]+)\\;version:\\1" } },
  React: {
    // set by createRoot and hydrateRoot, with a random suffix
    dom: { "html, body, body > *, body > * > *": { properties: { __reactContainer$: "", __reactFiber$: "" } } },
    scripts: ['version:["`]([\\d.]+)[^"`]*["`],rendererPackageName:["`]react-dom\\;version:\\1'],
  },
  "Tailwind CSS": { css: ["/\\*! tailwindcss v([\\d.]+)\\;version:\\1"] },
  "Vue.js": {
    dom: { "#app, #__nuxt, [data-v-app]": { properties: { "__vue_app__.version": "^([\\d.]+)\\;version:\\1" } } },
  },
};

export function withExtra(technologies: Record<string, Technology>, extra = EXTRA): Record<string, Technology> {
  const merged = { ...technologies };
  for (const [name, fields] of Object.entries(extra)) {
    const technology: Record<string, unknown> = { ...technologies[name] };
    for (const [field, value] of Object.entries(fields)) {
      const current = technology[field];
      if (Array.isArray(value)) technology[field] = [...((current as unknown[]) ?? []), ...value];
      else technology[field] = typeof value === "object" ? { ...(current as object), ...value } : value;
    }
    merged[name] = technology as unknown as Technology;
  }
  return merged;
}
