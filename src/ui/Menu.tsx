import { router, usePathname } from "expo-router"
import { useEffect, useState } from "react"
import { Pressable, Text, useWindowDimensions, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import type { Lang } from "../lib/i18n"
import { useT } from "../lib/lang"
import { QUESTS } from "../lib/quests"
import { HAS_SOUNDS, setSounds, useSounds } from "../lib/questSound"
import { useStore } from "../lib/store"
import { CHATS } from "../lib/chats"
import { calendarPath, useChatsLook } from "../lib/chatsPref"
import { openOver, openPage } from "../lib/webHistory"
import { applyNewest, checkForNewest, versionInfo, type CheckResult } from "../lib/appVersion"
import { alpha, sheetTone, softBox } from "../lib/themes"
import { Agents } from "./Agents"
import { usePhone } from "./compact"
import { Switch } from "./chats/ChatEdit"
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
export function Menu({ open, onClose, only, at }: { open: boolean; onClose: () => void; /** phones' side menu: its Settings opens only the settings part */ only?: "settings"; /** opens at this part of it */ at?: "agents" }) {
  const top = useSafeAreaInsets().top
  const phone = usePhone()
  const winW = useWindowDimensions().width
  const tone = sheetTone(useTheme())
  const [wide, setWide] = useState(false) // a key needs more room
  const body = open ? <OnTone tone={tone}><Lines onClose={onClose} only={only} at={at} onWide={setWide} /></OnTone> : null
  if (phone) return <Sheet open={open} onClose={onClose}>{body}</Sheet>
  return <Popover open={open} onClose={onClose} width={wide ? 400 : 292} origin="top left" at={{ top: top + 62, left: columnLeft(winW) + 8 }}>{body}</Popover>
}

function Lines({ onClose, only, at, onWide }: { onClose: () => void; only?: "settings"; at?: "agents"; onWide: (on: boolean) => void }) {
  const phone = usePhone()
  const path = usePathname()
  const chatsLook = useChatsLook()
  const sounds = useSounds()
  const s = useStore()
  const toast = useToast()
  const th = useTheme() // the panel's colours (OnTone)
  const { t, lang, setLang, font } = useT()
  const [account, setAccount] = useState(false)
  const [about, setAbout] = useState(false)
  const [agents, setAgents] = useState(at === "agents") // the keys of agents that write the quest books
  useEffect(() => { onWide(agents); return () => onWide(false) }, [agents, onWide])
  const [remove, setRemove] = useState(false) // Account > Delete account: its confirm
  const ver = versionInfo()
  const go = (p: string) => {
    onClose()
    if (p !== path) openPage(p === "/" ? calendarPath() : p)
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
  if (agents) return <Agents onBack={() => { if (at === "agents") onClose(); else setAgents(false) }} onSignIn={signIn} compact={c} />
  if (about) return <About onBack={() => setAbout(false)} compact={c} />
  if (account && remove && s.mode === "account") return <DeleteAccount onBack={() => setRemove(false)} onDone={onClose} compact={c} />
  if (account) return (
    <View {...({ dataSet: { menu: "account" } } as object)}>
      <SheetTitle>{t.account}</SheetTitle>
      <Text style={cjk(400, 15, { color: th.ink, lineHeight: 22 })}>{s.mode === "account" ? s.email || t.signedIn : s.mode === "demo" ? t.demo : t.localOnly}</Text>
      {s.mode === "account" && <Text style={font(400, 13, { color: failed ? th.danger : th.sub, marginTop: 4 })}>{sync}</Text>}
      <Divider gap={14} />
      {s.mode === "account" && (failed ? <Row compact={c} label={t.signInAgain} onPress={signIn} /> : <Row compact={c} label={t.syncNow} onPress={() => s.syncNow()} />)}
      {s.mode === "account" && <Row compact={c} label={t.signOut} onPress={out} danger />}
      {s.mode === "account" && <View {...({ dataSet: { menurow: "delete-account" } } as object)}><Row compact={c} label={t.deleteAccount.row} onPress={() => setRemove(true)} danger /></View>}
      {s.mode === "local" && <Row compact={c} label={t.signInToSync} onPress={signIn} />}
      <Row compact={c} label={t.back} onPress={() => setAccount(false)} />
    </View>
  )
  return (
    <View {...({ dataSet: { menu: only ?? "main" } } as object)}>
      {only ? <SheetTitle>{t.settings}</SheetTitle> : <>
      {chatsLook && <View {...({ dataSet: { menurow: "chats" } } as object)}><Row compact={c} height={H} label={t.chats.title} onPress={() => go(CHATS)} left={icon("chats")} /></View>}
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
      <View {...({ dataSet: { menurow: "quests" } } as object)}><Row compact={c} height={H} label={t.quests.title} onPress={() => go(QUESTS)} left={icon("quest")} /></View>
      <Divider gap={c ? 8 : 10} />
      <Text accessibilityRole="header" style={font(500, 11, { color: th.sub, letterSpacing: lang === "zh" ? 1 : 0.5, textTransform: "uppercase", paddingTop: c ? 4 : 6, paddingBottom: c ? 4 : 6 })}>{t.settings}</Text>
      </>}
      <View {...({ dataSet: { menurow: "appearance" } } as object)}>
        <Row compact={c} height={H} label={t.appearance} left={icon("look")} right={value(t.themes[th.id])} onPress={() => { onClose(); openOver("/appearance") }} />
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
      {HAS_SOUNDS && <View {...({ dataSet: { menurow: "sounds" } } as object)} style={{ flexDirection: "row", alignItems: "center", minHeight: H }}>
        {icon("sound")}
        <Text numberOfLines={1} style={font(400, c ? 15 : 17, { color: th.ink, flex: 1 })}>{t.sounds}</Text>
        <Switch on={sounds} onPress={() => setSounds(!sounds)} label={t.sounds} />
      </View>}
      <View {...({ dataSet: { menurow: "account" } } as object)}>
        <Row compact={c} height={H} label={t.account} left={icon("person")} right={value(how, failed)} onPress={() => setAccount(true)} />
      </View>
      <View {...({ dataSet: { menurow: "agents" } } as object)}>
        <Row compact={c} height={H} label={t.agents.title} left={icon("plug")} right={value("")} onPress={() => setAgents(true)} />
      </View>
      <View {...({ dataSet: { menurow: "version" } } as object)}>
        <Row compact={c} height={H} label={t.version} left={icon("repeat")} right={value(ver.version === "web" ? ver.build : `${ver.version} · ${ver.build === "built-in" ? t.versionInfo.builtIn : ver.build}`)} onPress={() => setAbout(true)} />
      </View>
    </View>
  )
}

/** Settings > Version: which version runs, and a check that fetches the newest (apps: download, then restart into it;
 *  web: reload when a newer build is live) */
function About({ onBack, compact: c }: { onBack: () => void; compact: boolean }) {
  const th = useTheme()
  const { t, font, lang } = useT()
  const v = versionInfo()
  const [state, setState] = useState<CheckResult | "checking" | null>(null)
  const check = async () => { setState("checking"); setState(await checkForNewest()) }
  const vi = t.versionInfo
  const line = (k: string, val: string) => (
    <View style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 3 }}>
      <Text style={font(400, 14, { color: th.sub })}>{k}</Text>
      <Text selectable style={font(500, 14, { color: th.ink, fontVariant: ["tabular-nums"] })}>{val}</Text>
    </View>
  )
  const when = v.at ? v.at.toLocaleString(lang === "zh" ? "zh-CN" : "en-AU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : null
  const said = state === "checking" ? vi.checking : state === "latest" ? vi.latest : state === "ready" ? vi.ready : state === "unavailable" ? vi.unavailable : state === "failed" ? vi.failed : null
  return (
    <View {...({ dataSet: { menu: "version" } } as object)}>
      <SheetTitle>{t.version}</SheetTitle>
      {v.version !== "web" && line(vi.app, v.version)}
      {line(vi.build, v.build === "built-in" ? vi.builtIn : v.build)}
      {when && line(vi.published, when)}
      {said && <Text {...({ dataSet: { versionstate: state } } as object)} style={font(400, 13, { color: state === "failed" ? th.danger : th.sub, marginTop: 8 })}>{said}</Text>}
      <Divider gap={14} />
      {state === "ready"
        ? <Row compact={c} label={v.version === "web" ? vi.reload : vi.restart} onPress={() => { void applyNewest() }} />
        : <Row compact={c} label={vi.check} onPress={state === "checking" ? undefined : check} />}
      <Row compact={c} label={t.back} onPress={onBack} />
    </View>
  )
}

/** Settings > Account > Delete account: says plainly what goes, then one red button does it (a second step, so one tap
 *  never deletes). The server deletes the notes, files, settings and the sign-in; this device's copy goes after */
function DeleteAccount({ onBack, onDone, compact: c }: { onBack: () => void; onDone: () => void; compact: boolean }) {
  const th = useTheme()
  const s = useStore()
  const toast = useToast()
  const { t, font } = useT()
  const d = t.deleteAccount
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false) // said here, not in a toast: the sheet would stand over it
  const go = async () => {
    if (busy) return
    setBusy(true)
    setFailed(false)
    const ok = await s.deleteAccount()
    setBusy(false)
    if (ok) { onDone(); toast(d.done); return }
    setFailed(true)
  }
  return (
    <View {...({ dataSet: { menu: "delete-account" } } as object)}>
      <SheetTitle>{d.title}</SheetTitle>
      {!!s.email && <Text style={cjk(500, 15, { color: th.ink, lineHeight: 22 })}>{s.email}</Text>}
      <Text style={cjk(400, 14, { color: th.sub, lineHeight: 21, marginTop: 6 })}>{d.body}</Text>
      {failed && <Text {...({ dataSet: { deletefailed: "1" } } as object)} style={font(400, 13, { color: th.danger, marginTop: 8 })}>{d.failed}</Text>}
      <Divider gap={14} />
      <View {...({ dataSet: { menurow: "delete-confirm" } } as object)}>
        <Row compact={c} label={busy ? d.deleting : failed ? d.retry : d.confirm} onPress={busy ? undefined : go} danger
          right={busy ? undefined : <Icon name="trash" size={16} sw={1.7} color={th.danger} />} />
      </View>
      <Row compact={c} label={t.cancel} onPress={busy ? undefined : onBack} />
      {busy && <Text style={font(400, 12, { color: th.sub, marginTop: 4 })}>{d.wait}</Text>}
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

export type PickItem = { key: string; label: string; icon: IconName; on: boolean; danger?: boolean }

/** in the red of what it stands on, as the word beside it (a white panel on a dark page) */
const RedIcon = ({ name }: { name: IconName }) => <Icon name={name} color={useTheme().danger} />

/** the layout button's choices (List · Sessions · Tags · Chat): a sheet on phones, a small panel under the button on wide
 *  screens (`right` = how far its right edge is from the window's). `at` = a small panel there on every screen (a chat that
 *  is held), its lines `line` high */
export function PickMenu({ open, onClose, items, onPick, right = 10, width = 184, at, origin, line }: { open: boolean; onClose: () => void; items: PickItem[]; onPick: (key: string) => void; right?: number; width?: number; at?: { top: number; left: number }; origin?: string; line?: number }) {
  const page = useTheme()
  const tone = sheetTone(page)
  const top = useSafeAreaInsets().top
  const phone = usePhone()
  const classic = !!page.classic
  const body = items.map((it) => (
    <View key={it.key} {...({ dataSet: { layout: it.key } } as object)}>
      <Row compact={!!at || classic || !phone} height={line} label={it.label} on={it.on} danger={it.danger} onPress={() => { onClose(); onPick(it.key) }}
        left={<View style={{ width: at || classic || !phone ? 28 : 32 }}>{it.danger ? <RedIcon name={it.icon} /> : <Icon name={it.icon} color={it.on || at ? tone.ink : tone.sub} />}</View>} right={it.on ? <AccentDot /> : undefined} />
    </View>
  ))
  if (at) return <Popover open={open} onClose={onClose} width={width} pad={16} origin={origin ?? "top left"} at={at}>{body}</Popover>
  if (!phone) return <Popover open={open} onClose={onClose} width={width} pad={16} origin="top right" at={{ top: top + 62, right }}>{body}</Popover>
  if (classic) return <Popover open={open} onClose={onClose} width={Math.max(176, width - 8)} pad={16} origin="top right" at={{ top: top + 50, right: 10 }}>{body}</Popover>
  return <Sheet open={open} onClose={onClose}>{body}</Sheet>
}
