# Fitness in Maarten 2.0

Hoe de fitnessmodule in elkaar zit: krachttraining loggen, warming-up, voortgang en pushups.
Alle UI-tekst is Nederlands; gewichten in kg.

## Waar zit wat

| Bestand | Wat |
| --- | --- |
| `src/lib/fitness.ts` | Alle rekenlogica: pushup-schema, gewichtsstappen, voortgangsmaat (e1RM), suggesties voor de volgende training. Geen React. |
| `src/pages/Fitness.tsx` | Overzichtspagina `#/fitness`: statistieken, warming-up-grafiek, krachtoefeningen met sparkline, recente trainingen, pushup-schema-instellingen. |
| `src/pages/Workout.tsx` | Eén training `#/fitness/training/<workout-id>`: warming-up-blok + per oefening sets loggen. |
| `src/components/TrainingPlan.tsx` | Kaart "Volgende training" en `useNextTraining()` (starten/verdergaan). |
| `src/pages/TrainingSchema.tsx` | `#/fitness/schema` (trainingen, komende weken, vaste dagen) en `#/fitness/schema/<id>` (sjabloon bewerken). |
| `src/components/Stepper.tsx` | Getal-invoer met − / + knoppen. |
| `src/lib/fitness.test.ts` | Tests van de rekenlogica (`npm test`). Gebruik verzonnen datums en gewichten: de repo is publiek. |
| `src/components/PushupCard.tsx` | Pushup-kaart (ook op de voorpagina) + `usePushupPlan()`. |
| `src/components/Charts.tsx` | `LineChart` / `BarChart` (eigen SVG, geen library). |
| `src/lib/store.tsx` | Data laden en opslaan (`createWorkout`, `saveSet`, `deleteSet`, `addPushups`, …), optimistisch. |
| `src/lib/types.ts` | `Exercise`, `Workout`, `WorkoutSet`, `PushupLog`, pushup-velden in `Settings`. |
| `supabase/migrations/20260929180000_fitness.sql` | Tabellen, RLS, standaardoefeningen (`seed_fitness`), pushup-melding. |
| `supabase/migrations/20260930150000_exercise_steps.sql` e.v. | `weight_steps` (gewichtsreeks per machine) en latere stapgroottes. |

Routing is hash-based (`src/lib/router.ts`); `App.tsx` herkent `/fitness/training/<id>` en rendert dan `WorkoutPage`.

## Datamodel (Supabase/Postgres, RLS: alleen eigen rijen)

- **`exercises`**: `name`, `kind`, `grp`, `increment_kg`, `weight_steps numeric[]`, `instructions`, `sort`, `active`.
  - `kind` bepaalt hoe je logt en wat "beter" is:
    - `weight`: kg × reps (machines, dumbbells)
    - `assist`: hulpgewicht × reps, **minder = beter**
    - `reps`: alleen herhalingen (bv. optrekken)
    - `time`: seconden (bv. planken)
    - `cardio`: tijd + afstand en/of niveau (fiets, loopband, hardlopen, stairs)
  - `grp`: `warmup` (cardio-keuze bovenaan een training), `kracht`, `core`, `thuis` (zonder apparaten) en `cardio` (losse cardio: buiten of roeien).
  - `weight_steps`: vaste gewichten op de machine. Is die gezet, dan springen de −/+ knoppen en de suggesties naar het vorige/volgende gewicht in deze reeks. Is hij `null`, dan gaat het met `increment_kg` omhoog/omlaag.
- **`workouts`**: één per training (`workout_date`, `notes`, `finished_at`, `kind`, `template_id`, `plan_date`). `plan_date` is de dag volgens het weekschema waar de training bij hoort, ook als je hem eerder of later doet.
- **`workout_sets`**: `workout_id`, `exercise_id`, `set_no`, `weight_kg`, `reps`, `seconds`, `distance_km`, `level`. Alleen de velden die bij het `kind` horen zijn gevuld; lege invoer wordt `null` (nooit 0, zie `parseNum`).
- **`pushup_logs`**: losse invoer per dag (`log_date`, `reps`; negatief = correctie). Het dagtotaal is de som.
- **`settings`** (pushups): `pushup_start_date`, `pushup_start_target`, `pushup_step`, `pushup_goal`, `pushup_current_target`.

Nieuwe accounts krijgen standaardoefeningen via `seed_fitness()` (trigger op `auth.users`). De lijst zelf staat op één plek: `fitness_defaults()` in `…_training_plan.sql`.

### Trainingsplan

- **`workout_templates`** (naam, plek, warming-up) en **`template_exercises`** (volgorde, sets, doel in herhalingen of seconden, rust, notitie, geldig van/tot). Leeg doel = zoveel als netjes lukt.
- **`training_schedule`**: weekdag, sjabloon, uitwijkdag, geldig van/tot.
- **`training_periods`**: weekdoel en maximum aantal sets per periode, zodat oude weken hun eigen doel houden.
- **`planned_trainings`**: alleen de **afwijkingen** van het weekschema (verplaatst, extra, overgeslagen), met `original_date` als sleutel.

`occurrences()` rekent hieruit de geplande trainingen uit; er wordt niets vooruit opgeslagen. Of een training **gedaan** is volgt uit de gelogde training (`isDone`): een `workout` met minstens één kracht-, core- of thuisoefening en dezelfde `plan_date`, of zonder `plan_date` op de geplande dag zelf. `nextTraining()` houdt een gemiste training open tot en met de uitwijkdag. Reken met `original` (niet met de verplaatste datum) voor welke oefeningen en hoeveel sets er gelden.

Het eigen schema (sjablonen, dagen, periodes) staat alleen in de database.

### Huidige oefeningen en stappen

- **Machines** (Seated row, Pec fly, Chest press, Leg curl, Leg extension, Leg press): reeks `27 32 36 41 45 50 54 59 63 68 72 77 81 86 90`.
- **Biceps / Triceps**: reeks `11 13 16 18 21 23 26 28 31 33 36 38 41 43 46 48`.
- **Shoulder press** (dumbbells): geen reeks, stappen van 2 kg.
- **Lat pulldown**: geen reeks, stappen van 5 kg (nog niet zeker, kan veranderen).
- **Optrekken** (`reps`), **Planken** (`time`), **Stairs** (`cardio`), warming-up: Fietsen, Loopband, Hardlopen (`cardio`).
- "Chest press beneden" en "Chin assist" zijn verwijderd.

Er is (nog) geen scherm om oefeningen te bewerken: `saveExercise` bestaat in de store, maar oefeningen en stappen worden nu via SQL aangepast (zie onderaan).

## Een training loggen (`Workout.tsx`)

1. Op `#/fitness` start de kaart **Volgende training** de geplande training (of een losse), of opent de training van vandaag die nog loopt (**Verder**). De oefeningen van het sjabloon staan bovenaan in volgorde; de rest zit onder **Andere oefeningen**.
2. **Warming-up**: kies fiets/loopband/hardlopen (standaard de laatst gebruikte), vul minuten (standaard 10), km en/of niveau in. Dit is één set met `set_no = 1`, automatisch opgeslagen na 450 ms stilte. Zonder km én niveau wordt niets opgeslagen.
3. **Krachtoefening**: klap een oefening open, **+ set** voegt een set toe met slimme standaardwaarden:
   - reps = `DEFAULT_REPS` (8) voor `weight`/`assist`/`reps`;
   - gewicht = vorige set van vandaag → anders de suggestie → anders de vorige training → anders het eerste gewicht van de reeks.
   - Invoer gaat met grote −/+ knoppen (`Stepper`); bij een `weight_steps`-reeks volgen die de reeks (`stepWeight`).
4. De eerste opgeslagen set vinkt automatisch de gewoonte **Sporten** af voor die datum (`useSportHabit`: de gewoonte waarvan de naam `sport` bevat; idempotent via `setHabitDone`).
5. **Training afronden** zet `finished_at` en gaat terug naar het overzicht. Een training verwijderen verwijdert ook de sets.

## Voortgang (`fitness.ts` + `Fitness.tsx`)

- `sessionsFor(ex, workouts, sets)` groepeert de sets per training per oefening, met per sessie één hoofdgetal `metric` (`metricOf`):
  - `weight`: geschat 1RM met **Epley**: `kg × (1 + reps/30)` (beste set).
  - `assist`: laagste hulpgewicht (bij voorkeur van sets met ≥ 5 reps), lager is beter.
  - `reps`: meeste herhalingen; `time`: langste tijd.
  - `cardio`: snelheid in km/u als afstand én tijd bekend zijn, anders het niveau.
- **PR**: badge in de training als de metric van vandaag beter is dan alle eerdere (`isImprovement`, houdt rekening met `assist`).
- Overzicht: sparkline per oefening, **Delta** van eerste naar laatste sessie (voor `weight`/`assist` het verschil in topgewicht in kg), aantal PR's in 30 dagen, trainingen in 30 dagen, en een **weekstreak** (`trainingWeekStreak`: weken achter elkaar waarin het weekdoel van de gewoonte Sporten gehaald is).
- Tik op een oefening voor het detailblad: grafiek, beste prestatie en alle sessies.

## Suggestie voor de volgende keer (`suggestNext`)

Progressive overload met een rep-bereik van **8–12** (`REP_LOW`/`REP_HIGH`), gebaseerd op de vorige sessie:

- `weight`: alle sets ≥ 12 reps → **zwaarder** (volgende stap op de reeks of + `increment_kg`), weer bij 8 reps beginnen. Al op het hoogste gewicht van de reeks → meer herhalingen. Een set onder de 8 → zelfde gewicht, eerst 8+ halen. Anders: zelfde gewicht, +1 rep per set.
- `assist`: alle sets ≥ 12 → minder hulp (− `increment_kg`), anders +1 rep.
- `reps`: beste set + 1. `time`: beste tijd + 10 s. `cardio`: + 0,1 km in dezelfde tijd, of niveau + 1.

## Pushups (`pushupPlan`)

- Start op `pushup_start_target` per dag (vanaf `pushup_start_date`), doel `pushup_goal` (100).
- Per afgelopen week (ma–zo): haal je het dagdoel op **≥ 5 van de 7 dagen** (naar rato in een eerste, onvolledige week), dan gaat het doel volgende week met `pushup_step` omhoog, tot het einddoel.
- De kaart laat het dagdoel, de voortgang, snelle knoppen (+5/+10/+15/+20, eigen aantal, ongedaan maken) en een grafiek zien. Schema aanpassen via het tandwiel op `#/fitness`.
- `usePushupPlan()` schrijft het actuele dagdoel terug naar `settings.pushup_current_target`, zodat de servermelding het juiste doel kent.

## Meldingen

`public.claim_fitness_notifications()` (aangeroepen door `dispatch_notifications()`, elke minuut via pg_cron): binnen 3 uur na `settings.reminder_time` een push "Pushups: nog X te gaan" als het dagdoel nog niet gehaald is, één keer per dag (dedupe via `notification_log` / `_claim`). Voor krachttraining zelf zijn er geen meldingen; de gewoonte Sporten heeft de gewone gewoonte-herinnering.

## Aanpassen

- **Gewichtsreeks of stapgrootte**: werk de rij live bij (`update public.exercises set weight_steps = '{…}', increment_kg = … where name = '…'`) én leg het vast in een nieuwe migratie die ook `fitness_defaults()` opnieuw aanmaakt met dezelfde waarden.
- **Nieuwe oefening**: insert in `exercises` (met juiste `kind`/`grp`/`sort`) + opnemen in `fitness_defaults()`.
- **Oefening verbergen** zonder geschiedenis kwijt te raken: `active = false`. Verwijderen gooit via cascade ook de sets weg.
- Logica wijzigen: houd `fitness.ts` puur (geen React/Supabase), zodat het los te testen is.
- Persoonlijke data (gelogde trainingen, gewichten) staat alleen in de database, niet in deze publieke repo.
