import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { KeyRound, Printer } from "lucide-react";
import { requireAdminPage } from "@/server/auth/rbac";
import { hierarchySheet, type HierarchyPerson } from "@/server/services/users";
import { todayNdjamena } from "@/server/services/rules";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/misc";
import { buttonClass } from "@/components/ui/button";
import { Table, Td, Th, Tr } from "@/components/ui/table";
import { positionLabel } from "@/components/app/labels";
import { PrintButton } from "../../reports/print-button";
import { fmtDate } from "@/lib/utils";

export async function generateMetadata() {
  return { title: (await getTranslations("hierarchy"))("title") };
}

export default async function HierarchyPage({ searchParams }: { searchParams: Promise<{ pw?: string }> }) {
  const user = await requireAdminPage();
  const t = await getTranslations();
  const withPw = (await searchParams).pw === "1";
  const people = await hierarchySheet(user, withPw);
  const pos = (p: HierarchyPerson["position"]) => (p ? positionLabel(t, t.has, p.code, p.name) : "");

  const dg = people.filter((p) => p.role === "DIRECTEUR_GENERAL");
  const rh = people.filter((p) => p.role === "RESP_PERSONNEL");
  const rest = people.filter((p) => p.employeeId && p.role !== "DIRECTEUR_GENERAL" && p.role !== "RESP_PERSONNEL");
  // Poste → équipe → personnes (chef d'abord).
  const byPosition = new Map<string, Map<string, HierarchyPerson[]>>();
  for (const p of rest) {
    const pk = pos(p.position);
    const tk = p.teamName ?? t("employees.noTeam");
    const teams = byPosition.get(pk) ?? new Map<string, HierarchyPerson[]>();
    teams.set(tk, [...(teams.get(tk) ?? []), p]);
    byPosition.set(pk, teams);
  }
  const sortTeam = (list: HierarchyPerson[]) => [...list].sort((a, b) => Number(b.isLeader) - Number(a.isLeader) || a.name.localeCompare(b.name));
  const accounts = people.filter((p) => p.role).length;

  const access = (p: HierarchyPerson) => {
    if (!p.role) return <span className="text-muted">{t("hierarchy.noAccount")}</span>;
    if (!p.accountActive) return <span className="text-muted">{t("hierarchy.disabled")}</span>;
    if (withPw) return p.tempPassword ? <code className="font-mono text-sm">{p.tempPassword}</code> : <span className="text-muted">{p.passwordChanged ? t("hierarchy.changed") : "—"}</span>;
    return p.passwordChanged ? t("hierarchy.changed") : t("hierarchy.pending");
  };
  const rows = (list: HierarchyPerson[], showFunction: boolean) => (
    <Table>
      <thead><tr>
        <Th>{t("hierarchy.matricule")}</Th><Th>{t("hierarchy.name")}</Th>{showFunction && <Th>{t("hierarchy.function")}</Th>}
        <Th>{t("hierarchy.profile")}</Th><Th>{t("hierarchy.login")}</Th><Th>{withPw ? t("hierarchy.tempPassword") : t("hierarchy.access")}</Th>
      </tr></thead>
      <tbody>{list.map((p) => (
        <Tr key={p.employeeId ?? p.login ?? p.name}>
          <Td className="tabular">{p.matricule ?? "—"}</Td>
          <Td className={p.isLeader ? "font-semibold" : ""}>{p.name}</Td>
          {showFunction && <Td>{p.isLeader ? t("employeeRole.LEADER") : t("employeeRole.MEMBER")}</Td>}
          <Td>{p.role ? t(`roles.${p.role}`) : "—"}</Td>
          <Td className="font-mono text-sm">{p.login ?? "—"}</Td>
          <Td>{access(p)}</Td>
        </Tr>
      ))}</tbody>
    </Table>
  );

  return (
    <>
      <PageHeader title={t("hierarchy.title")} description={t("hierarchy.subtitle", { date: fmtDate(todayNdjamena()), people: people.length, accounts })}
        actions={<div className="no-print flex flex-wrap gap-2">
          <Link href={withPw ? "/teams/hierarchy" : "/teams/hierarchy?pw=1"} className={buttonClass("secondary")}>
            <KeyRound className="size-4" aria-hidden />{withPw ? t("hierarchy.hidePasswords") : t("hierarchy.showPasswords")}
          </Link>
          <PrintButton label={t("hierarchy.print")} icon={<Printer className="size-4" aria-hidden />} />
        </div>} />
      {withPw && <p className="mb-4 rounded-md border border-warning/40 bg-warning-soft p-3 text-sm">{t("hierarchy.pwNotice")}</p>}
      <div className="space-y-6">
        <section className="break-inside-avoid">
          <h2 className="mb-2 text-lg font-semibold">{t("hierarchy.direction")}</h2>
          <Card>{rows([...dg, ...rh], false)}</Card>
        </section>
        {[...byPosition.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([position, teams]) => (
          <section key={position} className="space-y-3">
            <h2 className="text-lg font-semibold">{t("hierarchy.position", { name: position })}</h2>
            {[...teams.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([team, list]) => {
              const leader = list.find((p) => p.isLeader);
              return (
                <Card key={team} className="break-inside-avoid">
                  <div className="border-b border-border px-4 py-2 text-sm">
                    <span className="font-medium">{team}</span>
                    <span className="text-muted"> · {leader ? t("hierarchy.ledBy", { name: leader.name }) : t("teams.noLeader")} · {t("hierarchy.count", { n: list.length })}</span>
                  </div>
                  {rows(sortTeam(list), true)}
                </Card>
              );
            })}
          </section>
        ))}
      </div>
      <p className="mt-6 text-xs text-muted">{t("hierarchy.footer")}</p>
    </>
  );
}
