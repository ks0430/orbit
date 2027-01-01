/** the side bar of the Chats look on wide screens (EV0-142): Chats, the calendar pages, Files, Board, and the settings at
 *  its foot. On the web it also stands beside those pages (app/_layout), in the free margin of their column */
import { useGlobalSearchParams, usePathname } from "expo-router"
import { useMemo, useState } from "react"
import { Platform, Pressable, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { CHATS, ME, meChat } from "../../lib/chats"
import { calendarPath, useChatsLook } from "../../lib/chatsPref"
import { useT } from "../../lib/lang"
import { QUESTS } from "../../lib/quests"
import { openPage } from "../../lib/webHistory"
import { useDims } from "../compact"
import { Icon, type IconName } from "../Icon"
import { Menu } from "../Menu"
import { tip } from "../NoteTray"
import { useTheme } from "../ThemeProvider"
import { NO_RING } from "../theme"
import { ChatPicture } from "./ChatPicture"
import { selOf } from "./tones"

export const RAIL_W = 68
export function Rail({ onMe }: { /** the chats page: to the chat with every note */ onMe?: () => void }) {
  const { t } = useT()
  const th = useTheme()
  const inset = useSafeAreaInsets()
  const path = usePathname(), scope = useGlobalSearchParams<{ scope?: string }>().scope
  const [settings, setSettings] = useState(false)
  const me = useMemo(() => meChat(t.chats.me), [t])
  const on = path.startsWith(CHATS) ? "chats" : path.startsWith(QUESTS) ? "quests" : path.startsWith("/board") || path.startsWith("/review") ? "board" : path === "/" || path === "/index" ? (scope === "files" ? "files" : "calendar") : ""
  const item = (k: string, icon: IconName, label: string, press: () => void) => (
    <Pressable key={k} {...tip(label)} {...({ dataSet: { rail: k, on: on === k ? "1" : "0" } } as object)} onPress={press} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: on === k }}
      style={({ pressed }) => [{ width: 44, height: 44, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: on === k ? selOf(th) : undefined, opacity: pressed ? 0.5 : 1 }, NO_RING]}>
      <Icon name={icon} size={22} sw={1.6} color={on === k ? th.ink : th.sub} />
    </Pressable>
  )
  return (
    <View accessibilityRole="toolbar" accessibilityLabel={t.menu} style={{ width: RAIL_W, paddingTop: 18 + inset.top, paddingBottom: 20 + inset.bottom, alignItems: "center", gap: 10 }}>
      <Pressable onPress={onMe ?? (() => openPage(`${CHATS}/${ME}`))} accessibilityRole="button" accessibilityLabel={t.chats.all} {...({ dataSet: { rail: "me" } } as object)} style={({ pressed }) => [{ marginBottom: 12, borderRadius: 19, opacity: pressed ? 0.6 : 1 }, NO_RING]}><ChatPicture chat={me} size={38} /></Pressable>
      {item("chats", "chats", t.chats.title, () => on !== "chats" && openPage(CHATS))}
      {item("calendar", "dates", t.calendar, () => on !== "calendar" && openPage(calendarPath()))}
      {item("quests", "quest", t.quests.title, () => on !== "quests" && openPage(QUESTS))}
      {item("files", "folder", t.scopes.files, () => on !== "files" && openPage(calendarPath("files")))}
      {item("board", "board", t.menuItems.board, () => on !== "board" && openPage("/board"))}
      <View style={{ flex: 1 }} />
      {item("settings", "sliders", t.settings, () => setSettings(true))}
      <Menu open={settings} onClose={() => setSettings(false)} only="settings" />
    </View>
  )
}

/** web: beside the other pages, where the margin of their column (960 wide, centred) has room for it: nothing moves */
export function RailBeside() {
  const look = useChatsLook(), path = usePathname()
  const { w } = useDims()
  if (Platform.OS !== "web" || !look || w < 960 + 2 * (RAIL_W + 2) || !(path === "/" || path === "/board" || path === "/recap" || path === "/appearance" || path.startsWith("/review"))) return null
  return <View style={{ position: "fixed", left: 0, top: 0, bottom: 0, width: RAIL_W, flexDirection: "row" } as any}><Rail /></View>
}
