# Afvinkkaart op de iPhone

De taken en gewoontes van vandaag als bolletjes op het vergrendelscherm. Een tik op een bolletje vinkt af in het dashboard.

Een webapp mag zelf geen Live Activity of widget maken. Daarom draait de kaart als script in de iPhone-app **Scripting** (App Store id6479691128).

## Waar zit wat

| Bestand | Wat |
| --- | --- |
| `scripting/card.ts` | Ophalen, afvinken, bewaren op de telefoon en kiezen wat erop past (`fit`). |
| `scripting/ui.tsx` | De bolletjes, gedeeld door kaart en widget. |
| `scripting/live_activity.tsx` | Kaart op het vergrendelscherm: starten en bijwerken (`showCard`). |
| `scripting/tick.ts`, `app_intents.tsx` | Wat er gebeurt bij een tik op een bolletje. |
| `scripting/widget.tsx` | Widget voor het beginscherm, ververst ongeveer elk kwartier. |
| `scripting/index.tsx` | Openen van het script: koppelen en de kaart starten. |
| `scripting/intent.tsx` | Starten vanuit Opdrachten (Shortcuts). |
| `vite-plugin-tick-card.ts` | Maakt bij de build `afvinkkaart.zip` uit `scripting/`; Scripting importeert die van de site. |
| `src/components/TickCardSettings.tsx` | Instellingen → Afvinkkaart: toevoegen, koppelen, starten, loskoppelen. |
| `supabase/migrations/20270102200000_tick_card.sql` | Tabel `card_keys` en de functies `card_items` en `tick_card`. |

## Koppelen en beveiliging

- Het dashboard maakt een willekeurige sleutel van 256 bits en geeft die via `scripting://run_single/Afvinkkaart?koppel=…` aan het script. Daar staat hij in de sleutelhanger.
- De database bewaart alleen de sha256-hash. Opnieuw koppelen maakt de oude sleutel ongeldig; loskoppelen verwijdert hem.
- Met de sleutel kan alleen `tick_card` aangeroepen worden: de lijst van vandaag lezen en daarin taken en gewoontes aan- of uitzetten. Verder niets.
- In `scripting/` staat geen persoonlijke data: het script is voor iedereen te downloaden.

## Wat staat erop

`card_items` bepaalt de lijst: eerst de training van vandaag (ook op de uitwijkdag), dan taken van vandaag, gewoontes, en als laatste taken die te laat zijn. Wedstrijden en andere agenda-items niet.
De regels voor gewoontes zijn die van `weeklyStatus()` en `useWeekly()`; pas ze samen aan.

## Grenzen van iOS

- Een kaart is ongeveer 160 punten hoog: er passen acht bolletjes op. Is er meer, dan vallen afgevinkte eerst weg.
- iOS haalt een kaart na 8 tot 12 uur weg. Opnieuw starten: Instellingen → Afvinkkaart, het script openen, of naast een bolletje op de widget tikken.
- Wat je in het dashboard verandert, komt op de kaart bij de volgende tik of start. Zelf bijwerken vanaf de server kan alleen met Scripting Pro.
- Na een wijziging in `scripting/`: verhoog `version` in `script.json` en voeg de kaart opnieuw toe via Instellingen.
