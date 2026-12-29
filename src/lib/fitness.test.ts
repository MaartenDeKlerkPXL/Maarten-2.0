import { describe, expect, it } from "vitest";
import {
  describeTarget, isDone, metricOf, nextTraining, nextWeekday, occurrences, parseNum, periodOn, pushupPlan, stepWeight, strengthWorkouts,
  suggestNext, sessionsFor, templateItems, trainingWeekStreak, type TrainingPlan,
} from "./fitness";
import type { Exercise, Settings, TemplateExercise, Workout, WorkoutSet, WorkoutTemplate } from "./types";

// Verzonnen schema en datums (7 januari 2030 is een maandag).
const exercise = (o: Partial<Exercise>): Exercise => ({
  id: "press", name: "Press", kind: "weight", grp: "kracht", increment_kg: 2.5, weight_steps: null, instructions: null, sort: 1, active: true, ...o,
});
const template = (id: string, o: Partial<WorkoutTemplate> = {}): WorkoutTemplate => ({
  id, name: id, place: "sportschool", warmup_minutes: 10, warmup_note: null, sort: 1, active: true, ...o,
});
const row = (o: Partial<TemplateExercise>): TemplateExercise => ({
  id: "r", template_id: "X", exercise_id: "press", sort: 1, sets: 3, target_low: 8, target_high: 12, rest_seconds: 90, note: null,
  valid_from: null, valid_until: null, ...o,
});
const workout = (workout_date: string, o: Partial<Workout> = {}): Workout => ({
  id: workout_date, workout_date, notes: null, finished_at: null, created_at: `${workout_date}T10:00:00Z`, kind: "kracht", template_id: null, plan_date: null, ...o,
});
const set = (o: Partial<WorkoutSet>): WorkoutSet => ({
  id: Math.random().toString(), workout_id: "w", exercise_id: "press", set_no: 1, weight_kg: null, reps: null, seconds: null, distance_km: null, level: null, created_at: "", ...o,
});

const plan: TrainingPlan = {
  templates: [template("X"), template("Y"), template("Z")],
  templateExercises: [],
  trainingSchedule: [
    { id: "s1", template_id: "X", weekday: 1, fallback_weekday: 2, valid_from: "2030-01-07", valid_until: null },
    { id: "s2", template_id: "Y", weekday: 5, fallback_weekday: 6, valid_from: "2030-01-07", valid_until: null },
    { id: "s3", template_id: "Z", weekday: 3, fallback_weekday: null, valid_from: "2030-01-21", valid_until: "2030-02-03" },
  ],
  trainingPeriods: [
    { id: "p1", valid_from: "2030-01-07", valid_until: "2030-01-20", week_goal: 2, max_sets: 2 },
    { id: "p2", valid_from: "2030-01-21", valid_until: null, week_goal: 3, max_sets: null },
  ],
  plannedTrainings: [],
};
const list = (p: TrainingPlan, from: string, to: string) => occurrences(p, from, to).map((o) => `${o.date} ${o.template.name}`);

describe("weekschema", () => {
  it("vindt de volgende weekdag, nooit dezelfde dag", () => {
    expect(nextWeekday("2030-01-07", 2)).toBe("2030-01-08");
    expect(nextWeekday("2030-01-07", 1)).toBe("2030-01-14");
    expect(nextWeekday("2030-01-13", 1)).toBe("2030-01-14");
  });
  it("begint en stopt op de geldige datums", () => {
    expect(list(plan, "2030-01-01", "2030-01-13")).toEqual(["2030-01-07 X", "2030-01-11 Y"]);
    expect(list(plan, "2030-01-21", "2030-01-27")).toEqual(["2030-01-21 X", "2030-01-23 Z", "2030-01-25 Y"]);
    expect(list(plan, "2030-02-04", "2030-02-10")).toEqual(["2030-02-04 X", "2030-02-08 Y"]);
  });
  it("verplaatst een training, ook over de grens van de gevraagde periode", () => {
    const moved = { ...plan, plannedTrainings: [{ id: "a", original_date: "2030-01-11", planned_date: "2030-01-10", template_id: "Y", status: "gepland" as const, reason: null }] };
    const [, y] = occurrences(moved, "2030-01-07", "2030-01-13");
    expect(y).toMatchObject({ date: "2030-01-10", original: "2030-01-11", moved: true, lastDay: "2030-01-12" });
    expect(list(moved, "2030-01-11", "2030-01-13")).toEqual([]);
    const later = { ...plan, plannedTrainings: [{ ...moved.plannedTrainings[0], planned_date: "2030-01-15" }] };
    expect(occurrences(later, "2030-01-15", "2030-01-15")[0]).toMatchObject({ date: "2030-01-15", lastDay: "2030-01-15" });
  });
  it("kent extra trainingen buiten het weekschema", () => {
    const extra = { ...plan, plannedTrainings: [{ id: "a", original_date: "2030-01-09", planned_date: "2030-01-09", template_id: "Z", status: "gepland" as const, reason: null }] };
    expect(list(extra, "2030-01-07", "2030-01-13")).toEqual(["2030-01-07 X", "2030-01-09 Z", "2030-01-11 Y"]);
  });
  it("geeft niets terug zonder schema", () => {
    expect(nextTraining({ templates: [], templateExercises: [], trainingSchedule: [], trainingPeriods: [], plannedTrainings: [] }, [], "2030-01-07")).toBeNull();
  });
});

describe("volgende training", () => {
  const at = (today: string, done: Workout[] = [], p = plan) => nextTraining(p, done, today)?.original;
  it("houdt een gemiste training open tot en met de uitwijkdag", () => {
    expect(at("2030-01-07")).toBe("2030-01-07");
    expect(at("2030-01-08")).toBe("2030-01-07");
    expect(at("2030-01-09")).toBe("2030-01-11");
  });
  it("gaat door als hij gedaan is, ook ingehaald of eerder gedaan", () => {
    expect(at("2030-01-07", [workout("2030-01-07")])).toBe("2030-01-11");
    expect(at("2030-01-08", [workout("2030-01-08", { plan_date: "2030-01-07" })])).toBe("2030-01-11");
    expect(at("2030-01-09", [workout("2030-01-09", { plan_date: "2030-01-11" })])).toBe("2030-01-14");
  });
  it("een gekoppelde training telt niet dubbel voor een andere dag", () => {
    const o = occurrences(plan, "2030-01-11", "2030-01-11")[0];
    expect(isDone(o, [workout("2030-01-11", { plan_date: "2030-01-07" })])).toBe(false);
  });
  it("slaat overgeslagen trainingen over", () => {
    const skipped = { ...plan, plannedTrainings: [{ id: "a", original_date: "2030-01-07", planned_date: "2030-01-07", template_id: "X", status: "overgeslagen" as const, reason: "ziek" }] };
    expect(at("2030-01-07", [], skipped)).toBe("2030-01-11");
  });
  it("telt een warming-up of losse cardio niet als training", () => {
    const ex = [exercise({}), exercise({ id: "bike", grp: "warmup", kind: "cardio" }), exercise({ id: "walk", grp: "cardio", kind: "cardio" })];
    const ws = [workout("a"), workout("b"), workout("c")];
    const sets = [set({ workout_id: "a" }), set({ workout_id: "b", exercise_id: "bike" }), set({ workout_id: "c", exercise_id: "walk" })];
    expect(strengthWorkouts(ws, sets, ex).map((w) => w.id)).toEqual(["a"]);
  });
});

describe("sjabloon", () => {
  const p = { ...plan, templateExercises: [row({ id: "2", sort: 2, exercise_id: "curl", sets: 2, valid_until: "2030-01-20" }), row({ id: "1", sort: 1 }), row({ id: "3", exercise_id: "weg" })] };
  const ex = [exercise({}), exercise({ id: "curl" })];
  const items = (d: string) => templateItems(p, ex, "X", d).map((i) => `${i.row.id}:${i.sets}`);
  it("volgt volgorde, geldigheid en het maximum aantal sets", () => {
    expect(items("2030-01-20")).toEqual(["1:2", "2:2"]);
    expect(items("2030-01-21")).toEqual(["1:3"]);
  });
  it("kiest de juiste periode op de grens", () => {
    expect(periodOn(plan.trainingPeriods, "2030-01-20")?.week_goal).toBe(2);
    expect(periodOn(plan.trainingPeriods, "2030-01-21")?.week_goal).toBe(3);
    expect(periodOn(plan.trainingPeriods, "2030-01-06")).toBeNull();
  });
  it("beschrijft het doel", () => {
    expect(describeTarget(exercise({}), row({}))).toBe("8–12");
    expect(describeTarget(exercise({}), row({ target_low: 8, target_high: 8 }))).toBe("8");
    expect(describeTarget(exercise({ kind: "time" }), row({ target_low: 20, target_high: 30 }))).toBe("20–30 sec");
    expect(describeTarget(exercise({}), row({ target_low: null, target_high: null }))).toBe("max");
  });
});

describe("bestaand gedrag", () => {
  it("leest getallen", () => {
    expect([parseNum(""), parseNum("42,5"), parseNum("0")]).toEqual([null, 42.5, 0]);
  });
  it("stapt over de gewichtsreeks of met vaste stappen", () => {
    const stack = exercise({ weight_steps: [10, 20, 35] });
    expect([stepWeight(stack, 20, 1), stepWeight(stack, 35, 1), stepWeight(stack, 10, -1), stepWeight(exercise({}), 10, 1)]).toEqual([35, 35, 10, 12.5]);
  });
  it("stelt zwaarder voor als alle sets vol zijn", () => {
    const ex = exercise({ weight_steps: [10, 20, 35] });
    const s = (reps: number) => sessionsFor(ex, [workout("w")], [1, 2].map((n) => set({ workout_id: "w", set_no: n, weight_kg: 20, reps })))[0];
    expect(suggestNext(ex, s(12))?.weight).toBe(35);
    expect(suggestNext(ex, s(9))?.weight).toBe(20);
  });
  it("berekent het geschatte maximum", () => {
    expect(metricOf(exercise({}), [set({ weight_kg: 30, reps: 10 })]).metric).toBe(40);
  });
  it("telt weken op rij", () => {
    expect(trainingWeekStreak(["2030-01-07", "2030-01-11", "2030-01-14", "2030-01-18"].map((d) => workout(d)), 2, "2030-01-21")).toBe(2);
  });
  it("verhoogt het pushup-doel na 5 van de 7 dagen", () => {
    const s = { pushup_start_date: "2030-01-07", pushup_start_target: 10, pushup_step: 5, pushup_goal: 100 } as Settings;
    const logs = (n: number) => Array.from({ length: n }, (_, i) => ({ id: String(i), log_date: `2030-01-0${7 + i}`.replace("010", "10").replace("011", "11"), reps: 10, created_at: "" }));
    expect(pushupPlan(s, logs(4), "2030-01-14").target).toBe(10);
    expect(pushupPlan(s, logs(5), "2030-01-14").target).toBe(15);
  });
});
