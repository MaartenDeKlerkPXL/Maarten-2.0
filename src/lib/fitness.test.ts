import { describe, expect, it } from "vitest";
import {
  cardioLogs, cardioPlans, cardioRecords, compareTests, describeCardio, fitnessTests, fmtDuration, furtherAndHeavier, suggestCardio,
  advise, describeTarget, habitUnits, isDone, metricOf, missedInRow, occurrenceStatus, nextTraining, plansFromTemplate, replacedByHome, nextWeekday, occurrences, parseNum, periodOn, pushupPlan, stepWeight, strengthWorkouts,
  suggestNext, sessionsFor, templateItems, trainingPushups, trainingUnits, weekResults, weekStreak, workoutSteps, type TrainingPlan,
} from "./fitness";
import type { Exercise, Settings, TemplateExercise, Workout, WorkoutExercise, WorkoutSet, WorkoutTemplate } from "./types";

// Verzonnen schema en datums (7 januari 2030 is een maandag).
const exercise = (o: Partial<Exercise>): Exercise => ({
  id: "press", name: "Press", kind: "weight", grp: "kracht", increment_kg: 2.5, weight_steps: null, instructions: null, place: null, counts_as_pushups: false, sort: 1, active: true, ...o,
});
const template = (id: string, o: Partial<WorkoutTemplate> = {}): WorkoutTemplate => ({
  id, name: id, place: "sportschool", warmup_minutes: 10, warmup_note: null, sort: 1, active: true, mute_pushups: false, ...o,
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
  it("verhoogt het pushup-doel na 5 van de 7 dagen", () => {
    const s = { pushup_start_date: "2030-01-07", pushup_start_target: 10, pushup_step: 5, pushup_goal: 100 } as Settings;
    const logs = (n: number) => Array.from({ length: n }, (_, i) => ({ id: String(i), log_date: `2030-01-0${7 + i}`.replace("010", "10").replace("011", "11"), reps: 10, created_at: "" }));
    expect(pushupPlan(s, logs(4), "2030-01-14").target).toBe(10);
    expect(pushupPlan(s, logs(5), "2030-01-14").target).toBe(15);
  });
});

describe("gewichtsadvies", () => {
  const stack = exercise({ weight_steps: [10, 20, 35, 40] });
  const range = { low: 8, high: 12 };
  type Log = [date: string, sets: [kg: number, reps: number][], plan?: Partial<WorkoutExercise>];
  const planned = (o: Partial<WorkoutExercise>): WorkoutExercise => ({
    id: "p", workout_id: "w", exercise_id: "press", replaces_id: null, sort: 1, sets: 2, target_low: 8, target_high: 12, rest_seconds: 90, note: null,
    weight_kg: null, weight_choice: null, created_at: "", ...o,
  });
  const history = (logs: Log[], ex = stack) =>
    sessionsFor(ex, logs.map(([d]) => workout(d)), logs.flatMap(([d, sets]) => sets.map(([weight_kg, reps], i) => set({ workout_id: d, set_no: i + 1, weight_kg, reps }))),
      logs.flatMap(([d, , p]) => (p ? [planned({ workout_id: d, ...p })] : [])));
  const advice = (logs: Log[], today = "2030-01-20", ex = stack) => advise(ex, history(logs, ex), range, today);

  it("verzint geen gewicht zonder geschiedenis", () => {
    expect(advice([])).toMatchObject({ weight: null, reason: expect.stringContaining("Begin licht") });
  });
  it("gaat een stap zwaarder als alle sets vol zijn, met reden", () => {
    expect(advice([["2030-01-14", [[20, 12], [20, 12]]]])).toMatchObject({ weight: 35, reps: 8, reason: "Vorige keer haalde je alle sets van 12 op 20 kg." });
  });
  it("gaat niet zwaarder als er geplande sets ontbraken", () => {
    expect(advice([["2030-01-14", [[20, 12]], { sets: 3 }]])).toMatchObject({ weight: 20, reps: 12, reason: expect.stringContaining("1 van de 3 sets") });
  });
  it("vraagt op hetzelfde gewicht één herhaling meer dan de zwakste set", () => {
    expect(advice([["2030-01-14", [[20, 11], [20, 9]]]])).toMatchObject({ weight: 20, reps: 10 });
  });
  it("blijft staan op het zwaarste gewicht", () => {
    expect(advice([["2030-01-14", [[40, 12], [40, 12]]]])).toMatchObject({ weight: 40, reps: 12 });
  });
  it("blijft na één keer tekortkomen, en gaat na twee keer een stap lichter", () => {
    expect(advice([["2030-01-14", [[35, 8], [35, 6]]]])).toMatchObject({ weight: 35, reps: 8 });
    expect(advice([["2030-01-10", [[35, 7], [35, 6]]], ["2030-01-14", [[35, 8], [35, 6]]]])).toMatchObject({ weight: 20, reason: expect.stringContaining("Twee keer achter elkaar") });
  });
  it("zakt niet meteen nog een stap na één tegenvaller op het lichtere gewicht", () => {
    expect(advice([["2030-01-06", [[40, 6]]], ["2030-01-10", [[35, 6]]]]).weight).toBe(35);
  });
  it("gaat na meer dan 14 dagen één stap lichter, niet bij precies 14", () => {
    const logs: Log[] = [["2030-01-01", [[35, 12], [35, 12]]]];
    expect(advice(logs, "2030-01-15").weight).toBe(40);
    expect(advice(logs, "2030-01-16")).toMatchObject({ weight: 20, reason: expect.stringContaining("15 dagen niet") });
  });
  it("zakt nooit twee stappen tegelijk en niet onder het lichtste gewicht", () => {
    expect(advice([["2030-01-01", [[35, 6]]], ["2030-01-04", [[35, 6]]]], "2030-02-20").weight).toBe(20);
    expect(advice([["2030-01-01", [[10, 6]]]], "2030-02-20")).toMatchObject({ weight: 10, reason: expect.stringContaining("al het lichtste") });
  });
  it("laat 'alleen vandaag' buiten het advies, maar telt het wel als gedaan", () => {
    const logs: Log[] = [["2030-01-01", [[20, 9], [20, 9]]], ["2030-01-12", [[35, 12], [35, 12]], { weight_kg: 35, weight_choice: "vandaag" }]];
    expect(advice(logs, "2030-01-18")).toMatchObject({ weight: 20, reps: 10 });
  });
  it("gaat bij 'vanaf nu' verder vanaf het gekozen gewicht, ook als je begon met zwaarder", () => {
    expect(advice([["2030-01-14", [[35, 6], [20, 10], [20, 10]], { sets: 3, weight_kg: 20, weight_choice: "vanaf_nu" }]])).toMatchObject({ weight: 20, reps: 11 });
  });
  it("gebruikt increment_kg zonder gewichtsreeks", () => {
    const free = exercise({ increment_kg: 2 });
    expect(advice([["2030-01-14", [[10, 12], [10, 12]]]], "2030-01-20", free).weight).toBe(12);
    expect(advice([["2030-01-01", [[10, 12]]]], "2030-02-20", free).weight).toBe(8);
  });
  it("bouwt tijd en herhalingen rustig op", () => {
    const plank = exercise({ kind: "time" });
    const t = (seconds: number[]) => sessionsFor(plank, [workout("2030-01-14")], seconds.map((x, i) => set({ workout_id: "2030-01-14", set_no: i + 1, seconds: x })));
    expect(advise(plank, [], { low: 20, high: 30 }, "2030-01-20").seconds).toBe(20);
    expect(advise(plank, t([30, 25]), { low: 20, high: 30 }, "2030-01-20").seconds).toBe(30);
    expect(advise(plank, t([30, 25]), { low: 20, high: 30 }, "2030-02-20").seconds).toBe(25);
    const body = exercise({ kind: "reps" });
    const r = (reps: number[]) => sessionsFor(body, [workout("2030-01-14")], reps.map((x, i) => set({ workout_id: "2030-01-14", set_no: i + 1, reps: x })));
    expect(advise(body, r([12, 10]), { low: 10, high: 12 }, "2030-01-20").reps).toBe(11);
    expect(advise(body, r([12, 12]), { low: 10, high: 12 }, "2030-01-20").reps).toBe(12);
    expect(advise(body, r([14, 11]), { low: null, high: null }, "2030-01-20").reps).toBe(15);
  });
  it("telt alleen afgevinkte sets", () => {
    const plans = [planned({ id: "b", exercise_id: "curl", sort: 2 }), planned({ id: "a", sort: 1 })];
    const steps = workoutSteps(plans, [stack, exercise({ id: "curl" })], [set({ workout_id: "w", reps: 8 })], "w");
    expect(steps.map((s) => [s.plan.id, s.done.length, s.complete])).toEqual([["a", 1, false], ["b", 0, false]]);
  });
});

describe("thuistraining", () => {
  // maandag X (inhalen kan dinsdag), vrijdag Y (inhalen kan zaterdag)
  const nextOn = (today: string, done: Workout[] = []) => nextTraining(plan, done, today);
  const home = (date: string, o: Partial<Workout> = {}) => workout(date, { kind: "thuis", template_id: "H", ...o });

  it("vervangt de training van vandaag of een gemiste, niet een latere", () => {
    expect(replacedByHome(nextOn("2030-01-07"), "2030-01-07")?.original).toBe("2030-01-07");
    expect(replacedByHome(nextOn("2030-01-08"), "2030-01-08")?.original).toBe("2030-01-07");
    expect(replacedByHome(nextOn("2030-01-09"), "2030-01-09")).toBeNull();
    expect(replacedByHome(null, "2030-01-09")).toBeNull();
  });
  it("telt als gedaan voor de vervangen training", () => {
    expect(nextOn("2030-01-08", [home("2030-01-08", { plan_date: "2030-01-07" })])?.original).toBe("2030-01-11");
  });
  it("een extra thuistraining laat de volgende training staan", () => {
    expect(nextOn("2030-01-09", [workout("2030-01-07"), home("2030-01-09")])?.original).toBe("2030-01-11");
  });
  it("push-ups uit een training tellen mee voor het dagdoel, andere oefeningen niet", () => {
    const ex = [exercise({ id: "push", kind: "reps", counts_as_pushups: true }), exercise({ id: "squat" })];
    const sets = [set({ id: "a", exercise_id: "push", workout_id: "2030-01-07", reps: 12 }), set({ id: "b", exercise_id: "push", workout_id: "2030-01-07", reps: 9 }), set({ id: "c", exercise_id: "squat", workout_id: "2030-01-07", reps: 10 }), set({ id: "d", exercise_id: "push", workout_id: "weg", reps: 50 })];
    const logs = trainingPushups([home("2030-01-07")], sets, ex);
    expect(logs.map((l) => [l.log_date, l.reps])).toEqual([["2030-01-07", 12], ["2030-01-07", 9]]);
    const settings = { pushup_start_date: "2030-01-07", pushup_start_target: 20, pushup_step: 5, pushup_goal: 100 } as Settings;
    expect(pushupPlan(settings, logs, "2030-01-07").byDay.get("2030-01-07")).toBe(21);
  });
  it("zet geen vast aantal klaar bij zoveel als netjes lukt", () => {
    const items = templateItems({ ...plan, templateExercises: [row({ template_id: "H", exercise_id: "push", target_low: null, target_high: null })] }, [exercise({ id: "push", kind: "reps" })], "H", "2030-01-07");
    expect(plansFromTemplate(items, "w", "", () => "p")[0]).toMatchObject({ target_low: null, target_high: null });
  });
});

describe("overslaan, weekdoel en streak", () => {
  // maandag X (dinsdag inhalen) en vrijdag Y (zaterdag); vanaf 21 januari ook woensdag Z en een weekdoel van 3
  const p: TrainingPlan = { ...plan, trainingPeriods: [
    { id: "p1", valid_from: "2030-01-07", valid_until: "2030-01-20", week_goal: 2, max_sets: null },
    { id: "p2", valid_from: "2030-01-21", valid_until: null, week_goal: 3, max_sets: null },
  ] };
  const skip = (original_date: string, reason: string) => ({ id: original_date, original_date, planned_date: original_date, template_id: null, status: "overgeslagen" as const, reason });
  const withPlanned = (...plannedTrainings: TrainingPlan["plannedTrainings"]) => ({ ...p, plannedTrainings });
  const did = (...days: string[]) => days.map((d) => { const [date, plan_date] = d.split("<"); return workout(date, { plan_date: plan_date ?? date }); });
  const results = (pl: TrainingPlan, done: Workout[], today: string) => weekResults(pl, done, trainingUnits(done), today, 2);
  const streak = (pl: TrainingPlan, done: Workout[], today: string) => weekStreak(results(pl, done, today));
  const W1 = ["2030-01-07", "2030-01-11"], W2 = ["2030-01-14", "2030-01-18"], W3 = ["2030-01-21", "2030-01-23", "2030-01-25"];

  it("houdt de reeks heel als het weekdoel van 2 naar 3 gaat", () => {
    const done = did(...W1, ...W2, ...W3);
    expect(streak(p, done, "2030-01-28")).toBe(3);
    expect(results(p, done, "2030-01-28").map((r) => `${r.count}/${r.goal} ${r.status}`)).toEqual(["2/2 gehaald", "2/2 gehaald", "3/3 gehaald", "0/3 bezig"]);
    expect(streak(p, did(...W1, ...W2), "2030-01-21")).toBe(2);
    expect(streak(p, did(...W1, ...W2, "2030-01-21", "2030-01-23"), "2030-01-28")).toBe(0);
  });
  it("oude weken van vóór het schema rekenen met het oude doel", () => {
    const old = [workout("2029-12-31"), workout("2030-01-02")];
    expect(streak(p, [...old, ...did(...W1)], "2030-01-14")).toBe(2);
  });
  it("een ingehaalde training telt voor de week waarin hij gepland stond", () => {
    const sunday: TrainingPlan = { ...p, trainingSchedule: [{ id: "a", template_id: "X", weekday: 4, fallback_weekday: 5, valid_from: "2030-01-07", valid_until: null }, { id: "b", template_id: "Y", weekday: 7, fallback_weekday: 1, valid_from: "2030-01-07", valid_until: null }] };
    // zondag 13 januari gemist: maandag kan nog, dus nog niets gebroken
    expect(results(sunday, did("2030-01-10"), "2030-01-14").map((r) => r.status)).toEqual(["bezig", "bezig"]);
    expect(results(sunday, did("2030-01-10"), "2030-01-15").map((r) => r.status)).toEqual(["gemist", "bezig"]);
    const done = did("2030-01-10", "2030-01-14<2030-01-13");
    expect(results(sunday, done, "2030-01-14").map((r) => r.count)).toEqual([2, 0]);
    expect(streak(sunday, done, "2030-01-14")).toBe(1);
  });
  it("ziek, geblesseerd en vakantie breken niets; werk en iets anders wel", () => {
    const done = did(...W1, "2030-01-14", ...W3);
    for (const r of ["ziek", "geblesseerd", "vakantie"]) expect(streak(withPlanned(skip("2030-01-18", r)), done, "2030-01-28")).toBe(2);
    for (const r of ["werk", "iets anders"]) expect(streak(withPlanned(skip("2030-01-18", r)), done, "2030-01-28")).toBe(1);
  });
  it("weekdoel gehaald ondanks ziek telt gewoon mee", () => {
    expect(streak(withPlanned(skip("2030-01-18", "ziek")), did(...W1, "2030-01-14", "2030-01-19"), "2030-01-21")).toBe(2);
  });
  it("verplaatsen is geen missen", () => {
    const moved = withPlanned({ id: "m", original_date: "2030-01-11", planned_date: "2030-01-13", template_id: null, status: "gepland", reason: null });
    const at = (today: string, done: Workout[]) => occurrenceStatus(occurrences(moved, "2030-01-13", "2030-01-13")[0], done, today);
    expect([at("2030-01-12", []), at("2030-01-13", []), at("2030-01-14", []), at("2030-01-13", did("2030-01-13<2030-01-11"))]).toEqual(["gepland", "vandaag", "gemist", "gedaan"]);
    expect(missedInRow(moved, did("2030-01-07"), "2030-01-12")).toBe(0);
  });
  it("telt gemiste trainingen achter elkaar", () => {
    expect(missedInRow(p, did("2030-01-07"), "2030-01-12")).toBe(0); // vandaag nog in te halen
    expect(missedInRow(p, did("2030-01-07"), "2030-01-13")).toBe(1);
    expect(missedInRow(p, did("2030-01-07"), "2030-01-16")).toBe(2);
    expect(missedInRow(p, did("2030-01-07", "2030-01-14"), "2030-01-16")).toBe(0);
    expect(missedInRow(p, [...did("2030-01-07"), workout("2030-01-12", { plan_date: null, kind: "thuis" })], "2030-01-13")).toBe(0);
  });
  it("ziek is geen gemiste training, werk wel, ook als je het vooraf meldt", () => {
    expect(missedInRow(withPlanned(skip("2030-01-11", "ziek")), did("2030-01-07"), "2030-01-13")).toBe(0);
    expect(missedInRow(withPlanned(skip("2030-01-11", "werk")), did("2030-01-07"), "2030-01-10")).toBe(1);
    expect(missedInRow(withPlanned(skip("2030-01-14", "ziek")), did("2030-01-07"), "2030-01-16")).toBe(1);
  });
  it("koppelt afgevinkte dagen aan de week van de training", () => {
    expect(habitUnits(["2030-01-15", "2030-01-10"], did("2030-01-15<2030-01-13"))).toEqual([{ date: "2030-01-15", week: "2030-01-07" }, { date: "2030-01-10", week: "2030-01-07" }]);
  });
});

describe("buitencardio", () => {
  const exs = [
    exercise({ id: "walk", name: "Wandelen met rugzak", kind: "cardio", grp: "cardio" }), exercise({ id: "bike", name: "Buiten fietsen", kind: "cardio", grp: "cardio" }),
    exercise({ id: "row", name: "Roeien", kind: "cardio", grp: "cardio" }),
  ];
  type Entry = [date: string, ex: "walk" | "bike" | "row", km: number | null, kg?: number, minutes?: number];
  const make = (...entries: Entry[]) => {
    const ws = entries.map(([d]) => workout(d, { id: `c${d}`, kind: "cardio" }));
    const ss = entries.map(([d, exercise_id, km, kg, minutes]) => ({ id: `s${d}`, workout_id: `c${d}`, exercise_id, set_no: 1, weight_kg: kg ?? null, reps: null, seconds: minutes ? minutes * 60 : null, distance_km: km, level: null, created_at: "" }));
    return { ws, ss, logs: cardioLogs(ws, ss, exs) };
  };
  const tuesday = [{ id: "t", weekday: 2, valid_from: "2030-01-12", valid_until: "2030-02-10" }, { id: "f", weekday: 5, valid_from: "2030-02-11", valid_until: null }];
  const plans = (logs: ReturnType<typeof make>["logs"], today: string, weeks: Parameters<typeof cardioPlans>[1] = []) => cardioPlans(tuesday, weeks, logs, today).map((p) => `${p.date} ${p.activity}`);

  it("wisselt per week en volgt de vaste dag van die periode", () => {
    expect(plans([], "2030-01-09")).toEqual(["2030-01-15 wandelen", "2030-01-22 fietsen", "2030-01-29 wandelen", "2030-02-05 fietsen", "2030-02-15 wandelen"]);
    expect(plans(make(["2030-01-15", "walk", 4]).logs, "2030-01-16").slice(0, 2)).toEqual(["2030-01-15 wandelen", "2030-01-22 fietsen"]);
  });
  it("ruilen en verplaatsen gelden voor één week en daarna wisselt het gewoon door", () => {
    const own = [{ id: "o", week_start: "2030-01-14", planned_date: "2030-01-17", activity: "fietsen" as const }];
    expect(plans([], "2030-01-14", own).slice(0, 3)).toEqual(["2030-01-17 fietsen", "2030-01-22 wandelen", "2030-01-29 fietsen"]);
  });
  it("roeien bij slecht weer schuift de beurt door", () => {
    expect(plans(make(["2030-01-15", "walk", 4], ["2030-01-22", "row", null, undefined, 20]).logs, "2030-01-23").slice(0, 2)).toEqual(["2030-01-22 roeien", "2030-01-29 fietsen"]);
  });

  it("begint met 45 minuten en 5 kg", () => {
    expect(suggestCardio("wandelen", [], "2030-01-15")).toMatchObject({ km: null, kg: 5, minutes: 45 });
    expect(suggestCardio("fietsen", [], "2030-01-15")).toMatchObject({ km: null, kg: null, minutes: 45 });
  });
  it("wandelen: eerst verder tot 8 km, dan pas zwaarder tot 10 kg, nooit allebei", () => {
    let entries: Entry[] = [["2030-01-01", "walk", 6.8, 5, 80]];
    const path: string[] = [];
    for (let i = 1; i <= 9; i++) {
      const date = `2030-${String(1 + Math.floor((i * 14) / 28)).padStart(2, "0")}-${i % 2 ? "15" : "01"}`;
      const s = suggestCardio("wandelen", make(...entries).logs, date);
      const prev = entries[entries.length - 1];
      expect(s.km! > prev[2]! && s.kg! > prev[3]!).toBe(false);
      expect(s.km! >= prev[2]! && s.kg! >= prev[3]!).toBe(true);
      path.push(`${s.km}/${s.kg}`);
      entries = [...entries, [date, "walk", s.km, s.kg!, s.minutes!]];
    }
    expect(path).toEqual(["7.3/5", "7.8/5", "8/5", "8/7", "8/9", "8/10", "8/10", "8/10", "8/10"]);
  });
  it("fietsen: steeds 2 km verder tot 25 km", () => {
    const next = (km: number) => suggestCardio("fietsen", make(["2030-01-01", "bike", km, undefined, 60]).logs, "2030-01-15").km;
    expect([next(12), next(24), next(25), next(30)]).toEqual([14, 25, 25, 25]);
  });
  it("een mindere dag, dezelfde week of een lange pauze", () => {
    expect(suggestCardio("wandelen", make(["2030-01-01", "walk", 6, 5], ["2030-01-15", "walk", 4, 5]).logs, "2030-01-29")).toMatchObject({ km: 6.5, kg: 5 });
    expect(suggestCardio("wandelen", make(["2030-01-01", "walk", 8, 5], ["2030-01-15", "walk", 5, 5]).logs, "2030-01-29")).toMatchObject({ km: 8, kg: 5 });
    expect(suggestCardio("wandelen", make(["2030-01-15", "walk", 6, 5]).logs, "2030-01-18")).toMatchObject({ km: 6, kg: 5 });
    expect(suggestCardio("wandelen", make(["2030-01-15", "walk", 6, 5]).logs, "2030-03-20")).toMatchObject({ km: 6, kg: 5 });
    expect(suggestCardio("wandelen", make(["2030-01-15", "walk", 6]).logs, "2030-01-29")).toMatchObject({ km: 6, kg: 5 });
  });
  it("waarschuwt alleen als je verder én zwaarder gaat", () => {
    const { logs } = make(["2030-01-08", "walk", 6, 5], ["2030-01-15", "walk", 6.5, 5]);
    const now = (date: string, km: number, kg: number) => furtherAndHeavier(logs, { date, km, kg });
    expect([now("2030-01-22", 7, 7), now("2030-01-22", 7, 5), now("2030-01-22", 6, 7)]).toEqual([true, false, false]);
    expect(now("2030-01-17", 6, 7)).toBe(true); // eerder deze week al verder
  });
  it("noemt langer of zwaarder een record en noemt nooit iets achteruitgang", () => {
    const { logs } = make(["2030-01-01", "walk", 6, 5], ["2030-01-08", "walk", 5, 9], ["2030-01-15", "walk", 7, 5], ["2030-01-22", "walk", 4, 5]);
    expect([...cardioRecords(logs).values()]).toEqual([[], ["Zwaarste rugzak"], ["Verste tot nu toe"], []]);
  });
  it("afstand is het hoofdgetal, en het telt niet als krachttraining", () => {
    const { ws, ss, logs } = make(["2030-01-15", "walk", 6, 5, 90]);
    expect(metricOf(exs[0], ss).metric).toBe(6);
    expect(strengthWorkouts(ws, ss, exs)).toEqual([]);
    expect(describeCardio(logs[0])).toBe("1 u 30 min · 4 km/u · 5 kg rugzak");
  });

  it("elke 4 weken een conditietest, zonder de volgorde te veranderen", () => {
    const test = (dates: string[] = []) => ({ start: "2030-01-15", dates });
    const at = (today: string, logs = make().logs, own: Parameters<typeof cardioPlans>[1] = [], dates: string[] = []) => cardioPlans(tuesday, own, logs, today, test(dates)).map((p) => `${p.date.slice(5)} ${p.activity}${p.done ? " ✓" : ""}`);
    expect(at("2030-01-14")).toEqual(["01-15 conditietest", "01-22 wandelen", "01-29 fietsen", "02-05 wandelen", "02-15 conditietest", "02-22 fietsen"]);
    expect(at("2030-01-16", make().logs, [], ["2030-01-15"])[0]).toBe("01-15 conditietest ✓");
    // gewandeld in de testweek: de test staat nog open
    expect(at("2030-01-16", make(["2030-01-15", "walk", 4]).logs)[0]).toBe("01-15 conditietest");
    // een week opschuiven
    const own = [{ id: "a", week_start: "2030-01-14", planned_date: null, activity: "wandelen" as const }, { id: "b", week_start: "2030-01-21", planned_date: null, activity: "conditietest" as const }];
    expect(at("2030-01-14", make().logs, own).slice(0, 4)).toEqual(["01-15 wandelen", "01-22 conditietest", "01-29 fietsen", "02-05 wandelen"]);
  });
  it("vergelijkt twee tests", () => {
    const ws = [workout("2030-01-15", { id: "a", kind: "conditietest", notes: "rondje park" }), workout("2030-02-12", { id: "b", kind: "conditietest" })];
    const set = (workout_id: string, seconds: number, level: number) => ({ id: workout_id, workout_id, exercise_id: "t", set_no: 1, weight_kg: null, reps: null, seconds, distance_km: 2, level, created_at: "" });
    const [a, b] = fitnessTests(ws, [set("b", 1160, 5), set("a", 1230, 7)]);
    expect([a.date, a.route, fmtDuration(a.seconds)]).toEqual(["2030-01-15", "rondje park", "20:30"]);
    expect(compareTests(a, b)).toBe("1:10 min sneller · 2 punten minder buiten adem");
    expect(compareTests(b, { ...a, seconds: 1165, breath: 5 })).toBe("5 sec langzamer · even veel buiten adem");
  });
});
