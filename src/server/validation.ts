import { z } from "zod";
import { isValidISO } from "@/server/services/rules";

export const isoDate = z.string().trim().refine(isValidISO, "errors.invalidDate");
export const optIsoDate = z.union([z.literal("").transform(() => null), isoDate]).nullable().optional().transform((v) => v || null);
// Tout identifiant que PostgreSQL accepte (8-4-4-4-12 hexadécimal), y compris hors norme RFC (données importées ou d'essai).
export const uuid = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, "errors.invalidField");
const text = (max: number) => z.string().trim().max(max, "errors.tooLong");
export const reqText = (max: number) => text(max).min(1, "errors.required");
export const optText = (max: number) => text(max).optional().transform((v) => v || null);

export const ABSENCE_REQUEST_TYPES = ["PERSONAL", "FAMILY_EVENT", "SICKNESS", "ANNUAL_LEAVE"] as const;
export const CONTRACT_TYPES = ["CDI", "CDD", "JOURNALIER", "STAGE"] as const;

/** RG44 — obligatoires : nom, prénom, sexe, date d'embauche, rôle (et la photo, contrôlée à part). Le reste est facultatif. */
export const employeeSchema = z.object({
  matricule: z.string().trim().max(30).optional().transform((v) => v || null)
    .refine((v) => v === null || /^[A-Za-z0-9._-]+$/.test(v), "errors.invalidMatricule"),
  lastName: reqText(80),
  firstName: reqText(80),
  altName: optText(120),
  sex: z.enum(["F", "M"], { message: "errors.required" }),
  positionId: z.union([z.literal(""), z.coerce.number().int().positive()]).optional().transform((v) => (v === "" || v === undefined ? null : v)),
  teamId: z.union([z.literal(""), uuid]).optional().transform((v) => v || null),
  role: z.enum(["LEADER", "MEMBER"]),
  contractType: z.union([z.literal(""), z.enum(CONTRACT_TYPES)]).optional().transform((v) => v || null),
  hireDate: isoDate,
  phone: z.string().trim().max(40).optional().transform((v) => v || null)
    .refine((v) => v === null || /^[0-9+ ().-]{6,40}$/.test(v), "errors.invalidPhone"),
  email: z.string().trim().max(120).optional().transform((v) => v?.toLowerCase() || null)
    .refine((v) => v === null || z.string().email().safeParse(v).success, "errors.invalidEmail"),
  restWeekday: z.union([z.literal(""), z.coerce.number().int().min(1).max(7)]).optional().transform((v) => (v === "" || v === undefined ? null : v)),
  emergencyContact: optText(120),
  status: z.enum(["ACTIVE", "SUSPENDED"]).default("ACTIVE"),
});
export type EmployeeInput = z.infer<typeof employeeSchema>;

export const fd2obj = (fd: FormData) => {
  const o: Record<string, FormDataEntryValue> = {};
  for (const [k, v] of fd.entries()) if (!(k in o)) o[k] = v;
  return o;
};
