// Wachtrij voor fitnessgegevens: elke wijziging staat eerst op het toestel en gaat dan pas naar de database.
// Zo gaat er niets verloren bij slecht bereik of als de app tussendoor sluit. Puur: opslag en versturen doet de store.

export interface Op {
  table: string;
  type: "upsert" | "delete";
  id: string;
  row?: Record<string, unknown>;
  /** kolommen voor "bestaat al, dan niets doen" (bv. gewoonte al afgevinkt) */
  ignoreOn?: string;
}

/** Voeg een wijziging toe. Zelfde rij: samenvoegen op zijn oude plek, zodat de volgorde (training vóór sets) klopt. */
export function enqueue(list: Op[], op: Op): Op[] {
  const same = (o: Op) => o.table === op.table && o.id === op.id;
  if (op.type === "delete") {
    const child = (o: Op) => op.table === "workouts" && o.row?.workout_id === op.id;
    return [...list.filter((o) => !same(o) && !child(o)), op];
  }
  const i = list.findIndex((o) => same(o) && o.type === "upsert");
  if (i < 0) return [...list, op];
  return list.map((o, j) => (j === i ? { ...op, row: { ...o.row, ...op.row } } : o));
}

/** Zet wachtende wijzigingen over vers geladen rijen heen. */
export function applyOps<T extends { id: string }>(rows: T[], table: string, ops: Op[]): T[] {
  let out = rows;
  for (const op of ops) {
    if (op.type === "delete" && op.table === "workouts" && table !== "workouts") {
      out = out.filter((r) => (r as { workout_id?: string }).workout_id !== op.id);
    }
    if (op.table !== table) continue;
    if (op.type === "delete") out = out.filter((r) => r.id !== op.id);
    else if (out.some((r) => r.id === op.id)) out = out.map((r) => (r.id === op.id ? { ...r, ...op.row } : r));
    else out = [...out, op.row as unknown as T];
  }
  return out;
}

/** Ligt het aan de verbinding (later opnieuw) of aan de gegevens zelf (heeft geen zin)? */
export const retryable = (status: number) => status === 0 || status === 401 || status === 408 || status === 429 || status >= 500;

export const isNetworkError = (e: unknown) =>
  /fetch|network|load failed|abort|timeout|timed out|offline/i.test(String((e as { message?: string })?.message ?? e));

export const readJson = <T,>(key: string, fallback: T): T => {
  try {
    return (JSON.parse(localStorage.getItem(key) ?? "null") as T | null) ?? fallback;
  } catch {
    return fallback;
  }
};
export const writeJson = (key: string, value: unknown) => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false; // vol of privémodus
  }
};
