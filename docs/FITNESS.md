# Fitness in Maarten 2.0

Hoe de fitnessmodule in elkaar zit: krachttraining loggen, warming-up, voortgang, buitencardio, conditietest, pushups en meldingen.
Alle UI-tekst is Nederlands; gewichten in kg.

## Waar zit wat

| Bestand | Wat |
| --- | --- |
| `src/lib/fitness.ts` | Alle rekenlogica: pushup-schema, gewichtsstappen, voortgangsmaat (e1RM), suggesties voor de volgende training. Geen React. |
| `src/pages/Fitness.tsx` | Overzichtspagina `#/fitness`: statistieken, warming-up-grafiek, krachtoefeningen met sparkline, recente trainingen, pushup-schema-instellingen. |
| `src/pages/Workout.tsx` | Eén training `#/fitness/training/<workout-id>`: voortgang, warming-up, oefeningen op volgorde, rusttimer, Klaar. |
| `src/components/GuidedWorkout.tsx` | De oefeningen stap voor stap: gewicht met reden, sets afvinken, later doen, vervangen, uitleg. |
| `src/components/RestTimer.tsx` | Rusttimer (`useRest`, `RestBar`) en scherm aan houden (`useWakeLock`). |
| `src/components/WarmupBlock.tsx` | Warming-up afvinken. |
| `src/lib/outbox.ts` | Wachtrij op het toestel, zodat er zonder bereik niets verloren gaat. Puur, met tests. |
| `src/components/TrainingPlan.tsx` | Kaart "Volgende training" en `useNextTraining()` (starten/verdergaan). |
| `src/pages/TrainingSchema.tsx` | `#/fitness/schema` (trainingen, komende weken, vaste dagen) en `#/fitness/schema/<id>` (sjabloon bewerken). |
| `src/components/WeekPlan.tsx` | Weekplanning op `#/fitness` en `TrainingSheet` (verplaatsen, thuis doen, overslaan met reden, geen zin). |
| `src/components/TrainingRules.tsx` | Knop **Regels** met de eigen regels, ook tijdens een training; `useRule()` toont een regel op het juiste moment. |
| `src/lib/useWeekly.ts` | Weekstand van gewoontes voor Vandaag, Doelen en de gewoontekaart. Sporten volgt het trainingsschema. |
| `src/components/OutdoorCardio.tsx` | Buitencardio: kaart met wat er aan de beurt is, noteren, verplaatsen of ruilen, geschiedenis. |
| `src/components/FitnessTest.tsx` | Conditietest noteren en tests vergelijken. |
| `src/pages/more/Settings.tsx` | Schakelaars per melding. |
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
  - `place`: waar een warming-up kan (`sportschool`, `thuis`, leeg = overal). `counts_as_pushups`: herhalingen tellen mee voor het pushup-dagdoel.
  - `weight_steps`: vaste gewichten op de machine. Is die gezet, dan springen de −/+ knoppen en de suggesties naar het vorige/volgende gewicht in deze reeks. Is hij `null`, dan gaat het met `increment_kg` omhoog/omlaag.
- **`workouts`**: één per training (`workout_date`, `notes`, `finished_at`, `kind`, `template_id`, `plan_date`). `kind`: kracht, `thuis`, `cardio` (buitencardio) of `conditietest`; de laatste twee tellen niet als training. `plan_date` is de dag volgens het weekschema waar de training bij hoort, ook als je hem eerder of later doet.
- **`workout_sets`**: `workout_id`, `exercise_id`, `set_no`, `weight_kg`, `reps`, `seconds`, `distance_km`, `level`. Alleen de velden die bij het `kind` horen zijn gevuld; lege invoer wordt `null` (nooit 0, zie `parseNum`).
- **`workout_exercises`**: klaargezette oefeningen van één training (volgorde, sets, doel, rust, `replaces_id`, `weight_kg`, `weight_choice`). Telt nergens als gedaan: pas een afgevinkte set komt in `workout_sets`. Trainingen van vóór deze tabel hebben hier geen rijen; de pagina toont dan wat er gelogd is.
- **`pushup_logs`**: losse invoer per dag (`log_date`, `reps`; negatief = correctie). Het dagtotaal is de som.
- **`settings`** (pushups): `pushup_start_date`, `pushup_start_target`, `pushup_step`, `pushup_goal`, `pushup_current_target`.

Nieuwe accounts krijgen standaardoefeningen via `seed_fitness()` (trigger op `auth.users`). De lijst zelf staat in `fitness_defaults()` (`…_training_plan.sql`), met een aanvulling in `fitness_home_defaults()` (`…_home_training.sql`).

### Trainingsplan

- **`workout_templates`** (naam, plek, warming-up) en **`template_exercises`** (volgorde, sets, doel in herhalingen of seconden, rust, notitie, geldig van/tot). Leeg doel = zoveel als netjes lukt.
- **`training_schedule`**: weekdag, sjabloon, uitwijkdag, geldig van/tot.
- **`training_periods`**: weekdoel en maximum aantal sets per periode, zodat oude weken hun eigen doel houden.
- **`planned_trainings`**: alleen de **afwijkingen** van het weekschema (verplaatst, extra, overgeslagen), met `original_date` als sleutel.
- **`training_rules`**: eigen regels, zelf aan te passen. `shown_at` bepaalt waar de app een regel ook zelf laat zien: `na_missen` of `geen_zin`.
- **`training_weeks`**: weken die je hebt vastgezet (`week_start` = maandag).
- **`cardio_schedule`**: vaste dag voor buitencardio, geldig van/tot. **`cardio_weeks`**: alleen de afwijkingen per week (andere dag of activiteit).
- `workout_templates.mute_pushups`: op dagen met deze training geen pushup-melding.
- `settings.fitness_test_start`: week van de eerste conditietest, daarna elke 4 weken. Leeg = geen test.

`occurrences()` rekent hieruit de geplande trainingen uit; er wordt niets vooruit opgeslagen. Of een training **gedaan** is volgt uit de gelogde training (`isDone`): een `workout` met minstens één kracht-, core- of thuisoefening en dezelfde `plan_date`, of zonder `plan_date` op de geplande dag zelf. `nextTraining()` houdt een gemiste training open tot en met de uitwijkdag. Reken met `original` (niet met de verplaatste datum) voor welke oefeningen en hoeveel sets er gelden.

Het eigen schema (sjablonen, dagen, periodes) staat alleen in de database.

De migraties `20261230…` zijn in twee transacties uitgevoerd (de eerste vier samen, daarna `outdoor_cardio` en `training_notifications`) en staan daarom niet los in de migratielijst van Supabase. Niet nog eens draaien.

### Huidige oefeningen en stappen

- **Machines** (Seated row, Pec fly, Chest press, Leg curl, Leg extension, Leg press): reeks `27 32 36 41 45 50 54 59 63 68 72 77 81 86 90`.
- **Biceps / Triceps**: reeks `11 13 16 18 21 23 26 28 31 33 36 38 41 43 46 48`.
- **Shoulder press** (dumbbells): geen reeks, stappen van 2 kg.
- **Lat pulldown**: geen reeks, stappen van 5 kg (nog niet zeker, kan veranderen).
- **Optrekken** (`reps`), **Planken** (`time`), **Stairs** (`cardio`), warming-up: Fietsen, Loopband, Hardlopen (`cardio`).
- "Chest press beneden" en "Chin assist" zijn verwijderd.

Er is (nog) geen scherm om oefeningen te bewerken: `saveExercise` bestaat in de store, maar oefeningen en stappen worden nu via SQL aangepast (zie onderaan).

## Missen, verplaatsen en overslaan

`occurrenceStatus()` geeft per geplande training:

| Status | Wanneer | Telt als gemist |
| --- | --- | --- |
| `gedaan` | gelogd bij deze geplande dag, ook thuis | nee |
| `gepland` / `vandaag` / `inhalen` | nog te doen, of gemist maar de uitwijkdag is nog niet voorbij | nee |
| `gemist` | ook de uitwijkdag is voorbij | ja |
| `overgeslagen` | reden werk of iets anders | ja |
| `vrij` | reden ziek, geblesseerd of vakantie (`SKIP_REASONS.excused`) | nee |

- **Verplaatsen** zet alleen `planned_date`; de training blijft bij zijn oorspronkelijke dag en week horen.
- **Geen zin** is geen reden: de app toont de regel en biedt trainen, thuis trainen of verplaatsen aan.
- Ziek, geblesseerd en vakantie kun je tot en met een datum in één keer afmelden, ook achteraf via **Vorige**.
- `missedInRow()` telt gemiste trainingen achter elkaar. Bij één verschijnt "De volgende sla je niet over." Elke latere training, ook een losse, zet hem op 0.

**Weekdoel en streak** (`weekResults`, `weekStreak`): elke week rekent met het doel van de periode die toen gold (`training_periods`), en daarbuiten met het doel van de gewoonte Sporten. Een ingehaalde training telt voor de week waarin hij gepland stond. Een week met een afmelding (`vrij`) of die nog loopt (`bezig`) telt niet mee en breekt niets; haal je het doel toch, dan telt hij gewoon.

## Een training loggen (`Workout.tsx`)

1. Op `#/fitness` start de kaart **Volgende training** de geplande training (of een losse), of opent de training van vandaag die nog loopt (**Verder**). Bij het starten worden de oefeningen van het sjabloon gekopieerd naar `workout_exercises` (`plansFromTemplate`); het sjabloon later wijzigen verandert deze training dus niet.
2. **Warming-up**: kies de soort en tik op het rondje. Minuten zijn genoeg; km en niveau mogen erbij. Eén set met `set_no = 1`.
3. **Oefeningen**: de eerste die niet af is staat open. Je ziet het gewicht met een korte reden, en de sets met een voorstel voor de herhalingen. Afvinken bewaart de set en start de rusttimer. Een afgevinkte set blijft aan te passen of ongedaan te maken.
   - **Gewicht aanpassen**: wijkt het af van het advies, dan vraagt de app **Alleen vandaag** (`vandaag`) of **Vanaf nu** (`vanaf_nu`). Niets gekozen telt als een gewone training.
   - **Later doen** zet de oefening achteraan, **Vervangen** wisselt hem voor vandaag, **Vandaag niet doen** haalt hem weg. Het sjabloon blijft gelijk.
   - De uitleg klap je dicht als je hem kent; dat onthoudt het toestel.
4. **Klaar** zet `finished_at`, en vinkt de gewoonte **Sporten** af als er minstens één kracht-, core- of thuisoefening gelogd is (`strengthWorkouts`; de gewoonte waarvan de naam `sport` bevat).

**Thuistraining**: de knop op de kaart start het eerste actieve sjabloon met plek `thuis`. Hij vervangt de training van vandaag, of een gemiste die nog in te halen is (`replacedByHome`), door diens `plan_date` over te nemen; anders is het een extra training naast het schema. Is een sportschooltraining al gestart maar nog zonder oefening, dan zet **Toch thuis trainen** dezelfde training om. In de lijst herkenbaar aan `kind = 'thuis'`.

**Rusttimer**: bewaart de eindtijd op het toestel en klopt dus na het herladen. Een vergrendelde iPhone laat geen geluid of trilling toe; daarom blijft het scherm tijdens de training aan.

**Zonder bereik**: `workouts`, `workout_sets`, `workout_exercises`, de weekplanning en het afvinken van een gewoonte lopen via de wachtrij (`saveQueued`/`removeQueued` in de store). Elke wijziging staat eerst in `localStorage` en wordt daarna in volgorde verstuurd: meteen, elke 10 seconden en zodra er weer bereik is. Na elke keer laden bewaart de store ook een kopie van de fitnessgegevens, zodat de pagina offline opent.

**Meer dan 1000 rijen**: Supabase geeft er standaard hooguit 1000 per keer terug. Gebruik `all()` in de store voor tabellen die blijven groeien.

## Voortgang (`fitness.ts` + `Fitness.tsx`)

- `sessionsFor(ex, workouts, sets)` groepeert de sets per training per oefening, met per sessie één hoofdgetal `metric` (`metricOf`):
  - `weight`: geschat 1RM met **Epley**: `kg × (1 + reps/30)` (beste set).
  - `assist`: laagste hulpgewicht (bij voorkeur van sets met ≥ 5 reps), lager is beter.
  - `reps`: meeste herhalingen; `time`: langste tijd.
  - `cardio`: bij een warming-up snelheid in km/u als afstand én tijd bekend zijn, anders het niveau. Bij losse cardio (`grp = 'cardio'`) de afstand.
- **PR**: badge in de training als de metric van vandaag beter is dan alle eerdere (`isImprovement`, houdt rekening met `assist`).
- Overzicht: sparkline per oefening, **Delta** van eerste naar laatste sessie (voor `weight`/`assist` het verschil in topgewicht in kg), aantal PR's in 30 dagen, trainingen in 30 dagen, en een **weekstreak** (`weekStreak`, zie hierboven).
- Tik op een oefening voor het detailblad: grafiek, beste prestatie en alle sessies.

## Gewichtsadvies (`advise` + `suggestNext`)

`advise(ex, history, range, today)` geeft gewicht of doel plus een korte reden. Het bereik komt uit de training (`target_low`/`target_high`), anders 8–12.

- **Geen geschiedenis**: geen gewicht verzinnen, maar uitleggen hoe je er een zoekt.
- **Zwaarder**: alle geplande sets gedaan en overal de bovengrens gehaald → volgende stap op de reeks of + `increment_kg`.
- **Gelijk**: anders zelfde gewicht en één herhaling meer dan je zwakste set.
- **Eén stap lichter**: oefening langer dan 14 dagen niet gedaan (`BREAK_DAYS`), of twee keer achter elkaar de ondergrens niet gehaald. Nooit twee stappen tegelijk.
- **Alleen vandaag** telt niet mee voor het advies, wel voor grafieken, PR's en hoe lang geleden het was. **Vanaf nu** maakt het gekozen gewicht het nieuwe werkgewicht (`workWeight`).
- `reps` zonder vast doel: beste set + 1. `time`: zwakste set + 5 seconden. Na een lange pauze: herhaal wat je haalde.

## Buitencardio (`cardioPlans`, `suggestCardio`)

- Een wandeling, fietsrit of roeisessie is een afgeronde `workout` met `kind = 'cardio'` en één set (`distance_km`, `seconds`, en bij wandelen `weight_kg` = rugzak).
- `cardioPlans()` geeft per week de dag en activiteit: om en om wandelen en fietsen. Ruilen en verplaatsen gaan per week. Roeien (slecht weer) schuift de beurt door.
- `suggestCardio()` stelt voor en is altijd aan te passen. Wandelen: eerst ± 45 minuten met 5 kg, dan + 0,5 km tot 8 km, en pas daarna een zwaardere rugzak (5 → 7 → 9 → 10 kg). Fietsen: + 2 km tot 25 km. Nooit verder én zwaarder tegelijk; noteer je dat toch, dan volgt een waarschuwing (`furtherAndHeavier`).
- **Afstand is het hoofdgetal.** De lijn in de grafiek is de verste afstand tot dan toe en kan dus niet dalen; het rugzakgewicht staat in een eigen grafiek. Een langere of zwaardere wandeling is nooit achteruitgang.

## Conditietest (`fitnessTests`, `compareTests`)

- 2 km stevig wandelen zonder rugzak, steeds dezelfde route. Bewaard als `workout` met `kind = 'conditietest'`: tijd in `seconds`, hoe buiten adem (1–10) in `level`, de route in `notes`.
- Elke 4 weken (`isTestWeek`) in plaats van de buitencardio; de volgorde van wandelen en fietsen loopt daarna gewoon door. **Week later** schuift één test op.
- Tijd en buiten adem staan in twee grafieken onder elkaar, allebei omgekeerd: hoger is beter.

## Pushups (`pushupPlan`)

- Start op `pushup_start_target` per dag (vanaf `pushup_start_date`), doel `pushup_goal` (100).
- Per afgelopen week (ma–zo): haal je het dagdoel op **≥ 5 van de 7 dagen** (naar rato in een eerste, onvolledige week), dan gaat het doel volgende week met `pushup_step` omhoog, tot het einddoel.
- De kaart laat het dagdoel, de voortgang, snelle knoppen (+5/+10/+15/+20, eigen aantal, ongedaan maken) en een grafiek zien. Schema aanpassen via het tandwiel op `#/fitness`.
- Push-ups uit een training tellen mee (`trainingPushups`). Ze worden afgeleid uit `workout_sets` en niet nog eens in `pushup_logs` gezet; de servermelding rekent op dezelfde manier.
- `usePushupPlan()` schrijft het actuele dagdoel terug naar `settings.pushup_current_target`, zodat de servermelding het juiste doel kent.

## Meldingen

`dispatch_notifications()` draait elke minuut via pg_cron. `_claim(user, key)` met `notification_log` zorgt dat elke melding één keer gaat. Alles staat in de tijdzone van de gebruiker en is per stuk uit te zetten bij **Meer → Instellingen**.

| Melding | Wanneer | Schakelaar in `settings` |
| --- | --- | --- |
| Morgen training … | 20:00, de avond ervoor. Is een training gemist en kan hij morgen nog, dan meldt hij dat. Niet als de training is afgemeld of al gedaan. | `training_eve_push` |
| Zet je trainingen voor komende week vast | zondag 19:00, alleen als die week nog niet vaststaat | `week_plan_push` |
| Na een gemiste training | 09:00 op de dag van de volgende training | `missed_training_push` |
| Pushups: nog X te gaan | binnen 3 uur na `reminder_time`, als het dagdoel niet gehaald is. Niet op dagen met een sjabloon met `mute_pushups`. | `pushup_push` |

- `claim_training_notifications(p_now)` doet de eerste drie, `claim_fitness_notifications()` de pushups. `p_now` is er alleen om te testen.
- `training_occurrences()` en `trainings_missed()` rekenen het schema in de database uit, met **dezelfde regels** als `occurrences()`, `isDone()` en `missedInRow()` in `fitness.ts`. Wijzig je de ene, wijzig dan ook de andere.
- De gewoonte Sporten zit niet meer in de algemene gewoonteherinnering zodra er een trainingsschema is.

## Aanpassen

- **Gewichtsreeks of stapgrootte**: werk de rij live bij (`update public.exercises set weight_steps = '{…}', increment_kg = … where name = '…'`) én leg het vast in een nieuwe migratie die ook `fitness_defaults()` opnieuw aanmaakt met dezelfde waarden.
- **Nieuwe oefening**: insert in `exercises` (met juiste `kind`/`grp`/`sort`) + opnemen in `fitness_defaults()`.
- **Oefening verbergen** zonder geschiedenis kwijt te raken: `active = false`. Verwijderen gooit via cascade ook de sets weg.
- Logica wijzigen: houd `fitness.ts` puur (geen React/Supabase), zodat het los te testen is.
- Persoonlijke data (gelogde trainingen, gewichten) staat alleen in de database, niet in deze publieke repo.
