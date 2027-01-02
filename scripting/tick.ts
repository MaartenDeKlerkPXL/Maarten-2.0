import { AppIntentManager, AppIntentProtocol } from "scripting"
import { reloadWidgets, save, saved, tick, withTick, type Card, type Tick } from "./card"

/** Werkt de kaart op het vergrendelscherm bij; app_intents.tsx vult dit in. */
export const screen: { show: (card: Card) => Promise<unknown> } = { show: async () => undefined }

/** Tik op een bolletje: meteen laten zien, dan opslaan in het dashboard, dan de echte stand tonen. */
export const TickIntent = AppIntentManager.register<Tick>({
  name: "TickIntent",
  protocol: AppIntentProtocol.LiveActivityIntent,
  perform: async (t: Tick) => {
    await screen.show(save(withTick(saved(), t)))
    await screen.show(await tick(t))
    reloadWidgets()
  },
})
