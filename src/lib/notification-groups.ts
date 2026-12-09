/** Regroupement des types de notification pour le filtre de la page Notifications (F901). */
export const NOTIFICATION_GROUPS = {
  requests: ["requestCreated", "regularizationCreated", "requestApproved", "requestRejected", "requestCancelled", "teamRequestCreated", "employeeUnavailable"],
  planning: ["scheduleSubmitted", "scheduleValidated", "scheduleReturned", "restWishCreated", "restWishDeclined", "deputyAssigned"],
  overtime: ["overtimeCreated", "overtimeApproved", "overtimeRejected", "overtimeCancelled"],
  accounts: ["passwordReset", "emailFailed"],
} as const;
export type NotificationGroup = keyof typeof NOTIFICATION_GROUPS;
export const isNotificationGroup = (v: unknown): v is NotificationGroup => typeof v === "string" && v in NOTIFICATION_GROUPS;
