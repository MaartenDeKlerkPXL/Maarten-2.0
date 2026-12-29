import { useMemo } from "react";
import { addIsoDays, isoDow, parseIso } from "./dates";
import { habitUnits, isDone, missedInRow, occurrences, strengthWorkouts, weekKey, weekResults, weekStreak } from "./fitness";
import { logSet, weekCount, weeklyStatus, weeklyStreak, type WeeklyStatus } from "./logic";
import { useData } from "./store";
import { useToday } from "./hooks";
import type { Habit } from "./types";

export const isSportHabit = (h: Habit) => /sport/i.test(h.name);

export interface Weekly {
  /** gewoonte met het doel en de dagen die deze week gelden */
  habit: Habit;
  done: Set<string>;
  count: number;
  streak: number;
  status: WeeklyStatus;
  /** gemiste trainingen achter elkaar (alleen Sporten) */
  missed: number;
}

/** Weekstand van gewoontes. Sporten volgt het trainingsschema: weekdoel per periode, geplande en ingehaalde dagen. */
export function useWeeklyOf(): (habit: Habit) => Weekly {
  const data = useData();
  const today = useToday();
  const { habitLogs, templates, templateExercises, trainingSchedule, trainingPeriods, plannedTrainings, workouts, sets, exercises } = data;
  return useMemo(() => {
    const plan = { templates, templateExercises, trainingSchedule, trainingPeriods, plannedTrainings };
    const trained = strengthWorkouts(workouts, sets, exercises);
    return (habit: Habit): Weekly => {
      const done = logSet(habitLogs, habit.id);
      if (!isSportHabit(habit) || habit.frequency !== "weekly" || !trainingSchedule.length) {
        return {
          habit, done, count: weekCount(done, today), streak: weeklyStreak(done, habit.target_per_week, today), status: weeklyStatus(habit, done, today), missed: 0,
        };
      }
      const results = weekResults(plan, trained, habitUnits(done, trained), today, habit.target_per_week);
      const now = results[results.length - 1];
      const week = weekKey(today);
      const planned = occurrences(plan, week, addIsoDays(week, 6)).filter((o) => !o.skipped);
      const open = occurrences(plan, addIsoDays(today, -7), today).filter((o) => !o.skipped && o.lastDay >= today && !isDone(o, trained));
      const dow = (d: string) => isoDow(parseIso(d));
      const status: WeeklyStatus = done.has(today) ? "done-today" : now.count >= now.goal ? "goal-met"
        : open.some((o) => o.date === today) ? "planned" : open.length ? "backup" : "open";
      return {
        habit: {
          ...habit, target_per_week: now.goal, planned_days: planned.map((o) => dow(o.date)),
          backup_days: planned.filter((o) => o.lastDay > o.date && o.lastDay <= addIsoDays(week, 6)).map((o) => dow(o.lastDay)),
        },
        done, count: now.count, streak: weekStreak(results), status, missed: missedInRow(plan, trained, today),
      };
    };
  }, [habitLogs, templates, templateExercises, trainingSchedule, trainingPeriods, plannedTrainings, workouts, sets, exercises, today]);
}
