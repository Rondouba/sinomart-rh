import "server-only";
import { readSheet } from "read-excel-file/node";
import { buildXlsx, zipWithinLimits } from "@/server/lib/xlsx";
import { createMissingAccounts } from "./users";
import { eq } from "drizzle-orm";
import { db, schema } from "@/server/db";
import { AppError } from "@/server/auth/rbac";
import type { CurrentUser } from "@/server/auth/session";
import { employeeSchema } from "@/server/validation";
import { createEmployee } from "./employees";

export const IMPORT_COLUMNS = ["matricule", "nom", "prenom", "nom_autre_ecriture", "sexe", "poste", "equipe", "role", "type_contrat", "date_embauche", "telephone", "email", "jour_repos", "contact_urgence"] as const;

const JOURS = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];

function cellText(v: unknown): string {
  if (v == null) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v).trim();
}
function toISO(s: string) {
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return s.slice(0, 10);
}
function parseCsv(text: string): string[][] {
  const sep = (text.split("\n")[0].match(/;/g)?.length ?? 0) > (text.split("\n")[0].match(/,/g)?.length ?? 0) ? ";" : ",";
  const rows: string[][] = []; let row: string[] = []; let cur = ""; let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"') q = true;
    else if (c === sep) { row.push(cur.trim()); cur = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(cur.trim()); rows.push(row); row = []; cur = ""; }
    else cur += c;
  }
  if (cur || row.length) { row.push(cur.trim()); rows.push(row); }
  return rows.filter((r) => r.some((x) => x));
}

/** F305 — import initial ; chaque ligne est contrôlée, les lignes valides sont créées, les autres rapportées. */
export async function importEmployees(user: CurrentUser, file: File) {
  if (file.size > 2 * 1024 * 1024) throw new AppError("errors.fileTooLarge");
  const buf = Buffer.from(await file.arrayBuffer());
  let rows: string[][];
  if (buf.subarray(0, 2).toString("latin1") === "PK") {
    if (!zipWithinLimits(buf)) throw new AppError("errors.fileTooLarge");
    let data: unknown[][];
    try { data = await readSheet(buf); } catch { throw new AppError("errors.importEmpty"); }
    rows = data.map((r) => r.map(cellText)).filter((r) => r.some((x) => x));
  } else {
    rows = parseCsv(buf.toString("utf8").replace(/^﻿/, ""));
  }
  if (rows.length < 2) throw new AppError("errors.importEmpty");
  const header = rows[0].map((h) => h.toLowerCase().trim());
  const idx = Object.fromEntries(IMPORT_COLUMNS.map((c) => [c, header.indexOf(c)]));
  if (idx.nom < 0 || idx.prenom < 0) throw new AppError("errors.importHeader");
  if (rows.length > 1001) throw new AppError("errors.importTooMany");

  const positions = await db.select().from(schema.positions);
  const teams = await db.select().from(schema.teams).where(eq(schema.teams.isActive, true));
  const norm = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();
  const errors: { line: number; message: string }[] = [];
  let created = 0;
  const createdIds: string[] = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const get = (c: (typeof IMPORT_COLUMNS)[number]) => (idx[c] >= 0 ? (r[idx[c]] ?? "").trim() : "");
    const pos = positions.find((p) => norm(p.name) === norm(get("poste")) || norm(p.code) === norm(get("poste")));
    const team = get("equipe") ? teams.find((t) => norm(t.name) === norm(get("equipe"))) : undefined;
    if (get("poste") && !pos) { errors.push({ line: i + 1, message: "errors.importPosition" }); continue; }
    if (get("equipe") && !team) { errors.push({ line: i + 1, message: "errors.importTeam" }); continue; }
    const parsed = employeeSchema.safeParse({
      matricule: get("matricule"), lastName: get("nom").toUpperCase(), firstName: get("prenom"), altName: get("nom_autre_ecriture"),
      sex: get("sexe").toUpperCase(), positionId: pos?.id ?? "", teamId: team?.id ?? "", role: norm(get("role")) === "chef" ? "LEADER" : "MEMBER",
      contractType: get("type_contrat").toUpperCase(), hireDate: toISO(get("date_embauche")), phone: get("telephone"), email: get("email"),
      restWeekday: JOURS.indexOf(norm(get("jour_repos"))) >= 0 ? JOURS.indexOf(norm(get("jour_repos"))) + 1 : get("jour_repos"),
      emergencyContact: get("contact_urgence"), status: "ACTIVE",
    });
    if (!parsed.success) { errors.push({ line: i + 1, message: parsed.error.issues[0]?.message?.startsWith("errors.") ? parsed.error.issues[0].message : "errors.invalidField" }); continue; }
    try { const row = await createEmployee(user, parsed.data, null, true); createdIds.push(row.id); created++; }
    catch (e) {
      const code = (e as { cause?: { code?: string }; code?: string })?.cause?.code ?? (e as { code?: string })?.code;
      errors.push({ line: i + 1, message: code === "23505" ? "errors.duplicateMatricule" : e instanceof AppError ? e.code : "errors.unexpected" });
    }
  }
  // Les accès des nouvelles fiches sont créés en une fois (hachage par lots).
  if (createdIds.length) await createMissingAccounts(user, createdIds);
  return { created, errors };
}

export function importTemplate() {
  return buildXlsx({
    sheetName: "Personnel",
    rows: [
      [...IMPORT_COLUMNS],
      ["", "ABAKAR", "Fatimé", "", "F", "Caisse", "Caisse A", "membre", "", "15/03/2024", "+235 66 00 00 00", "", "dimanche", "Mahamat, +235 99 00 00 00"],
    ],
    widths: IMPORT_COLUMNS.map(() => 20),
  });
}
