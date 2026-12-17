// Modèle de données (couche « Model » de l'architecture MVC).
import { sql } from "drizzle-orm";
import {
  pgTable, uuid, text, boolean, integer, timestamp, date, numeric, jsonb,
  primaryKey, uniqueIndex, index, bigserial, serial, customType, pgEnum, smallint,
} from "drizzle-orm/pg-core";

const bytea = customType<{ data: Buffer }>({ dataType: () => "bytea" });

export const roleEnum = pgEnum("role", ["CHEF_EQUIPE", "RESP_PERSONNEL", "DIRECTEUR_GENERAL", "EMPLOYE"]);
export const presenceStatusEnum = pgEnum("presence_status", ["AVAILABLE", "MEETING", "MISSION", "ABSENT"]);
export const wishStatusEnum = pgEnum("wish_status", ["PENDING", "ACCEPTED", "DECLINED"]);
export const employeeRoleEnum = pgEnum("employee_role", ["LEADER", "MEMBER"]);
export const employeeStatusEnum = pgEnum("employee_status", ["ACTIVE", "SUSPENDED", "LEFT"]);
export const absenceTypeEnum = pgEnum("absence_type", [
  "PERSONAL", "FAMILY_EVENT", "SICKNESS", "ANNUAL_LEAVE", "UNJUSTIFIED", "SUSPENSION",
]);
export const requestStatusEnum = pgEnum("request_status", ["PENDING", "APPROVED", "REJECTED", "CANCELLED"]);
export const scheduleStatusEnum = pgEnum("schedule_status", ["DRAFT", "SUBMITTED", "VALIDATED", "RETURNED"]);
export const disciplinaryKindEnum = pgEnum("disciplinary_kind", ["WARNING", "SUSPENSION"]);

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
};

export const positions = pgTable("positions", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(),
  name: text("name").notNull(),
  minStaff: integer("min_staff").notNull().default(0),
  isActive: boolean("is_active").notNull().default(true),
});

export const teams = pgTable("teams", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  positionId: integer("position_id").notNull().references(() => positions.id),
  leaderId: uuid("leader_id"),
  deputyId: uuid("deputy_id"),
  deputyFrom: date("deputy_from"),
  deputyTo: date("deputy_to"),
  isActive: boolean("is_active").notNull().default(true),
  isDemo: boolean("is_demo").notNull().default(false),
  ...timestamps,
});

export const employees = pgTable("employees", {
  id: uuid("id").primaryKey().defaultRandom(),
  matricule: text("matricule").notNull().unique(),
  lastName: text("last_name").notNull(),
  firstName: text("first_name").notNull(),
  altName: text("alt_name"),
  sex: text("sex"),
  positionId: integer("position_id").references(() => positions.id),
  teamId: uuid("team_id").references(() => teams.id),
  role: employeeRoleEnum("role").notNull().default("MEMBER"),
  contractType: text("contract_type"),
  hireDate: date("hire_date").notNull(),
  phone: text("phone"),
  email: text("email"),
  /** Jour de repos habituel : 1 = lundi … 7 = dimanche (RG46). */
  restWeekday: smallint("rest_weekday"),
  emergencyContact: text("emergency_contact"),
  status: employeeStatusEnum("status").notNull().default("ACTIVE"),
  exitDate: date("exit_date"),
  exitReason: text("exit_reason"),
  isDemo: boolean("is_demo").notNull().default(false),
  ...timestamps,
}, (t) => [index("employees_team_idx").on(t.teamId), index("employees_name_idx").on(t.lastName, t.firstName)]);

export const assignments = pgTable("assignments", {
  id: uuid("id").primaryKey().defaultRandom(),
  employeeId: uuid("employee_id").notNull().references(() => employees.id),
  teamId: uuid("team_id").references(() => teams.id),
  role: employeeRoleEnum("role").notNull(),
  fromDate: date("from_date").notNull(),
  toDate: date("to_date"),
}, (t) => [index("assignments_employee_idx").on(t.employeeId)]);

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  role: roleEnum("role").notNull(),
  employeeId: uuid("employee_id").references(() => employees.id),
  displayName: text("display_name").notNull(),
  isActive: boolean("is_active").notNull().default(true),
  /** Compte d'un employé supprimé : gardé pour l'historique (messages, journal), masqué partout ailleurs. */
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  mustChangePassword: boolean("must_change_password").notNull().default(true),
  failedAttempts: integer("failed_attempts").notNull().default(0),
  lockedUntil: timestamp("locked_until", { withTimezone: true }),
  lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
  locale: text("locale"),
  /** Dernier signe d'activité (page ouverte) : sert à l'indicateur « en ligne ». */
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
  /** Statut déclaré par la personne (disponible, en réunion, en déplacement, absent) et message libre. */
  presenceStatus: presenceStatusEnum("presence_status").notNull().default("AVAILABLE"),
  presenceNote: text("presence_note"),
  presenceUpdatedAt: timestamp("presence_updated_at", { withTimezone: true }),
  /** Mot de passe provisoire chiffré (AES-GCM), lisible par l'administration jusqu'au premier changement. */
  tempPasswordEnc: text("temp_password_enc"),
  ...timestamps,
}, (t) => [uniqueIndex("users_employee_uq").on(t.employeeId).where(sql`${t.employeeId} is not null`)]);

export const sessions = pgTable("sessions", {
  id: text("id").primaryKey(), // SHA-256 du jeton ; le jeton brut n'est jamais stocké
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  ip: text("ip"),
  userAgent: text("user_agent"),
}, (t) => [index("sessions_user_idx").on(t.userId)]);

export const loginAttempts = pgTable("login_attempts", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  email: text("email").notNull(),
  ip: text("ip"),
  success: boolean("success").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("login_attempts_ip_idx").on(t.ip, t.createdAt), index("login_attempts_created_idx").on(t.createdAt)]);

export const passwordResetRequests = pgTable("password_reset_requests", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull(),
  userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
  handledBy: uuid("handled_by").references(() => users.id),
  handledAt: timestamp("handled_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const holidays = pgTable("holidays", {
  date: date("date").primaryKey(),
  name: text("name").notNull(),
  isOff: boolean("is_off").notNull().default(true),
});

export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
});

export const schedules = pgTable("schedules", {
  id: uuid("id").primaryKey().defaultRandom(),
  teamId: uuid("team_id").notNull().references(() => teams.id),
  year: integer("year").notNull(),
  month: integer("month").notNull(),
  status: scheduleStatusEnum("status").notNull().default("DRAFT"),
  comment: text("comment"),
  submittedBy: uuid("submitted_by").references(() => users.id),
  submittedAt: timestamp("submitted_at", { withTimezone: true }),
  validatedBy: uuid("validated_by").references(() => users.id),
  validatedAt: timestamp("validated_at", { withTimezone: true }),
  ...timestamps,
}, (t) => [uniqueIndex("schedules_team_month_uq").on(t.teamId, t.year, t.month)]);

export const restDays = pgTable("rest_days", {
  employeeId: uuid("employee_id").notNull().references(() => employees.id),
  date: date("date").notNull(),
}, (t) => [primaryKey({ columns: [t.employeeId, t.date] }), index("rest_days_date_idx").on(t.date)]);

export const attachments = pgTable("attachments", {
  id: uuid("id").primaryKey().defaultRandom(),
  employeeId: uuid("employee_id").notNull().references(() => employees.id),
  filename: text("filename").notNull(),
  mime: text("mime").notNull(),
  size: integer("size").notNull(),
  data: bytea("data").notNull(),
  confidential: boolean("confidential").notNull().default(false),
  uploadedBy: uuid("uploaded_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const requestSequences = pgTable("request_sequences", {
  year: integer("year").primaryKey(),
  last: integer("last").notNull().default(0),
});

export const requests = pgTable("requests", {
  id: uuid("id").primaryKey().defaultRandom(),
  number: text("number").notNull().unique(),
  employeeId: uuid("employee_id").notNull().references(() => employees.id),
  requestedBy: uuid("requested_by").notNull().references(() => users.id),
  type: absenceTypeEnum("type").notNull(),
  startDate: date("start_date").notNull(),
  endDate: date("end_date").notNull(),
  halfDay: boolean("half_day").notNull().default(false),
  days: numeric("days", { precision: 5, scale: 1 }).notNull(),
  reason: text("reason").notNull(),
  isRegularization: boolean("is_regularization").notNull().default(false),
  attachmentId: uuid("attachment_id").references(() => attachments.id),
  status: requestStatusEnum("status").notNull().default("PENDING"),
  decidedBy: uuid("decided_by").references(() => users.id),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
  decisionComment: text("decision_comment"),
  cancelledBy: uuid("cancelled_by").references(() => users.id),
  cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
  cancelReason: text("cancel_reason"),
  ...timestamps,
}, (t) => [index("requests_employee_idx").on(t.employeeId), index("requests_status_idx").on(t.status),
  index("requests_status_start_idx").on(t.status, t.startDate), index("requests_created_idx").on(t.createdAt)]);

export const disciplinary = pgTable("disciplinary", {
  id: uuid("id").primaryKey().defaultRandom(),
  employeeId: uuid("employee_id").notNull().references(() => employees.id),
  kind: disciplinaryKindEnum("kind").notNull(),
  conservatory: boolean("conservatory").notNull().default(false),
  factsDate: date("facts_date").notNull(),
  interviewDate: date("interview_date"),
  notificationDate: date("notification_date"),
  startDate: date("start_date"),
  endDate: date("end_date"),
  ruleArticle: text("rule_article"),
  reason: text("reason").notNull(),
  attachmentId: uuid("attachment_id").references(() => attachments.id),
  createdBy: uuid("created_by").notNull().references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("disciplinary_employee_idx").on(t.employeeId)]);

export const absences = pgTable("absences", {
  id: uuid("id").primaryKey().defaultRandom(),
  employeeId: uuid("employee_id").notNull().references(() => employees.id),
  date: date("date").notNull(),
  type: absenceTypeEnum("type").notNull(),
  amount: numeric("amount", { precision: 3, scale: 1 }).notNull().default("1"),
  requestId: uuid("request_id").references(() => requests.id),
  disciplinaryId: uuid("disciplinary_id").references(() => disciplinary.id),
  note: text("note"),
  createdBy: uuid("created_by").notNull().references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("absences_employee_date_uq").on(t.employeeId, t.date), index("absences_date_idx").on(t.date), index("absences_request_idx").on(t.requestId)]);

export const notifications = pgTable("notifications", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  params: jsonb("params").notNull().default({}),
  link: text("link"),
  readAt: timestamp("read_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("notifications_user_idx").on(t.userId, t.readAt), index("notifications_user_created_idx").on(t.userId, t.createdAt)]);

export const auditLogs = pgTable("audit_logs", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  actorId: uuid("actor_id").references(() => users.id),
  actorName: text("actor_name"),
  action: text("action").notNull(),
  entity: text("entity").notNull(),
  entityId: text("entity_id"),
  employeeId: uuid("employee_id"),
  before: jsonb("before"),
  after: jsonb("after"),
  ip: text("ip"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("audit_created_idx").on(t.createdAt), index("audit_employee_idx").on(t.employeeId)]);

/** Souhaits de jour de repos déposés par un employé, vus par son chef dans le planning. */
export const restWishes = pgTable("rest_wishes", {
  id: uuid("id").primaryKey().defaultRandom(),
  employeeId: uuid("employee_id").notNull().references(() => employees.id, { onDelete: "cascade" }),
  date: date("date").notNull(),
  note: text("note"),
  status: wishStatusEnum("status").notNull().default("PENDING"),
  createdBy: uuid("created_by").notNull().references(() => users.id),
  decidedBy: uuid("decided_by").references(() => users.id),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("rest_wishes_employee_date_uq").on(t.employeeId, t.date), index("rest_wishes_date_idx").on(t.date)]);

/** Photo de l'employé (RG45), servie après contrôle des droits. */
export const employeePhotos = pgTable("employee_photos", {
  employeeId: uuid("employee_id").primaryKey().references(() => employees.id, { onDelete: "cascade" }),
  mime: text("mime").notNull(),
  data: bytea("data").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** E-mails envoyés à la décision sur une demande (RG47 à RG49, F907). */
export const emailLog = pgTable("email_log", {
  id: uuid("id").primaryKey().defaultRandom(),
  recipient: text("recipient").notNull(),
  subject: text("subject").notNull(),
  kind: text("kind").notNull(),
  requestId: uuid("request_id").references(() => requests.id, { onDelete: "set null" }),
  status: text("status").notNull(),
  error: text("error"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("email_log_created_idx").on(t.createdAt)]);

/** Heures supplémentaires : heures travaillées au-delà de l'horaire normal, saisies par le chef et validées par un administrateur. */
export const overtime = pgTable("overtime", {
  id: uuid("id").primaryKey().defaultRandom(),
  employeeId: uuid("employee_id").notNull().references(() => employees.id, { onDelete: "cascade" }),
  date: date("date").notNull(),
  hours: numeric("hours", { precision: 4, scale: 2 }).notNull(),
  reason: text("reason").notNull(),
  status: requestStatusEnum("status").notNull().default("PENDING"),
  requestedBy: uuid("requested_by").notNull().references(() => users.id),
  decidedBy: uuid("decided_by").references(() => users.id),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
  decisionComment: text("decision_comment"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("overtime_employee_date_idx").on(t.employeeId, t.date), index("overtime_date_idx").on(t.date), index("overtime_status_idx").on(t.status)]);

/** Messagerie interne : une conversation à deux ou plus. */
export const conversations = pgTable("conversations", {
  id: uuid("id").primaryKey().defaultRandom(),
  title: text("title"),
  isGroup: boolean("is_group").notNull().default(false),
  createdBy: uuid("created_by").notNull().references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  lastMessageAt: timestamp("last_message_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("conversations_last_idx").on(t.lastMessageAt)]);

export const conversationMembers = pgTable("conversation_members", {
  conversationId: uuid("conversation_id").notNull().references(() => conversations.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  lastReadAt: timestamp("last_read_at", { withTimezone: true }),
  /** « Supprimer la conversation » : pour ce membre, les messages antérieurs sont masqués. */
  clearedAt: timestamp("cleared_at", { withTimezone: true }),
  joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.conversationId, t.userId] }), index("conversation_members_user_idx").on(t.userId)]);

export const messages = pgTable("messages", {
  id: uuid("id").primaryKey().defaultRandom(),
  conversationId: uuid("conversation_id").notNull().references(() => conversations.id, { onDelete: "cascade" }),
  senderId: uuid("sender_id").notNull().references(() => users.id),
  body: text("body").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  /** Message supprimé par son auteur pour tout le monde : le texte et les fichiers sont effacés. */
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
}, (t) => [index("messages_conversation_idx").on(t.conversationId, t.createdAt), index("messages_sender_idx").on(t.senderId, t.createdAt)]);

/** Fichiers joints à un message (documents, images). */
export const messageFiles = pgTable("message_files", {
  id: uuid("id").primaryKey().defaultRandom(),
  messageId: uuid("message_id").notNull().references(() => messages.id, { onDelete: "cascade" }),
  conversationId: uuid("conversation_id").notNull().references(() => conversations.id, { onDelete: "cascade" }),
  uploadedBy: uuid("uploaded_by").notNull().references(() => users.id),
  filename: text("filename").notNull(),
  mime: text("mime").notNull(),
  size: integer("size").notNull(),
  data: bytea("data").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("message_files_message_idx").on(t.messageId), index("message_files_uploader_idx").on(t.uploadedBy, t.createdAt)]);

export type User = typeof users.$inferSelect;
export type Employee = typeof employees.$inferSelect;
export type Team = typeof teams.$inferSelect;
export type Role = (typeof roleEnum.enumValues)[number];
export type AbsenceType = (typeof absenceTypeEnum.enumValues)[number];
export type RequestStatus = (typeof requestStatusEnum.enumValues)[number];

/** Erreurs serveur, retrouvées par la référence affichée à l'écran (digest). Sans cookies ni contenu de formulaire. */
export const errorLogs = pgTable("error_logs", {
  id: uuid("id").primaryKey().defaultRandom(),
  digest: text("digest"),
  method: text("method"),
  path: text("path"),
  route: text("route"),
  routeType: text("route_type"),
  message: text("message").notNull(),
  stack: text("stack"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("error_logs_digest_idx").on(t.digest), index("error_logs_created_idx").on(t.createdAt)]);
