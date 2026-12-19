import { router, usePathname } from "expo-router"
import { useEffect, useState } from "react"
import { Pressable, Text, useWindowDimensions, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import type { Lang } from "../lib/i18n"
import { useT } from "../lib/lang"
import { useStore } from "../lib/store"
import { alpha, sheetTone, softBox } from "../lib/themes"
import { usePhone } from "./compact"
import { AccentCheck, AccentDot, Icon, type IconName } from "./Icon"
import { columnLeft } from "./Screen"
import { Divider, Popover, Row, Sheet, SheetTitle } from "./Sheet"
import { OnTone, useTheme } from "./ThemeProvider"
import { useToast } from "./Toast"
import { cjk, NO_RING } from "./theme"
import { ViewsBlock } from "./ViewSheets"

export const PAGES = [
  { path: "/", key: "timeline", icon: "notes" },
  { path: "/board", key: "board", icon: "board" },
  { path: "/recap", key: "recap", icon: "recap" },
] as const

const LANGS: { key: Lang; label: string }[] = [{ key: "en", label: "English" }, { key: "zh", label: "中文" }]

/** what the title opens, the same on every page: the pages (Notes is the Timeline; the one you are on is ticked), then
 *  the settings: Appearance (the look in use), Language (switched in place) and Account (how you are signed in). Each
 *  line has its icon, its name, and what it is set to at the right. A sheet from the bottom on phones, a panel under the
 *  title on wide screens */
export function Menu({ open, onClose }: { open: boolean; onClose: () => void }) {
  const top = useSafeAreaInsets().top
  const phone = usePhone()
  const winW = useWindowDimensions().width
  const tone = sheetTone(useTheme())
  const body = open ? <OnTone tone={tone}><Lines onClose={onClose} /></OnTone> : null
  if (phone) return <Sheet open={open} onClose={onClose}>{body}</Sheet>
  return <Popover open={open} onClose={onClose} width={292} origin="top left" at={{ top: top + 62, left: columnLeft(winW) + 8 }}>{body}</Popover>
}

function Lines({ onClose }: { onClose: () => void }) {
  const phone = usePhone()
  const path = usePathname()
  const s = useStore()
  const toast = useToast()
  const th = useTheme() // the panel's colours (OnTone)
  const { t, lang, setLang, font } = useT()
  const [account, setAccount] = useState(false)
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
  const failed = s.mode === "account" && s.sync === "error"
  // how you are signed in; what is wrong with it comes first
  const how = s.mode === "account" ? (failed ? t.sync.error : s.sync === "offline" ? t.sync.offline : t.via[s.via ?? "email"]) : s.mode === "demo" ? t.demoShort : t.onThisDevice
  const c = !phone
  const H = phone ? 48 : 40
  const icon = (name: IconName) => <View style={{ width: phone ? 36 : 30 }}><Icon name={name} size={phone ? 20 : 18} sw={1.5} color={th.sub} /></View>
  /** what a line is set to, and an arrow where it leads on */
  const value = (text: string, danger?: boolean) => (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 1 }}>
      <Text numberOfLines={1} style={font(400, c ? 13 : 14, { color: danger ? th.danger : th.sub, flexShrink: 1 })}>{text}</Text>
      <Icon name="chev" size={13} sw={1.8} color={th.sub} />
    </View>
  )
  if (account) return (
    <View {...({ dataSet: { menu: "account" } } as object)}>
      <SheetTitle>{t.account}</SheetTitle>
      <Text style={cjk(400, 15, { color: th.ink, lineHeight: 22 })}>{s.mode === "account" ? s.email || t.signedIn : s.mode === "demo" ? t.demo : t.localOnly}</Text>
      {s.mode === "account" && <Text style={font(400, 13, { color: failed ? th.danger : th.sub, marginTop: 4 })}>{sync}</Text>}
      <Divider gap={14} />
      {s.mode === "account" && (failed ? <Row compact={c} label={t.signInAgain} onPress={signIn} /> : <Row compact={c} label={t.syncNow} onPress={() => s.syncNow()} />)}
      {s.mode === "account" && <Row compact={c} label={t.signOut} onPress={out} danger />}
      {s.mode === "local" && <Row compact={c} label={t.signInToSync} onPress={signIn} />}
      <Row compact={c} label={t.back} onPress={() => setAccount(false)} />
    </View>
  )
  return (
    <View {...({ dataSet: { menu: "main" } } as object)}>
      <ViewsBlock onClose={onClose} />
      <Divider gap={c ? 8 : 10} />
      {PAGES.map((it) => {
        const on = it.path === path || (it.path === "/" && path === "/index")
        return (
          <View key={it.path} {...({ dataSet: { menurow: it.key } } as object)}>
            <Row compact={c} height={H} label={t.menuItems[it.key]} on={on} onPress={() => go(it.path)} left={icon(it.icon)} right={on ? <AccentCheck size={phone ? 18 : 16} /> : undefined} />
          </View>
        )
      })}
      <Divider gap={c ? 8 : 10} />
      <Text accessibilityRole="header" style={font(500, 11, { color: th.sub, letterSpacing: lang === "zh" ? 1 : 0.5, textTransform: "uppercase", paddingTop: c ? 4 : 6, paddingBottom: c ? 4 : 6 })}>{t.settings}</Text>
      <View {...({ dataSet: { menurow: "appearance" } } as object)}>
        <Row compact={c} height={H} label={t.appearance} left={icon("look")} right={value(t.themes[th.id])} onPress={() => { onClose(); router.push("/appearance") }} />
      </View>
      <View {...({ dataSet: { menurow: "language" } } as object)}>
        {/* not a button: only the switch at its right is */}
        <View style={{ flexDirection: "row", alignItems: "center", minHeight: H }}>
          {icon("globe")}
          <Text numberOfLines={1} style={font(400, c ? 15 : 17, { color: th.ink, flexShrink: 1 })}>{t.language}</Text>
          <View style={{ flex: 1, minWidth: 12 }} />
          <LangSwitch value={lang} onChange={setLang} label={t.language} />
        </View>
      </View>
      <View {...({ dataSet: { menurow: "account" } } as object)}>
        <Row compact={c} height={H} label={t.account} left={icon("person")} right={value(how, failed)} onPress={() => setAccount(true)} />
      </View>
    </View>
  )
}

/** English | 中文, switched where it stands: the chosen one is a small raised pill */
function LangSwitch({ value, onChange, label }: { value: Lang; onChange: (l: Lang) => void; label: string }) {
  const th = useTheme()
  const phone = usePhone()
  const soft = softBox(th)
  const h = phone ? 28 : 24
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label}
      style={[{ flexDirection: "row", padding: 2, borderRadius: h / 2 + 2 }, soft.fill ? { backgroundColor: soft.fill } : { boxShadow: `0px 0px 0px 1px ${alpha(th.ink, 0.3)}` }]}>
      {LANGS.map((l) => {
        const on = l.key === value
        return (
          <Pressable key={l.key} onPress={() => onChange(l.key)} accessibilityRole="radio" aria-checked={on} accessibilityLabel={l.label} hitSlop={{ top: 8, bottom: 8 }} {...({ dataSet: { lang: l.key } } as object)}
            style={({ pressed }) => [{ height: h, paddingHorizontal: phone ? 13 : 11, borderRadius: h / 2, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.6 : 1 },
              on && { backgroundColor: th.dark ? alpha(th.ink, 0.2) : th.bg, boxShadow: th.dark ? undefined : "0px 1px 2px rgba(0,0,0,0.14)" }, NO_RING]}>
            <Text style={cjk(on ? 500 : 400, phone ? 13 : 12, { color: on ? th.ink : soft.word })}>{l.label}</Text>
          </Pressable>
        )
      })}
    </View>
  )
}

export type PickItem = { key: string; label: string; icon: IconName; on: boolean }

/** the layout button's choices (List · Sessions · Tags · Chat): a sheet on phones, a small panel under the button on wide
 *  screens (`right` = how far its right edge is from the window's) */
export function PickMenu({ open, onClose, items, onPick, right = 10 }: { open: boolean; onClose: () => void; items: PickItem[]; onPick: (key: string) => void; right?: number }) {
  const page = useTheme()
  const tone = sheetTone(page)
  const top = useSafeAreaInsets().top
  const phone = usePhone()
  const classic = !!page.classic
  const body = items.map((it) => (
    <View key={it.key} {...({ dataSet: { layout: it.key } } as object)}>
      <Row compact={classic || !phone} label={it.label} on={it.on} onPress={() => { onClose(); onPick(it.key) }}
        left={<View style={{ width: classic || !phone ? 28 : 32 }}><Icon name={it.icon} color={it.on ? tone.ink : tone.sub} /></View>} right={it.on ? <AccentDot /> : undefined} />
    </View>
  ))
  if (!phone) return <Popover open={open} onClose={onClose} width={184} pad={16} origin="top right" at={{ top: top + 62, right }}>{body}</Popover>
  if (classic) return <Popover open={open} onClose={onClose} width={176} pad={16} origin="top right" at={{ top: top + 50, right: 10 }}>{body}</Popover>
  return <Sheet open={open} onClose={onClose}>{body}</Sheet>
}
