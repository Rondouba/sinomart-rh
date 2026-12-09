import "server-only";
import { createTranslator } from "next-intl";
import { eq } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db, schema } from "@/server/db";
import { DEFAULT_LOCALE, isLocale, type Locale } from "@/i18n/config";
import { appUrl, sendMail } from "@/server/lib/mailer";
import { audit } from "./audit";
import { notifyAdmins } from "./notifications";

export type DecisionKind = "approved" | "rejected" | "cancelled";

/** Adresses internes générées pour les comptes du personnel : elles ne reçoivent pas de courrier. */
const SYNTHETIC = /@(personnel|demo)\.sinomart\.td$/i;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const fmt = (d: string) => `${d.slice(8)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;

/**
 * RG47 à RG49 — e-mail à l'employé concerné et au chef qui a soumis la demande, après accord,
 * refus ou annulation d'une demande accordée. Appelé une fois la transaction validée ;
 * un échec n'annule rien et est signalé aux administrateurs.
 */
export async function sendDecisionEmails(requestId: string, kind: DecisionKind) {
  const requester = alias(schema.users, "dm_requester");
  const requesterEmp = alias(schema.employees, "dm_requester_emp");
  const decider = alias(schema.users, "dm_decider");
  const owner = alias(schema.users, "dm_owner");
  const [r] = await db.select({
    id: schema.requests.id, number: schema.requests.number, type: schema.requests.type, startDate: schema.requests.startDate, endDate: schema.requests.endDate,
    days: schema.requests.days, comment: schema.requests.decisionComment, cancelReason: schema.requests.cancelReason, decidedAt: schema.requests.decidedAt,
    cancelledAt: schema.requests.cancelledAt, employeeId: schema.requests.employeeId,
    empFirst: schema.employees.firstName, empLast: schema.employees.lastName, empEmail: schema.employees.email,
    ownerLocale: owner.locale,
    reqUserEmail: requester.email, reqLocale: requester.locale, reqEmpEmail: requesterEmp.email, reqEmpId: requester.employeeId,
    deciderName: decider.displayName,
  }).from(schema.requests)
    .innerJoin(schema.employees, eq(schema.employees.id, schema.requests.employeeId))
    .leftJoin(owner, eq(owner.employeeId, schema.requests.employeeId))
    .innerJoin(requester, eq(requester.id, schema.requests.requestedBy))
    .leftJoin(requesterEmp, eq(requesterEmp.id, requester.employeeId))
    .leftJoin(decider, eq(decider.id, kind === "cancelled" ? schema.requests.cancelledBy : schema.requests.decidedBy))
    .where(eq(schema.requests.id, requestId));
  if (!r) return;

  // Destinataires : l'employé (adresse de sa fiche) et le chef demandeur (adresse de sa fiche, sinon celle de son compte).
  const recipients = new Map<string, Locale>();
  const loc = (l: string | null) => (isLocale(l) ? l : DEFAULT_LOCALE);
  if (r.empEmail) recipients.set(r.empEmail.toLowerCase(), loc(r.ownerLocale));
  const reqAddr = r.reqEmpEmail ?? (SYNTHETIC.test(r.reqUserEmail) ? null : r.reqUserEmail);
  if (reqAddr && !recipients.has(reqAddr.toLowerCase())) recipients.set(reqAddr.toLowerCase(), loc(r.reqLocale));

  if (!recipients.size) {
    await db.insert(schema.emailLog).values({ recipient: "—", subject: r.number, kind: `request.${kind}`, requestId, status: "NO_ADDRESS" });
    return;
  }
  const when = (kind === "cancelled" ? r.cancelledAt : r.decidedAt) ?? new Date();
  const link = `${appUrl()}/requests?focus=${r.id}`;
  let failures = 0;
  for (const [to, locale] of recipients) {
    const messages = (await import(`../../../messages/${locale}.json`)).default;
    const t = createTranslator({ locale, messages, namespace: "email" });
    const tType = createTranslator({ locale, messages, namespace: "absenceType" });
    const vars = {
      number: r.number, name: `${r.empFirst} ${r.empLast}`, type: tType(r.type), from: fmt(r.startDate), to: fmt(r.endDate),
      days: String(Number(r.days)).replace(".", locale === "fr" || locale === "es" ? "," : "."), by: r.deciderName ?? "—",
      date: new Intl.DateTimeFormat(locale, { dateStyle: "short", timeStyle: "short", timeZone: "Africa/Ndjamena" }).format(when),
    };
    const subject = t(`subject.${kind}`, vars);
    const reason = kind === "cancelled" ? r.cancelReason : r.comment;
    const lines = [t("intro", vars), t(`decision.${kind}`, vars), t("details", vars), ...(reason ? [t("reason", { reason })] : [])];
    const text = [...lines, "", `${t("verify")} ${link}`, "", t("footer")].join("\n");
    const html = `<!doctype html><html><body style="font-family:Arial,sans-serif;color:#222;line-height:1.5">
<p style="font-size:18px;font-weight:bold;color:#255da3;margin:0 0 12px">Sinomart RH</p>
${lines.map((l) => `<p style="margin:0 0 10px">${esc(l)}</p>`).join("\n")}
<p style="margin:18px 0"><a href="${esc(link)}" style="background:#255da3;color:#fff;padding:10px 16px;border-radius:6px;text-decoration:none">${esc(t("verify"))}</a></p>
<p style="font-size:12px;color:#666">${esc(t("footer"))}</p></body></html>`;
    const res = await sendMail({ to, subject, html, text, idempotencyKey: `request-${r.id}-${kind}-${to}` });
    await db.insert(schema.emailLog).values({ recipient: to, subject, kind: `request.${kind}`, requestId, status: res.status, error: res.error ?? null });
    if (res.status === "FAILED") {
      failures++;
      await audit(db, null, { action: "email.failed", entity: "request", entityId: r.id, employeeId: r.employeeId, after: { to, error: res.error } });
    }
  }
  if (failures) await notifyAdmins(db, "emailFailed", { number: r.number, n: failures }, "/notifications?tab=emails");
}
