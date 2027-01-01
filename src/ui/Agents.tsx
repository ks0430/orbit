/** Settings > Agents (EV0-150): the keys with which agents write this account's quest books. A new key is shown once, with
 *  the address and how to connect; only its fingerprint is kept on the server (api/agents.py) */
import * as Clipboard from "expo-clipboard"
import { useEffect, useRef, useState } from "react"
import { Platform, Pressable, Text, TextInput, View } from "react-native"
import { config } from "../lib/config"
import { dates } from "../lib/i18n"
import { KEYBOARD } from "../lib/keyboard"
import { useT } from "../lib/lang"
import { useStore } from "../lib/store"
import { alpha, CARET } from "../lib/themes"
import { Icon } from "./Icon"
import { Divider, Row, SheetTitle } from "./Sheet"
import { useTheme } from "./ThemeProvider"
import { cjk, NO_RING } from "./theme"

type Agent = { id: string; name: string; made: number; used?: number | null }
const ADDRESS = `${config.api}/mcp`
const mono = Platform.select({ web: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace", ios: "Menlo", default: "monospace" })
/** the demo has no server: keys that are none, to look at */
let demoKeys: Agent[] = [{ id: "demo", name: "Claude", made: Date.now() - 6 * 86_400_000, used: Date.now() - 3_600_000 }]

export function Agents({ onBack, onSignIn, compact: c }: { onBack: () => void; onSignIn: () => void; compact: boolean }) {
  const th = useTheme(), s = useStore(), { t, lang } = useT(), a = t.agents, demo = s.mode === "demo"
  const [list, setList] = useState<Agent[] | null>(demo ? demoKeys : null)
  const [name, setName] = useState(""), [busy, setBusy] = useState(false), [said, setSaid] = useState<string | null>(null)
  const [made, setMade] = useState<{ key: string; name: string } | null>(null), [ask, setAsk] = useState<string | null>(null)
  const there = useRef(true)
  useEffect(() => { there.current = true; return () => { there.current = false } }, [])
  const call = async (path: string, body?: object) => {
    const r = await s.ask(path, body).catch(() => ({ status: 0, data: null }))
    if (there.current) setSaid(r.status === 200 ? null : r.status === 409 ? a.many : a.failed)
    return r.status === 200 && there.current ? r.data : null
  }
  const load = async () => { const d = await call("/agents"); if (d) setList(d.agents) }
  useEffect(() => { if (s.mode === "account") void load() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const make = async () => {
    const n = name.trim()
    if (!n || busy) return
    setBusy(true)
    const d = demo ? { key: "orbit_demo-this-is-not-a-real-key-0000000000000000", agent: { id: String(Date.now()), name: n, made: Date.now() } } : await call("/agents", { name: n })
    if (!there.current) return
    setBusy(false)
    if (!d) return
    setList((l) => { const next = [...(l ?? []), d.agent]; if (demo) demoKeys = next; return next })
    setName(""); setMade({ key: d.key, name: n })
  }
  const remove = async (id: string) => {
    setAsk(null)
    if (!demo && !(await call("/agents/remove", { id }))) return
    setList((l) => { const next = (l ?? []).filter((x) => x.id !== id); if (demo) demoKeys = next; return next })
  }
  const words = (x: string, more?: object) => <Text style={cjk(400, 14, { color: th.sub, lineHeight: 21, ...more })}>{x}</Text>

  if (s.mode !== "account" && !demo) return (
    <View {...({ dataSet: { menu: "agents" } } as object)}>
      <SheetTitle>{a.title}</SheetTitle>
      {words(a.sub)}{words(a.signIn, { marginTop: 8 })}
      <Divider gap={14} />
      <Row compact={c} label={t.signInToSync} onPress={onSignIn} />
      <Row compact={c} label={t.back} onPress={onBack} />
    </View>
  )
  if (made) return (
    <View {...({ dataSet: { menu: "agentkey" } } as object)}>
      <SheetTitle>{made.name}</SheetTitle>
      <Text style={cjk(500, 14, { color: th.ink, lineHeight: 21 })}>{a.once}</Text>
      <Copy label={a.key} text={made.key} hook="key" />
      <Copy label={a.address} text={ADDRESS} hook="address" />
      <Text style={cjk(600, 14, { color: th.ink, marginTop: 18 })}>{a.how}</Text>
      {words(a.howText, { marginTop: 4, fontSize: 13, lineHeight: 20 })}
      <Copy text={`claude mcp add --transport http orbit ${ADDRESS} --header "Authorization: Bearer ${made.key}"`} hook="command" />
      <Divider gap={14} />
      <View {...({ dataSet: { menurow: "agentdone" } } as object)}><Row compact={c} label={a.ready} onPress={() => setMade(null)} /></View>
    </View>
  )
  const when = (ms: number) => dates.dayTime(lang, ms)
  return (
    <View {...({ dataSet: { menu: "agents" } } as object)}>
      <SheetTitle>{a.title}</SheetTitle>
      {words(a.sub, { marginBottom: 10 })}
      {list?.map((x) => (
        <View key={x.id} {...({ dataSet: { agent: x.id } } as object)} style={{ borderTopWidth: 1, borderTopColor: th.hair, paddingVertical: 10 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text numberOfLines={1} style={cjk(500, 15, { color: th.ink, lineHeight: 21 })}>{x.name}</Text>
              <Text style={cjk(400, 12.5, { color: th.sub, lineHeight: 18 })}>{a.made(dates.dayMonth(lang, x.made))} · {x.used ? a.used(when(x.used)) : a.never}</Text>
            </View>
            {ask !== x.id && <Small label={a.remove} onPress={() => setAsk(x.id)} hook="remove" />}
          </View>
          {ask === x.id && <>
            {words(a.removeAsk(x.name), { marginTop: 6 })}
            <View style={{ flexDirection: "row", gap: 8, marginTop: 8 }}><Small label={a.remove} danger onPress={() => remove(x.id)} hook="removeyes" /><Small label={t.cancel} onPress={() => setAsk(null)} hook="removeno" /></View>
          </>}
        </View>
      ))}
      {list && !list.length && words(a.none, { marginBottom: 4 })}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 8 }}>
        <TextInput {...KEYBOARD} value={name} onChangeText={setName} maxLength={60} placeholder={a.hint} accessibilityLabel={a.name} placeholderTextColor={th.sub} selectionColor={Platform.OS === "web" ? undefined : CARET} returnKeyType="done" onSubmitEditing={make} autoCorrect={false}
          {...({ dataSet: { agentname: "1" } } as object)}
          style={[cjk(400, 16, { color: th.ink }), { flex: 1, minWidth: 0, height: 42, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: alpha(th.ink, 0.2), outlineStyle: "none" } as any]} />
        <Small label={busy ? a.making : a.make} onPress={make} off={busy || !name.trim()} hook="make" tall />
      </View>
      {!!said && <Text {...({ dataSet: { agentsaid: "1" } } as object)} style={cjk(400, 13, { color: th.danger, marginTop: 8, lineHeight: 19 })}>{said}</Text>}
      <Divider gap={14} />
      <Row compact={c} label={t.back} onPress={onBack} />
    </View>
  )
}

function Small({ label, onPress, hook, danger, off, tall }: { label: string; onPress: () => void; hook: string; danger?: boolean; off?: boolean; tall?: boolean }) {
  const th = useTheme()
  return (
    <Pressable onPress={onPress} disabled={off} hitSlop={tall ? 0 : 6} accessibilityRole="button" accessibilityState={{ disabled: !!off }} {...({ dataSet: { agentbtn: hook } } as object)}
      style={({ pressed }) => ({ height: tall ? 42 : 32, paddingHorizontal: 13, borderRadius: 10, borderWidth: 1, borderColor: danger ? th.danger : alpha(th.ink, 0.2), alignItems: "center", justifyContent: "center", opacity: off ? 0.45 : pressed ? 0.5 : 1 })}>
      <Text style={cjk(500, 13.5, { color: danger ? th.danger : th.ink })}>{label}</Text>
    </Pressable>
  )
}

/** words to copy whole */
function Copy({ label, text, hook }: { label?: string; text: string; hook: string }) {
  const th = useTheme(), { t } = useT()
  const [done, setDone] = useState(false)
  const copy = () => { void Clipboard.setStringAsync(text); setDone(true) }
  return (
    <View style={{ marginTop: 12 }}>
      {!!label && <Text style={cjk(400, 12.5, { color: th.sub, marginBottom: 4 })}>{label}</Text>}
      <View style={{ flexDirection: "row", alignItems: "center", borderRadius: 10, backgroundColor: alpha(th.ink, th.dark ? 0.1 : 0.05), paddingLeft: 12 }}>
        <Text selectable {...({ dataSet: { copytext: hook } } as object)} style={{ flex: 1, minWidth: 0, fontFamily: mono, fontSize: 12, lineHeight: 18, color: th.ink, paddingVertical: 10, ...(Platform.OS === "web" ? ({ wordBreak: "break-all" } as object) : null) }}>{text}</Text>
        <Pressable onPress={copy} accessibilityRole="button" accessibilityLabel={label ? `${t.agents.copy}: ${label}` : t.agents.copy} {...({ dataSet: { agentbtn: `copy-${hook}` } } as object)} style={({ pressed }) => [{ minHeight: 42, paddingHorizontal: 12, flexDirection: "row", gap: 5, alignItems: "center", opacity: pressed ? 0.5 : 1 }, NO_RING]}>
          {done && <Icon name="check" size={14} sw={2} color={th.ink} />}
          <Text style={cjk(500, 13, { color: th.ink })}>{done ? t.agents.copied : t.agents.copy}</Text>
        </Pressable>
      </View>
    </View>
  )
}
