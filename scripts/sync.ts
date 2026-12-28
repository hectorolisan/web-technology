import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import type { Category, Technology } from "../src/detect.ts";
import { compact, type RawTechnology, slug } from "./compact.ts";

const REPO = "https://github.com/enthec/webappanalyzer";
const DATA = "src/data";
const LOGOS = "public/logos";

const json = (file: string) => JSON.parse(readFileSync(file, "utf8"));
const git = (...args: string[]) => execFileSync("git", args, { encoding: "utf8" });

function currentCommit(): string | undefined {
  try {
    return json(`${DATA}/source.json`).commit;
  } catch {
    return undefined;
  }
}

const latest = git("ls-remote", REPO, "HEAD").split("\t")[0]!;
if (latest === currentCommit() && !process.argv.includes("--force")) {
  console.log(`Already up to date (${latest})`);
  process.exit();
}

const temp = mkdtempSync(join(tmpdir(), "webappanalyzer-"));
try {
  git("clone", "--quiet", "--depth", "1", REPO, temp);
  const commit = git("-C", temp, "rev-parse", "HEAD").trim();

  const technologies: Record<string, Technology> = {};
  const logos = new Map<string, string>();
  for (const file of readdirSync(join(temp, "src/technologies")).toSorted()) {
    for (const [name, raw] of Object.entries<RawTechnology>(json(join(temp, "src/technologies", file)))) {
      technologies[name] = compact(name, raw);
      if (raw.icon) logos.set(slug(raw.icon), raw.icon);
    }
  }
  const categories: Record<string, Category> = {};
  for (const [id, { name, priority }] of Object.entries<Category>(json(join(temp, "src/categories.json")))) {
    categories[id] = { name, priority };
  }

  rmSync(LOGOS, { recursive: true, force: true });
  mkdirSync(LOGOS, { recursive: true });
  const icons = new Set(readdirSync(join(temp, "src/images/icons")));
  const failed = new Set<string>();
  await Promise.all(
    [...logos].map(async ([name, icon]) => {
      try {
        // the name comes from the dataset: only files that are in the folder, no paths
        if (!icons.has(icon)) throw new Error("missing file");
        await sharp(join(temp, "src/images/icons", icon))
          .resize(32, 32, { fit: "contain", background: "transparent" })
          .webp({ quality: 80, effort: 6 })
          .toFile(join(LOGOS, `${name}.webp`));
      } catch (error) {
        console.warn(`${icon}: ${error instanceof Error ? error.message : error}`);
        failed.add(name);
      }
    }),
  );
  for (const technology of Object.values(technologies)) {
    if (technology.logo && failed.has(technology.logo)) delete technology.logo;
  }

  mkdirSync(DATA, { recursive: true });
  // one technology per line keeps the diffs readable
  const lines = Object.entries(technologies).map(([name, value]) => `${JSON.stringify(name)}:${JSON.stringify(value)}`);
  writeFileSync(`${DATA}/technologies.json`, `{\n${lines.join(",\n")}\n}\n`);
  writeFileSync(`${DATA}/categories.json`, `${JSON.stringify(categories, null, 2)}\n`);
  writeFileSync(`${DATA}/source.json`, `${JSON.stringify({ repository: REPO, commit }, null, 2)}\n`);
  console.log(`${lines.length} technologies, ${logos.size - failed.size} logos (${commit})`);
} finally {
  rmSync(temp, { recursive: true, force: true });
}
