import { router, usePathname } from "expo-router"
import { useEffect, useState, type ReactNode } from "react"
import { Pressable, Text, useWindowDimensions, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { useT } from "../lib/lang"
import { useStore } from "../lib/store"
import { usePhone } from "./compact"
import { AccentDot, Icon, type IconName } from "./Icon"
import { columnLeft } from "./Screen"
import { Divider, Popover, Row, Sheet, SheetTitle, useSheetTone } from "./Sheet"
import { useOnBox, useTheme } from "./ThemeProvider"
import { useToast } from "./Toast"
import { cjk, NO_RING } from "./theme"

export const PAGES = [
  { path: "/", key: "timeline" },
  { path: "/board", key: "board" },
  { path: "/recap", key: "recap" },
] as const

/** what the title opens: the three pages, `extra` (Timeline: Today and Day / Week / Month), then Appearance, Language and
 *  Account. A sheet on phones, a panel under the title on wide screens. With `calendar` (the Timeline's date on wide
 *  screens) that comes first and the rest is one line of words under it. */
export function Menu({ open, onClose, extra, calendar }: { open: boolean; onClose: () => void; extra?: ReactNode; calendar?: ReactNode }) {
  const top = useSafeAreaInsets().top
  const phone = usePhone()
  const winW = useWindowDimensions().width
  const path = usePathname()
  const s = useStore()
  const toast = useToast()
  const th = useOnBox() // its words are on the panel
  const tone = useSheetTone()
  const { t, lang, setLang, font } = useT()
  const [account, setAccount] = useState(false)
  useEffect(() => { if (open) setAccount(false) }, [open])
  const go = (p: string) => {
    onClose()
    if (p !== path) router.replace(p as any)
  }
  const out = async () => {
    onClose()
    if (!(await s.signOut())) toast(t.signOutBlocked)
  }
  const signIn = () => { onClose(); router.push("/login") }
  const sync = s.sync === "syncing" ? t.sync.syncing : s.sync === "offline" ? t.sync.offline : s.sync === "error" ? t.sync.error : t.sync.synced
  const state = s.mode === "account" ? sync : s.mode === "demo" ? t.demoShort : t.onThisDevice
  const c = !phone || !!th.classic
  const word = (label: string, onPress: () => void, dot?: boolean) => (
    <Pressable onPress={onPress} accessibilityRole="button" hitSlop={8} style={({ pressed }) => [{ flexDirection: "row", gap: 4, paddingVertical: 4, opacity: pressed ? 0.5 : 1 }, NO_RING]}>
      <Text style={font(400, 13, { color: tone.sub })}>{label}</Text>
      {dot && <View style={{ width: 5, height: 5, borderRadius: 3, marginTop: 2, backgroundColor: th.danger }} />}
    </Pressable>
  )
  const body = account ? (
    <>
      <SheetTitle>{t.account}</SheetTitle>
      <Text style={cjk(400, 15, { color: th.ink, lineHeight: 22 })}>{s.mode === "account" ? s.email || t.signedIn : s.mode === "demo" ? t.demo : t.localOnly}</Text>
      {s.mode === "account" && <Text style={font(400, 13, { color: s.sync === "error" ? th.danger : tone.sub, marginTop: 4 })}>{sync}</Text>}
      <Divider gap={14} />
      {s.mode === "account" && (s.sync === "error" ? <Row compact={c} label={t.signInAgain} onPress={signIn} /> : <Row compact={c} label={t.syncNow} onPress={() => s.syncNow()} />)}
      {s.mode === "account" && <Row compact={c} label={t.signOut} onPress={out} danger />}
      {s.mode === "local" && <Row compact={c} label={t.signInToSync} onPress={signIn} />}
      <Row compact={c} label={t.back} onPress={() => setAccount(false)} />
    </>
  ) : calendar ? (
    <>
      {calendar}
      <View style={{ flexDirection: "row", justifyContent: "space-between", borderTopWidth: 1, borderTopColor: tone.hair, marginTop: 4, marginHorizontal: 10, paddingTop: 9 }}>
        {PAGES.slice(1).map((it) => <View key={it.path}>{word(t.menuItems[it.key], () => go(it.path))}</View>)}
        {word(t.appearance, () => { onClose(); router.push("/appearance") })}
        {word(lang === "zh" ? "English" : "中文", () => setLang(lang === "zh" ? "en" : "zh"))}
        {word(t.account, () => setAccount(true), s.sync === "error" && s.mode === "account")}
      </View>
    </>
  ) : (
    <>
      {PAGES.map((it) => {
        const on = it.path === path || (it.path === "/" && path === "/index")
        return <Row key={it.path} compact={c} label={t.menuItems[it.key]} on={on} onPress={() => go(it.path)} right={on ? <AccentDot /> : undefined} />
      })}
      <Divider gap={c ? 8 : 12} />
      {extra != null && <>{extra}<Divider gap={c ? 8 : 12} /></>}
      <Row compact={c} label={t.appearance} right={t.themes[th.id]} onPress={() => { onClose(); router.push("/appearance") }} />
      <Row compact={c} label={t.language} right={lang === "zh" ? "中文" : "English"} onPress={() => setLang(lang === "zh" ? "en" : "zh")} />
      <Row compact={c} label={t.account} onPress={() => setAccount(true)}
        right={s.sync === "error" && s.mode === "account" ? <Text style={font(400, c ? 13 : 14, { color: th.danger })}>{state}</Text> : state} />
    </>
  )
  if (phone && th.classic) return <Popover open={open} onClose={onClose} width={account ? 264 : 236} origin="top left" at={{ top: top + 50, left: 10 }}>{body}</Popover>
  if (phone) return <Sheet open={open} onClose={onClose}>{body}</Sheet>
  return <Popover open={open} onClose={onClose} width={calendar && !account ? 336 : 272} pad={calendar && !account ? 16 : undefined} light={!!calendar} origin="top left" at={{ top: top + 62, left: columnLeft(winW) + (calendar && !account ? 0 : 8) }}>{body}</Popover>
}

export type PickItem = { key: string; label: string; icon: IconName; on: boolean }

/** phones: the view button's sheet (List / Sessions / Tags / Chat · Week / Month) */
export function PickMenu({ open, onClose, groups, onPick }: { open: boolean; onClose: () => void; groups: PickItem[][]; onPick: (key: string) => void }) {
  const tone = useSheetTone()
  const top = useSafeAreaInsets().top
  const { classic } = useTheme()
  const body = (
    <>
      {groups.map((g, gi) => (
        <View key={gi}>
          {gi > 0 && <Divider gap={classic ? 5 : undefined} />}
          {g.map((it) => (
            <Row key={it.key} compact={!!classic} label={it.label} on={it.on} onPress={() => { onClose(); onPick(it.key) }}
              left={<View style={{ width: classic ? 28 : 32 }}><Icon name={it.icon} color={it.on ? tone.ink : tone.sub} /></View>} right={it.on ? <AccentDot /> : undefined} />
          ))}
        </View>
      ))}
    </>
  )
  if (classic) return <Popover open={open} onClose={onClose} width={176} pad={16} origin="top right" at={{ top: top + 50, right: 10 }}>{body}</Popover>
  return <Sheet open={open} onClose={onClose}>{body}</Sheet>
}
