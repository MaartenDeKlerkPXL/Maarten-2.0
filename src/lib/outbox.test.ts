import { describe, expect, it } from "vitest";
import { applyOps, enqueue, isNetworkError, retryable, type Op } from "./outbox";

const up = (table: string, id: string, row: object = {}): Op => ({ table, type: "upsert", id, row: { id, ...row } });
const del = (table: string, id: string): Op => ({ table, type: "delete", id });
const all = (...ops: Op[]) => ops.reduce(enqueue, [] as Op[]);

describe("wachtrij", () => {
  it("houdt de volgorde: de training gaat vóór de sets, ook na een wijziging", () => {
    const q = all(up("workouts", "w"), up("workout_sets", "s", { workout_id: "w", reps: 8 }), up("workouts", "w", { finished_at: "nu" }));
    expect(q.map((o) => o.table)).toEqual(["workouts", "workout_sets"]);
    expect(q[0].row).toMatchObject({ finished_at: "nu" });
  });
  it("voegt wijzigingen van dezelfde rij samen", () => {
    expect(all(up("workout_sets", "s", { reps: 8, weight_kg: 20 }), up("workout_sets", "s", { reps: 9 }))).toEqual([up("workout_sets", "s", { reps: 9, weight_kg: 20 })]);
  });
  it("verwijderen vervangt wat nog wachtte, en ruimt sets van een verwijderde training op", () => {
    expect(all(up("workout_sets", "s"), del("workout_sets", "s"))).toEqual([del("workout_sets", "s")]);
    expect(all(up("workouts", "w"), up("workout_sets", "s", { workout_id: "w" }), up("workout_sets", "x", { workout_id: "v" }), del("workouts", "w")).map((o) => o.id)).toEqual(["x", "w"]);
  });
  it("legt wachtende wijzigingen over geladen gegevens", () => {
    const rows = [{ id: "a", reps: 8 }, { id: "b", reps: 8 }];
    expect(applyOps(rows, "workout_sets", [up("workout_sets", "a", { reps: 10 }), del("workout_sets", "b"), up("workout_sets", "c", { reps: 5 }), up("workouts", "a", { reps: 99 })])).toEqual([{ id: "a", reps: 10 }, { id: "c", reps: 5 }]);
    expect(applyOps([{ id: "a", workout_id: "w" }], "workout_sets", [del("workouts", "w")])).toEqual([]);
  });
  it("herkent verbindingsfouten", () => {
    expect([0, 401, 429, 503].every(retryable) && ![400, 403, 404, 409].some(retryable)).toBe(true);
    expect(isNetworkError(new TypeError("Load failed")) && isNetworkError({ message: "TypeError: Failed to fetch" })).toBe(true);
    expect(isNetworkError({ message: "duplicate key value" })).toBe(false);
  });
});
