import { Button, HStack, Image, Spacer, Text, VStack } from "scripting"
import { TickIntent } from "./tick"
import { dayName, fit, type Card, type Item } from "./card"

export const BLUE = "#4F8CFF"
export const DARK = "#0A1224"
const DIM = "#8FA0C2"
const RED = "#FF8A8A"

function Bubble({ item, day, size, font, lines, time }: { item: Item; day: string; size: number; font: number; lines: number; time: boolean }) {
  return (
    <Button intent={TickIntent({ day, kind: item.kind, id: item.id, done: !item.done })} buttonStyle="plain">
      <HStack spacing={8} frame={{ maxWidth: "infinity", alignment: "leading" }} contentShape="rect">
        <Image
          systemName={item.done ? "checkmark.circle.fill" : "circle"} font={size} frame={{ width: size + 3, height: size + 3 }}
          foregroundStyle={item.done ? BLUE : item.late ? RED : "#FFFFFF"}
        />
        <Text font={font} fontWeight="semibold" lineLimit={lines} foregroundStyle={item.done ? DIM : "#FFFFFF"}>
          {time && item.time ? `${item.time} ${item.title}` : item.title}
        </Text>
      </HStack>
    </Button>
  )
}

/** De lijst met bolletjes, in één of twee kolommen (eerst naar beneden, dan naar rechts). Hoe minder er staat, hoe groter de bolletjes. */
export function CardView({ card, rows, columns, header = true }: { card: Card; rows: number; columns: number; header?: boolean }) {
  const { shown, more } = fit(card.items, rows * columns)
  const open = card.items.filter((i) => !i.done).length
  const used = shown.length <= 3 ? 1 : columns
  const perColumn = Math.ceil(shown.length / used)
  const big = rows <= 4 && perColumn <= 3
  const cols = Array.from({ length: used }, (_, c) => shown.slice(c * perColumn, (c + 1) * perColumn))
  const status = card.note ?? (more ? `+${more} meer` : open ? `nog ${open}` : card.items.length ? "Alles gedaan" : "")
  return (
    <VStack alignment="leading" spacing={6} frame={{ maxWidth: "infinity", alignment: "topLeading" }}>
      {header ? (
        <HStack>
          <Text font={13} fontWeight="bold" foregroundStyle={BLUE}>{dayName(card.day)}</Text>
          <Spacer />
          <Text font={12} lineLimit={1} foregroundStyle={card.note ? "#FFC46B" : DIM}>{status}</Text>
        </HStack>
      ) : null}
      {shown.length ? (
        <HStack alignment="top" spacing={12}>
          {cols.map((items) => (
            <VStack alignment="leading" spacing={big ? 5 : 2} frame={{ maxWidth: "infinity", alignment: "topLeading" }}>
              {items.map((item) => <Bubble item={item} day={card.day} size={big ? 28 : 22} font={big && used === 2 ? 14 : 15} lines={big && used === 2 ? 2 : 1} time={big} />)}
            </VStack>
          ))}
        </HStack>
      ) : (
        <Text font={15} foregroundStyle="#FFFFFF">{card.note ? "Open het dashboard: Instellingen, Afvinkkaart" : "Niets te doen vandaag"}</Text>
      )}
    </VStack>
  )
}
