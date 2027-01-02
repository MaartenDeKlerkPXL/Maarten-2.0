import { HStack, Image, LiveActivity, LiveActivityUI, LiveActivityUIExpandedBottom, Text, VStack, type LiveActivityUIBuilder } from "scripting"
import { fit, type Card } from "./card"
import { BLUE, CardView, DARK } from "./ui"

const NAME = "Afvinkkaart"
/** Een kaart op het vergrendelscherm is ongeveer 160 punten hoog: daar passen 2 × 4 bolletjes in. */
const ROWS = 4
const COLUMNS = 2

const builder: LiveActivityUIBuilder<Card> = (card) => {
  const open = card.items.filter((i) => !i.done).length
  return (
    <LiveActivityUI
      content={
        <VStack padding={{ horizontal: 16, vertical: 10 }} activityBackgroundTint={DARK} activitySystemActionForegroundColor="#FFFFFF">
          <CardView card={card} rows={ROWS} columns={COLUMNS} />
        </VStack>
      }
      compactLeading={<Image systemName="checkmark.circle.fill" foregroundStyle={BLUE} />}
      compactTrailing={<Text>{String(open)}</Text>}
      minimal={<Text>{String(open)}</Text>}
    >
      <LiveActivityUIExpandedBottom>
        <HStack><CardView card={card} rows={3} columns={COLUMNS} header={false} /></HStack>
      </LiveActivityUIExpandedBottom>
    </LiveActivityUI>
  )
}

const createCard = LiveActivity.register<Card>(NAME, builder)

/** Alleen wat op de kaart past: iOS laat maximaal 4 kB per kaart toe. */
const trim = (card: Card): Card => {
  const { shown } = fit(card.items, ROWS * COLUMNS)
  const rest = card.items.filter((i) => !i.done && !shown.includes(i)).slice(0, 12)
  return { ...card, items: [...shown, ...rest].map((i) => ({ ...i, title: i.title.slice(0, 32) })) }
}

/** Zet de kaart op het vergrendelscherm of werk de bestaande bij. */
export async function showCard(card: Card, start: boolean): Promise<boolean> {
  const state = trim(card)
  const all = (await LiveActivity.getAllActivities()).filter((a) => a.state !== "dismissed")
  const running = all.filter((a) => a.state !== "ended")
  // een kaart die iOS al stopte maar nog zichtbaar is, kan niet meer bijgewerkt worden: die vervangen
  if (!start && (running.length || !all.length)) {
    for (const a of running) await (await LiveActivity.from<Card>(a.id, NAME))?.update(state)
    return running.length > 0
  }
  // opnieuw starten: iOS haalt een kaart na 8 tot 12 uur weg, zo begint die tijd weer bij nul
  if (!(await createCard().start(state))) return false
  for (const a of all) await (await LiveActivity.from<Card>(a.id, NAME))?.end(state, { dismissTimeInterval: 0 })
  return true
}
