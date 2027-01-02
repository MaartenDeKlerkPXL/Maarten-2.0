import { Link, VStack, Widget } from "scripting"
import { load, runUrl } from "./card"
import { CardView, DARK } from "./ui"

const LAYOUT: Record<string, { rows: number; columns: number }> = {
  systemSmall: { rows: 3, columns: 1 },
  systemMedium: { rows: 3, columns: 2 },
  systemLarge: { rows: 9, columns: 1 },
}

async function main() {
  const card = await load()
  const layout = LAYOUT[Widget.family] ?? LAYOUT.systemSmall
  Widget.present(
    // naast een bolletje tikken zet de kaart (weer) op het vergrendelscherm
    <Link url={runUrl()} buttonStyle="plain">
      <VStack frame={{ maxWidth: "infinity", maxHeight: "infinity", alignment: "topLeading" }} padding={14} widgetBackground={DARK}>
        <CardView card={card} {...layout} />
      </VStack>
    </Link>,
    { policy: "after", date: new Date(Date.now() + 15 * 60_000) },
  )
}

main()
