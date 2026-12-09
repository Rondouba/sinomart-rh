// Vérifie que chaque clé de traduction utilisée existe dans les 4 langues, et que les langues ont les mêmes clés.
import fs from "node:fs";
import path from "node:path";

const LOCALES = ["fr", "en", "zh", "es"];
const flat = (o, p = "") => Object.entries(o).flatMap(([k, v]) => (typeof v === "object" ? flat(v, `${p}${k}.`) : [[`${p}${k}`, v]]));
const msgs = Object.fromEntries(LOCALES.filter((l) => fs.existsSync(`messages/${l}.json`)).map((l) => [l, new Map(flat(JSON.parse(fs.readFileSync(`messages/${l}.json`, "utf8"))))]));
const files = [];
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => { const p = path.join(d, e.name); e.isDirectory() ? walk(p) : /\.(tsx?)$/.test(e.name) && files.push(p); });
walk("src");
const used = new Set(); const prefixes = new Set();
for (const f of files) {
  const whole = fs.readFileSync(f, "utf8");
  for (const m of whole.matchAll(/"((?:errors|success)\.\w+)"/g)) used.add(m[1]);
  for (const src of whole.split(/\n(?=(?:export )?(?:default )?(?:async )?function )/)) {
  const ns = {};
  for (const m of src.matchAll(/const (\w+) = (?:await )?(?:useTranslations|getTranslations)\((?:"([\w.]+)")?\)/g)) ns[m[1]] = m[2] ?? "";
  for (const [v, n] of Object.entries(ns)) {
    for (const m of src.matchAll(new RegExp(`\\b${v}\\("([\\w.]+)"`, "g"))) used.add(n ? `${n}.${m[1]}` : m[1]);
    for (const m of src.matchAll(new RegExp(`\\b${v}\\(\`([\\w.]+)\\$\\{`, "g"))) prefixes.add(n ? `${n}.${m[1]}` : m[1]);
  }
  }
}
let bad = 0;
for (const k of used) for (const l of Object.keys(msgs)) if (!msgs[l].has(k)) { console.log(`[${l}] clé manquante : ${k}`); bad++; }
for (const p of prefixes) for (const l of Object.keys(msgs)) if (![...msgs[l].keys()].some((k) => k.startsWith(p))) { console.log(`[${l}] préfixe absent : ${p}`); bad++; }
const ref = msgs.fr;
for (const l of Object.keys(msgs)) if (l !== "fr") {
  for (const k of ref.keys()) if (!msgs[l].has(k)) { console.log(`[${l}] absent (présent en fr) : ${k}`); bad++; }
  for (const k of msgs[l].keys()) if (!ref.has(k)) { console.log(`[${l}] en trop : ${k}`); bad++; }
}
console.log(`${used.size} clés utilisées, ${prefixes.size} préfixes dynamiques, ${bad} problème(s).`);
process.exit(bad ? 1 : 0);
