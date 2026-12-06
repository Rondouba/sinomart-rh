/** Une personne est « en ligne » si une page de l'application a donné signe de vie depuis moins de 2 min 30. */
export const ONLINE_WINDOW_MS = 150_000;
export const PRESENCE_STATUSES = ["AVAILABLE", "MEETING", "MISSION", "ABSENT"] as const;
export type PresenceStatus = (typeof PRESENCE_STATUSES)[number];

export function isOnline(lastSeenAt: Date | string | null | undefined, now = Date.now()) {
  if (!lastSeenAt) return false;
  const t = typeof lastSeenAt === "string" ? Date.parse(lastSeenAt) : lastSeenAt.getTime();
  return now - t < ONLINE_WINDOW_MS;
}

/** Durée écoulée arrondie, pour « vu il y a … ». */
export function elapsed(lastSeenAt: Date | string | null | undefined, now = Date.now()) {
  if (!lastSeenAt) return null;
  const t = typeof lastSeenAt === "string" ? Date.parse(lastSeenAt) : lastSeenAt.getTime();
  const min = Math.max(1, Math.round((now - t) / 60000));
  if (min < 60) return { unit: "minutes" as const, n: min };
  const h = Math.round(min / 60);
  if (h < 48) return { unit: "hours" as const, n: h };
  return { unit: "days" as const, n: Math.round(h / 24) };
}
