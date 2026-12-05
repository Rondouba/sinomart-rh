import { z } from "zod";
import { isValidISO } from "@/server/services/rules";

export const isoDate = z.string().trim().refine(isValidISO, "errors.invalidDate");
export const optIsoDate = z.union([z.literal("").transform(() => null), isoDate]).nullable().optional().transform((v) => v || null);
export const uuid = z.string().uuid("errors.invalidField");
const text = (max: number) => z.string().trim().max(max, "errors.tooLong");
export const reqText = (max: number) => text(max).min(1, "errors.required");
export const optText = (max: number) => text(max).optional().transform((v) => v || null);

export const ABSENCE_REQUEST_TYPES = ["PERSONAL", "FAMILY_EVENT", "SICKNESS", "ANNUAL_LEAVE"] as const;
export const CONTRACT_TYPES = ["CDI", "CDD", "JOURNALIER", "STAGE"] as const;

export const employeeSchema = z.object({
  matricule: reqText(30).regex(/^[A-Za-z0-9._-]+$/, "errors.invalidMatricule"),
  lastName: reqText(80),
  firstName: reqText(80),
  altName: optText(120),
  sex: z.enum(["", "F", "M"]).optional().transform((v) => v || null),
  positionId: z.coerce.number().int().positive("errors.required"),
  teamId: z.union([z.literal(""), uuid]).optional().transform((v) => v || null),
  role: z.enum(["LEADER", "MEMBER"]),
  contractType: z.enum(CONTRACT_TYPES, { message: "errors.required" }),
  hireDate: isoDate,
  phone: reqText(40).regex(/^[0-9+ ().-]{6,40}$/, "errors.invalidPhone"),
  emergencyContact: optText(120),
  status: z.enum(["ACTIVE", "SUSPENDED"]).default("ACTIVE"),
});
export type EmployeeInput = z.infer<typeof employeeSchema>;

export const fd2obj = (fd: FormData) => {
  const o: Record<string, FormDataEntryValue> = {};
  for (const [k, v] of fd.entries()) if (!(k in o)) o[k] = v;
  return o;
};
