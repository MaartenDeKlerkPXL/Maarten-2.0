# Maarten 2.0

Persoonlijk dashboard (PWA) in het Nederlands: gewoontes, todo's, agenda, fitness, projecten. Donker thema met blauwe accenten, moet werken op iPhone 13 én desktop.

## Stack

- React 19 + TypeScript + Vite + Tailwind v4 (`src/`), hash-routing (`src/lib/router.ts`).
- Supabase (Postgres + RLS + Auth): migraties in `supabase/migrations/`, edge functions in `supabase/functions/`, meldingen via pg_cron → `dispatch_notifications()` → `send-push`.
- Service worker `src/sw.ts` (vite-plugin-pwa, injectManifest) voor pushmeldingen.
- Deploy: GitHub Actions → GitHub Pages (`.github/workflows/deploy.yml`), eigen domein; het basispad komt uit de Pages-instellingen.
- Data laden/opslaan loopt via `src/lib/store.tsx` (`useData()`), optimistisch.

## Uitleg per onderdeel

- **Fitness** (krachttraining, warming-up, voortgang, pushups): [`docs/FITNESS.md`](docs/FITNESS.md)
- **Afvinkkaart** (bolletjes op het vergrendelscherm via de app Scripting): [`docs/AFVINKKAART.md`](docs/AFVINKKAART.md)

## Afspraken

- Persoonlijke data (rooster, verjaardagen, deadlines, repolijst, trainingen) staat **alleen in de database**, nooit in deze publieke repo.
- Elke schemawijziging als migratie in `supabase/migrations/`; RLS `user_id = (select auth.uid())` op elke tabel.
- UI-tekst in het Nederlands; hergebruik de componenten in `src/components/ui.tsx` en de bestaande stijl.
- `npm run build` doet ook de typecheck; `npm test` draait de unit-tests (vitest); `npm run dev` om lokaal te draaien.
- Elke push naar deze branch zet de app live. Voer een migratie dus eerst uit op de database, anders laadt het dashboard niet.
