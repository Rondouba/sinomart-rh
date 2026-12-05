export type ActionResult<T = unknown> =
  | { ok: true; message?: string; redirect?: string; data?: T }
  | { ok: false; error: string; fields?: Record<string, string | undefined> };
