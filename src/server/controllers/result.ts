export type ActionResult<T = unknown> =
  /** `refresh: false` : l'action met à jour l'écran elle-même (pas de nouveau rendu serveur). */
  | { ok: true; message?: string; redirect?: string; data?: T; refresh?: boolean }
  | { ok: false; error: string; fields?: Record<string, string | undefined> };
