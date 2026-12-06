// Exécuté avant chaque build : migrations, données de référence, premier compte, démonstration.
// Idempotent : peut être relancé sans effet de bord.
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import bcrypt from "bcryptjs";

// Les déploiements de prévisualisation ne migrent pas la base, sauf demande explicite
// (à activer avec une branche Neon par déploiement de prévisualisation).
if (process.env.VERCEL_ENV === "preview" && process.env.ALLOW_PREVIEW_MIGRATE !== "true") {
  console.log("[migrate] déploiement de prévisualisation : migration ignorée.");
  process.exit(0);
}

// Connexion directe (hors PgBouncer) quand elle est fournie : verrous et DDL y sont fiables.
const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!url) {
  console.error("[migrate] DATABASE_URL absent : migration ignorée.");
  process.exit(process.env.VERCEL ? 1 : 0);
}

const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
const log = (...a) => console.log("[migrate]", ...a);

const LOCK_KEY = 727274;
// Un verrou de session n'est fiable que sur une connexion directe : derrière le pooler
// (mode transaction), le verrou et sa libération peuvent partir sur deux connexions différentes.
const direct = Boolean(process.env.DATABASE_URL_UNPOOLED) || !/-pooler\./.test(url);
let locked = false;
try {
  // Deux builds simultanés n'appliquent pas les mêmes migrations en parallèle.
  if (direct) {
    await sql`set lock_timeout = '120s'`;
    await sql`select pg_advisory_lock(${LOCK_KEY})`;
    locked = true;
  }
  await migrate(drizzle(sql), { migrationsFolder: "./drizzle" });
  log("schéma à jour");

  // Postes (chapitre 3)
  const [{ n: nPos }] = await sql`select count(*)::int as n from positions`;
  if (nPos === 0) {
    await sql`insert into positions (code, name, min_staff) values
      ('CAISSE','Caisse',2),('RAYON','Rayon',2),('MAGASIN','Magasin',1),('SERVICE','Service',1)`;
    log("postes créés");
  }

  // Paramètres par défaut (M11)
  const defaults = {
    restDaysPerMonth: 4,
    regularizationHours: 48,
    idleMinutes: 30,
    familyEventCapDays: 10,
    pendingAlertHours: 24,
    minNoticeDays: 1,
  };
  for (const [k, v] of Object.entries(defaults)) {
    await sql`insert into settings (key, value) values (${k}, ${JSON.stringify(v)}::jsonb) on conflict (key) do nothing`;
  }

  // Jours fériés à date fixe (à compléter chaque année par l'administrateur, RG04)
  // L'année en cours et la suivante sont préremplies si elles n'ont encore aucun jour férié ;
  // une année déjà saisie n'est jamais modifiée (l'administrateur peut avoir retiré une date).
  {
    const y = new Date().getUTCFullYear();
    const fixed = [
      ["01-01", "Nouvel An"], ["03-08", "Journée internationale de la femme"], ["05-01", "Fête du Travail"],
      ["08-11", "Fête de l'Indépendance"], ["11-28", "Proclamation de la République"],
      ["12-01", "Fête de la Liberté et de la Démocratie"], ["12-25", "Noël"],
    ];
    for (const yy of [y, y + 1]) {
      const [{ n: nYear }] = await sql`select count(*)::int as n from holidays where extract(year from date) = ${yy}`;
      if (nYear > 0) continue;
      for (const [md, name] of fixed) {
        await sql`insert into holidays (date, name, is_off) values (${`${yy}-${md}`}, ${name}, true) on conflict do nothing`;
      }
      log("jours fériés fixes créés pour", yy);
    }
  }

  // Premier compte Directeur général
  const [{ n: nUsers }] = await sql`select count(*)::int as n from users`;
  if (nUsers === 0) {
    const email = (process.env.INITIAL_ADMIN_EMAIL || "").trim().toLowerCase();
    const pwd = process.env.INITIAL_ADMIN_PASSWORD || "";
    if (email && pwd.length >= 12) {
      const hash = await bcrypt.hash(pwd, 12);
      await sql`insert into users (email, password_hash, role, display_name, must_change_password)
        values (${email}, ${hash}, 'DIRECTEUR_GENERAL', 'Directeur général', true)`;
      log("compte Directeur général créé :", email);
    } else {
      log("aucun compte : définir INITIAL_ADMIN_EMAIL et INITIAL_ADMIN_PASSWORD (12 caractères minimum)");
    }
  }

  // Démonstration : jamais en production, sauf double accord explicite.
  if (process.env.SEED_DEMO === "true") {
    if (process.env.VERCEL_ENV === "production" && process.env.SEED_DEMO_IN_PRODUCTION !== "true") {
      log("démonstration ignorée en production (SEED_DEMO_IN_PRODUCTION non défini)");
    } else {
      await sql.begin((tx) => seedDemo(tx));
    }
  }
} catch (e) {
  console.error("[migrate] échec :", e);
  process.exitCode = 1;
} finally {
  if (locked) await sql`select pg_advisory_unlock(${LOCK_KEY})`.catch(() => {});
  await sql.end();
}

async function seedDemo(sql) {
  const [{ n }] = await sql`select count(*)::int as n from employees`;
  if (n > 0) return log("démonstration : données existantes, rien à faire");
  const demoPwd = process.env.DEMO_PASSWORD || "";
  const pos = Object.fromEntries((await sql`select id, code from positions`).map((r) => [r.code, r.id]));
  const teamsDef = [
    ["Caisse A", "CAISSE", 7], ["Caisse B", "CAISSE", 6], ["Rayon A", "RAYON", 7],
    ["Magasin", "MAGASIN", 5], ["Service", "SERVICE", 5],
  ];
  const last = ["Abakar", "Mahamat", "Ngarlem", "Djimadoum", "Haroun", "Allamine", "Ndilbé", "Moussa", "Nodjitolnan", "Brahim", "Kaltouma", "Oumar", "Ngaba", "Saleh", "Doumtangar", "Youssouf", "Mbaïdedji", "Adoum", "Neloumsei", "Hissein", "Tchere", "Issa", "Ndoubabe", "Djibrine", "Remadji", "Ali", "Ngarmadji", "Zakaria", "Bichara", "Dionadji"];
  const first = ["Fatimé", "Achta", "Hawa", "Mariam", "Zara", "Khadija", "Aché", "Halimé", "Néloum", "Remadji", "Djénom", "Aïcha", "Moussa", "Idriss", "Ahmat", "Ali", "Josué", "Daniel", "Salomon", "Hassan", "Yaya", "Ousmane", "Félix", "Rodrigue", "Clément", "Issakha", "Abdelkerim", "Mahamat", "Djibril", "Nadjim"];
  let k = 0;
  const today = new Date();
  const y = today.getUTCFullYear(), m = today.getUTCMonth() + 1;
  const dim = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const pad = (x) => String(x).padStart(2, "0");
  for (const [tname, code, size] of teamsDef) {
    const [team] = await sql`insert into teams (name, position_id, is_demo) values (${tname}, ${pos[code]}, true) returning id`;
    let leaderId = null;
    for (let i = 0; i < size; i++, k++) {
      const role = i === 0 ? "LEADER" : "MEMBER";
      const [emp] = await sql`insert into employees
        (matricule, last_name, first_name, sex, position_id, team_id, role, contract_type, hire_date, phone, is_demo)
        values (${`DEMO-${pad(Math.floor(k / 10))}${k % 10}`}, ${last[k % last.length].toUpperCase()}, ${first[(k * 7) % first.length]},
          ${k % 3 === 0 ? "M" : "F"}, ${pos[code]}, ${team.id}, ${role}, ${k % 4 === 0 ? "CDD" : "CDI"},
          ${`${2019 + (k % 6)}-${pad(1 + (k % 12))}-${pad(1 + (k % 27))}`}, ${`+235 66 ${pad(10 + k)} ${pad(20 + k)} ${pad(30 + k)}`}, true)
        returning id`;
      await sql`insert into assignments (employee_id, team_id, role, from_date) values (${emp.id}, ${team.id}, ${role}, ${`${y}-01-01`})`;
      if (role === "LEADER") leaderId = emp.id;
      // Un repos par semaine civile, réparti selon l'employé
      for (let d = 1; d <= dim; d++) {
        const dow = (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7; // 0 = lundi
        if (dow === (i % 7)) await sql`insert into rest_days (employee_id, date) values (${emp.id}, ${`${y}-${pad(m)}-${pad(d)}`}) on conflict do nothing`;
      }
    }
    await sql`update teams set leader_id = ${leaderId} where id = ${team.id}`;
    await sql`insert into schedules (team_id, year, month, status, validated_at) values (${team.id}, ${y}, ${m}, 'VALIDATED', now())`;
    if (demoPwd.length >= 12 && (tname === "Caisse A" || tname === "Rayon A")) {
      const email = `chef.${tname.toLowerCase().replace(/\s+/g, ".")}@demo.sinomart.td`;
      const hash = await bcrypt.hash(demoPwd, 12);
      await sql`insert into users (email, password_hash, role, employee_id, display_name, must_change_password)
        select ${email}, ${hash}, 'CHEF_EQUIPE', id, first_name || ' ' || last_name, true from employees where id = ${leaderId}
        on conflict (email) do nothing`;
    }
  }
  if (demoPwd.length >= 12) {
    const hash = await bcrypt.hash(demoPwd, 12);
    await sql`insert into users (email, password_hash, role, display_name, must_change_password)
      values ('rh@demo.sinomart.td', ${hash}, 'RESP_PERSONNEL', 'Responsable du personnel (démo)', true) on conflict (email) do nothing`;
  }
  log("démonstration : 5 équipes et", k, "employés fictifs créés");
}
