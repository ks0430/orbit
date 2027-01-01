/** The filter and the saved views (lib/views, lib/viewState): the filter panel from the filter button (a popover under it
 *  on wide screens, a sheet on phones) with tags · status · important, "Save as a view…" and Done; the views' block at
 *  the top of the title's menu; and the sheets to make, rename, change, delete and reorder views. */
import { usePathname } from "expo-router"
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { Platform, Pressable, Text, TextInput, useWindowDimensions, View, type TextInputInstance } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { useT } from "../lib/lang"
import { live, tagCounts } from "../lib/notes"
import { useStore } from "../lib/store"
import { alpha, CARET, mix, sheetTone } from "../lib/themes"
import { useViews } from "../lib/viewState"
import { calendarPath, chatsOn } from "../lib/chatsPref"
import { openPage } from "../lib/webHistory"
import { IMPORTANT, isEmpty, matches, NO_FILTER, sameFilter, STATUS_PICKS, suggestName, summary, toggleStatus, toggleTag, type Filter, type StatusPick, type Words } from "../lib/views"
import { usePhone } from "./compact"
import { AccentCheck, Icon } from "./Icon"
import { columnLeft } from "./Screen"
import { Popover, Sheet, useSheetTone } from "./Sheet"
import { TagColorPopover } from "./TagColorPicker"
import { OnTone, useTheme } from "./ThemeProvider"
import { useToast } from "./Toast"
import { cjk, NO_RING } from "./theme"
import { KEYBOARD } from "../lib/keyboard"

const web = Platform.OS === "web"
/** tags shown before "N more" */
const FEW = 14
/** a modal opened from another one's button: on the apps the first must be gone first */
const after = (f: () => void) => (web ? f() : setTimeout(f, 280))

export function useWords(): Words {
  const { t } = useT()
  return useMemo(() => ({ status: t.status, none: t.saved.noStatus, important: t.important }), [t])
}

/** a small label over a group: TAGS · ANY OF */
function Label({ children, first }: { children: string; first?: boolean }) {
  const { lang, font } = useT()
  const th = useTheme()
  const phone = usePhone()
  return <Text accessibilityRole="header" style={font(500, phone ? 12 : 11, { color: th.sub, letterSpacing: lang === "zh" ? 1 : 0.5, textTransform: "uppercase", marginTop: first ? (phone ? 10 : 6) : phone ? 20 : 16, marginBottom: phone ? 10 : 8 })}>{children}</Text>
}

/** one choice of the filter: an outlined pill, filled with a tick when chosen. Hold a tag = its colour */
function Pick({ label, on, onPress, onHold, star, hook }: { label: string; on: boolean; onPress: () => void; onHold?: (at: { x: number; y: number }) => void; star?: boolean; hook?: string }) {
  const th = useTheme()
  const phone = usePhone()
  const h = phone ? 36 : 30
  const fill = mix(th.ink, th.bg, 0.3)
  return (
    <Pressable onPress={onPress} delayLongPress={420} onLongPress={onHold ? (e) => onHold({ x: e.nativeEvent.pageX, y: e.nativeEvent.pageY }) : undefined}
      accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={label} hitSlop={{ top: 3, bottom: 3 }} {...(hook ? ({ dataSet: { pick: hook, on: on ? "1" : "0" } } as object) : null)}
      style={({ pressed }) => [{ height: h, borderRadius: h / 2, paddingHorizontal: phone ? 14 : 12, flexDirection: "row", alignItems: "center", gap: 5, maxWidth: "100%", opacity: pressed ? 0.6 : 1 },
        on ? { backgroundColor: fill } : { boxShadow: `inset 0px 0px 0px 1px ${alpha(th.ink, th.dark ? 0.28 : 0.2)}` }, NO_RING]}>
      {on && <Icon name="check" size={phone ? 13 : 12} sw={2.4} color={th.bg} />}
      {star && <Icon name="starOn" size={phone ? 13 : 12} color={on ? th.bg : th.ink} />}
      <Text numberOfLines={1} style={cjk(on ? 500 : 400, phone ? 15 : 13.5, { color: on ? th.bg : th.ink, flexShrink: 1 })}>{label}</Text>
    </Pressable>
  )
}

/** the three groups: tags (any of), status, only important */
function FilterBody({ filter, onChange }: { filter: Filter; onChange: (f: Filter) => void }) {
  const s = useStore()
  const { t } = useT()
  const th = useTheme()
  const phone = usePhone()
  const [all, setAll] = useState(false)
  const [hold, setHold] = useState<{ tag: string; at: { x: number; y: number } } | null>(null)
  const tags = useMemo(() => tagCounts(live(s.notes)).map((x) => x.tag), [s.notes])
  const chosen = new Set(filter.tags.map((x) => x.toLowerCase()))
  // the chosen tags first (also one no note has any more), then the most used
  const list = [...filter.tags, ...tags.filter((x) => !chosen.has(x.toLowerCase()))]
  const shown = all ? list : list.slice(0, Math.max(FEW, filter.tags.length))
  const gap = phone ? 8 : 7
  const words = (s: StatusPick) => (s === "none" ? t.saved.noStatus : t.status[s])
  return (
    <View>
      <Label first>{t.saved.tagsAny}</Label>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap }}>
        {shown.map((tag) => <Pick key={tag.toLowerCase()} hook={`tag:${tag}`} label={tag} on={chosen.has(tag.toLowerCase())} onPress={() => onChange(toggleTag(filter, tag))} onHold={(at) => setHold({ tag, at })} />)}
        {list.length > shown.length || all ? (
          <Pressable onPress={() => setAll(!all)} accessibilityRole="button" hitSlop={6} style={({ pressed }) => [{ height: phone ? 36 : 30, justifyContent: "center", paddingHorizontal: 6, opacity: pressed ? 0.5 : 1 }, NO_RING]}>
            <Text style={cjk(500, phone ? 14 : 13, { color: th.sub })}>{all ? t.saved.fewerTags : t.saved.moreTags(list.length - shown.length)}</Text>
          </Pressable>
        ) : null}
        {!list.length && <Text style={cjk(400, 13, { color: th.sub })}>{t.noTag}</Text>}
      </View>
      <Label>{t.saved.statusLabel}</Label>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap }}>
        {STATUS_PICKS.map((k) => <Pick key={k} hook={`status:${k}`} label={words(k)} on={filter.statuses.includes(k)} onPress={() => onChange(toggleStatus(filter, k))} />)}
      </View>
      <Label>{t.saved.only}</Label>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap }}>
        <Pick hook="star" star label={t.important} on={filter.star} onPress={() => onChange({ ...filter, star: !filter.star })} />
      </View>
      <TagColorPopover tag={hold?.tag ?? null} at={hold?.at ?? null} onClose={() => setHold(null)} />
    </View>
  )
}

/** a big round button: `main` = filled with ink */
function Button({ label, onPress, main, off, flex, hook }: { label: string; onPress: () => void; main?: boolean; off?: boolean; flex?: boolean; hook?: string }) {
  const th = useTheme()
  const phone = usePhone()
  const h = phone ? 46 : 38
  return (
    <Pressable onPress={onPress} disabled={off} accessibilityRole="button" aria-disabled={off} accessibilityLabel={label} {...(hook ? ({ dataSet: { btn: hook } } as object) : null)}
      style={({ pressed }) => [{ height: h, borderRadius: h / 2, paddingHorizontal: 20, alignItems: "center", justifyContent: "center", opacity: off ? 0.35 : pressed ? 0.7 : 1, backgroundColor: main ? th.ink : alpha(th.ink, th.dark ? 0.12 : 0.06) }, flex && { flex: 1 }, NO_RING]}>
      <Text numberOfLines={1} style={cjk(500, phone ? 15 : 13.5, { color: main ? th.bg : th.ink })}>{label}</Text>
    </Pressable>
  )
}

/** a line to type a name on */
function NameField({ value, onChange, onSubmit, autoFocus }: { value: string; onChange: (s: string) => void; onSubmit?: () => void; autoFocus?: boolean }) {
  const th = useTheme()
  const phone = usePhone()
  const { t } = useT()
  const ref = useRef<TextInputInstance>(null)
  useEffect(() => {
    if (!autoFocus) return
    const id = setTimeout(() => { ref.current?.focus(); if (web) (ref.current as unknown as HTMLInputElement | null)?.select?.() }, 220)
    return () => clearTimeout(id)
  }, [autoFocus])
  return (
    <TextInput {...KEYBOARD} ref={ref} value={value} onChangeText={onChange} onSubmitEditing={onSubmit} placeholder={t.saved.namePlaceholder} placeholderTextColor={th.sub} maxLength={60} returnKeyType="done"
      selectionColor={web ? undefined : CARET} accessibilityLabel={t.saved.name} {...({ dataSet: { viewname: "1" } } as object)}
      style={[cjk(400, phone ? 17 : 15, { color: th.ink }), { height: phone ? 46 : 40, paddingHorizontal: 14, borderRadius: 12, backgroundColor: alpha(th.ink, th.dark ? 0.1 : 0.05), outlineStyle: "none" } as any]} />
  )
}

function Head({ title, right }: { title: string; right?: ReactNode }) {
  const th = useTheme()
  const phone = usePhone()
  return (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, minHeight: 30 }}>
      <Text accessibilityRole="header" numberOfLines={1} style={cjk(500, phone ? 20 : 16, { color: th.ink, flexShrink: 1 })}>{title}</Text>
      {right}
    </View>
  )
}
function Quiet({ label, onPress, off, danger, hook }: { label: string; onPress: () => void; off?: boolean; danger?: boolean; hook?: string }) {
  const th = useTheme()
  const phone = usePhone()
  return (
    <Pressable onPress={onPress} disabled={off} accessibilityRole="button" aria-disabled={off} hitSlop={10} {...(hook ? ({ dataSet: { btn: hook } } as object) : null)}
      style={({ pressed }) => [{ opacity: off ? 0.35 : pressed ? 0.5 : 1 }, NO_RING]}>
      <Text style={cjk(400, phone ? 15 : 13, { color: danger ? th.danger : th.sub })}>{label}</Text>
    </Pressable>
  )
}

/** a sheet on phones; on wide screens the filter is a popover under its button, the rest a floating sheet */
function Frame({ open, onClose, pop, typing, children }: { open: boolean; onClose: () => void; pop?: boolean; typing?: boolean; children: ReactNode }) {
  const phone = usePhone()
  const top = useSafeAreaInsets().top
  const winW = useWindowDimensions().width
  const tone = sheetTone(useTheme())
  const body = open ? <OnTone tone={tone}><View {...({ dataSet: { viewsheet: "1" } } as object)}>{children}</View></OnTone> : null
  if (pop && !phone) return <Popover open={open} onClose={onClose} width={392} origin="top right" pad={22} at={{ top: top + 64, right: columnLeft(winW) + 12 }}>{body}</Popover>
  return <Sheet open={open} onClose={onClose} typing={typing}>{body}</Sheet>
}

/** what the filter button opens */
function FilterPanel() {
  const vs = useViews()
  const { t } = useT()
  const toast = useToast()
  const w = useWords()
  const phone = usePhone()
  const open = vs.panel?.k === "filter"
  const [naming, setNaming] = useState<string | null>(null)
  useEffect(() => { if (!open) setNaming(null) }, [open])
  const close = () => vs.open(null)
  const f = vs.filter
  const cur = vs.current
  const saveNew = () => {
    if (naming == null) return
    const v = vs.save(naming.trim() || suggestName(f, w) || t.saved.newView, f)
    close()
    toast(t.saved.savedAs(v.name))
  }
  const gap = phone ? 10 : 8
  return (
    <Frame open={open} onClose={close} pop typing={naming != null}>
      <Head title={t.saved.filter} right={<Quiet hook="clear" label={t.saved.clear} off={isEmpty(f)} onPress={() => vs.setFilter(NO_FILTER)} />} />
      <FilterBody filter={f} onChange={vs.setFilter} />
      {naming != null ? (
        <View style={{ marginTop: phone ? 24 : 20, gap }}>
          <NameField value={naming} onChange={setNaming} onSubmit={saveNew} autoFocus />
          <View style={{ flexDirection: "row", gap }}>
            <Button hook="savename" main flex label={t.saved.save} onPress={saveNew} />
            <Button label={t.saved.cancel} onPress={() => setNaming(null)} />
          </View>
        </View>
      ) : (
        <>
          <View style={{ flexDirection: "row", gap, marginTop: phone ? 24 : 20 }}>
            {cur && !cur.builtIn && vs.edited && !isEmpty(f) ? <Button hook="saveto" main flex label={t.saved.saveTo(cur.name)} onPress={() => { vs.update(cur.id, { filter: f }); close(); toast(t.saved.savedAs(cur.name)) }} />
              : <Button hook="saveas" main flex off={isEmpty(f)} label={t.saved.saveAs} onPress={() => setNaming(suggestName(f, w))} />}
            <Button hook="done" label={t.saved.done} onPress={close} />
          </View>
          {cur && !cur.builtIn && vs.edited && !isEmpty(f) && (
            <View style={{ alignItems: "center", marginTop: 12 }}><Quiet hook="saveasnew" label={t.saved.saveAsNew} onPress={() => setNaming(suggestName(f, w))} /></View>
          )}
        </>
      )}
    </Frame>
  )
}

/** a new view, or one view: its name and filter; Delete */
function ViewEditor() {
  const vs = useViews()
  const { t } = useT()
  const toast = useToast()
  const w = useWords()
  const phone = usePhone()
  const p = vs.panel?.k === "edit" ? vs.panel : null
  const view = p?.id ? vs.views.find((v) => v.id === p.id) : undefined
  const [name, setName] = useState("")
  const [filter, setFilter] = useState<Filter>(NO_FILTER)
  const [touched, setTouched] = useState(false)
  useEffect(() => {
    if (!p) return
    const f = view?.filter ?? p.filter ?? NO_FILTER
    setFilter(f)
    setName(view?.name ?? suggestName(f, w))
    setTouched(!!view)
  }, [p?.id, !!p]) // eslint-disable-line react-hooks/exhaustive-deps
  const back = () => vs.open(p?.back === "list" ? { k: "list" } : null)
  const change = (f: Filter) => { setFilter(f); if (!touched) setName(suggestName(f, w)) }
  const save = () => {
    if (!p || isEmpty(filter)) return
    if (view) { vs.update(view.id, { name, filter }); back(); return }
    const v = vs.save(name.trim() || suggestName(filter, w) || t.saved.newView, filter)
    vs.open(null)
    toast(t.saved.savedAs(v.name))
  }
  const del = () => {
    if (!view) return
    vs.remove(view.id)
    back()
    toast(t.saved.deleted(view.name))
  }
  const gap = phone ? 10 : 8
  return (
    <Frame open={!!p} onClose={() => vs.open(null)} typing>
      <Head title={view ? t.saved.editView : t.saved.newView} right={view ? <Quiet hook="delete" danger label={t.saved.deleteView} onPress={del} /> : undefined} />
      <View style={{ marginTop: phone ? 14 : 12 }}><NameField value={name} onChange={(x) => { setName(x); setTouched(true) }} onSubmit={save} autoFocus={!view && web} /></View>
      <FilterBody filter={filter} onChange={change} />
      <View style={{ flexDirection: "row", gap, marginTop: phone ? 24 : 20 }}>
        <Button hook="saveview" main flex off={isEmpty(filter) || (!!view && name.trim() === view.name && sameFilter(filter, view.filter))} label={t.saved.save} onPress={save} />
        <Button label={t.saved.cancel} onPress={back} />
      </View>
    </Frame>
  )
}

/** the views in a list to change: up / down, a tap opens one */
function ViewList() {
  const vs = useViews()
  const { t } = useT()
  const th = useTheme()
  const w = useWords()
  const phone = usePhone()
  const open = vs.panel?.k === "list"
  const arrow = (id: string, name: string, dir: -1 | 1, off: boolean) => (
    <Pressable onPress={() => vs.move(id, dir)} disabled={off} accessibilityRole="button" accessibilityLabel={dir < 0 ? t.saved.up(name) : t.saved.down(name)} hitSlop={4} {...({ dataSet: { move: dir < 0 ? "up" : "down" } } as object)}
      style={({ pressed }) => [{ width: phone ? 40 : 32, height: phone ? 40 : 32, alignItems: "center", justifyContent: "center", opacity: off ? 0.2 : pressed ? 0.45 : 1 }, NO_RING]}>
      <View style={{ transform: [{ rotate: dir < 0 ? "-90deg" : "90deg" }] }}><Icon name="chev" size={phone ? 16 : 14} sw={1.9} color={th.sub} /></View>
    </Pressable>
  )
  return (
    <Frame open={open} onClose={() => vs.open(null)}>
      <Head title={t.saved.editViews} right={<Quiet hook="listdone" label={t.saved.done} onPress={() => vs.open(null)} />} />
      <View style={{ marginTop: 10 }}>
        {vs.views.map((v, i) => (
          <View key={v.id} style={{ flexDirection: "row", alignItems: "center", minHeight: phone ? 58 : 48 }} {...({ dataSet: { editrow: v.name } } as object)}>
            <Pressable onPress={() => vs.open({ k: "edit", id: v.id, back: "list" })} accessibilityRole="button" accessibilityLabel={`${t.saved.editView}: ${v.name}`}
              style={({ pressed }) => [{ flex: 1, minWidth: 0, paddingVertical: 6, opacity: pressed ? 0.5 : 1 }, NO_RING]}>
              <Text numberOfLines={1} style={cjk(400, phone ? 17 : 15, { color: th.ink })}>{v.name}</Text>
              <Text numberOfLines={1} style={cjk(400, phone ? 13 : 12, { color: th.sub, marginTop: 2 })}>{summary(v.filter, w)}</Text>
            </Pressable>
            {arrow(v.id, v.name, -1, i === 0)}
            {arrow(v.id, v.name, 1, i === vs.views.length - 1)}
          </View>
        ))}
        {!vs.views.length && <Text style={cjk(400, 14, { color: th.sub, lineHeight: 20 })}>{t.saved.noViews}</Text>}
      </View>
      <Pressable onPress={() => vs.open({ k: "edit", id: null, back: "list" })} accessibilityRole="button" {...({ dataSet: { btn: "listnew" } } as object)}
        style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: phone ? 50 : 42, marginTop: 6, opacity: pressed ? 0.5 : 1 }, NO_RING]}>
        <Icon name="plus" size={phone ? 18 : 16} sw={1.6} color={th.sub} />
        <Text style={cjk(400, phone ? 17 : 15, { color: th.sub })}>{t.saved.newView}</Text>
      </Pressable>
    </Frame>
  )
}

/** every sheet of the views, once for the whole app */
export function ViewSheets() {
  return (
    <>
      <FilterPanel />
      <ViewEditor />
      <ViewList />
    </>
  )
}

/** the top of the title's menu: All notes, each saved view (its filter in a line), Important, then New view · Edit.
 *  The one in use has a tick; each shows how many notes it holds. Picking one leads to the notes */
export function ViewsBlock({ onClose }: { onClose: () => void }) {
  const vs = useViews()
  const s = useStore()
  const path = usePathname()
  const { t, lang, font } = useT()
  const th = useTheme() // the panel's colours (OnTone)
  const phone = usePhone()
  const w = useWords()
  const notes = useMemo(() => live(s.notes), [s.notes])
  const counts = useMemo(() => new Map(vs.views.map((v) => [v.id, notes.filter((n) => matches(n, v.filter)).length])), [vs.views, notes])
  const stars = useMemo(() => notes.filter((n) => n.star).length, [notes])
  const c = !phone
  const go = (id: string | null) => {
    onClose()
    vs.pick(id)
    if (path !== "/" && path !== "/index") openPage(chatsOn() && id ? `/?saved=${encodeURIComponent(id)}` : calendarPath(chatsOn() ? "day" : undefined))
  }
  const row = (key: string, id: string | null, name: string, sub: string, n: number, star?: boolean) => {
    const on = vs.active === id
    return (
      <Pressable key={key} onPress={() => go(id)} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={sub ? `${name}, ${sub}` : name} {...({ dataSet: { viewrow: name, on: on ? "1" : "0" } } as object)}
        style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", minHeight: phone ? (sub ? 56 : 48) : sub ? 46 : 38, marginHorizontal: c ? -10 : 0, paddingHorizontal: c ? 10 : 0, borderRadius: 12, opacity: pressed ? 0.5 : 1 },
          on && c && { backgroundColor: alpha(th.ink, th.dark ? 0.1 : 0.05) }, NO_RING]}>
        <View style={{ width: phone ? 36 : 30 }}>{on ? <AccentCheck size={phone ? 18 : 16} /> : star ? <Icon name="starOn" size={phone ? 15 : 13} color={th.sub} /> : null}</View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={font(on ? 500 : 400, c ? 15 : 17, { color: th.ink })}>{name}</Text>
          {sub ? <Text numberOfLines={1} style={cjk(400, c ? 12 : 13, { color: th.sub, marginTop: 1 })}>{sub}</Text> : null}
        </View>
        <Text style={font(400, c ? 12.5 : 13.5, { color: th.sub, marginLeft: 10, fontVariant: ["tabular-nums"] })}>{n}</Text>
      </Pressable>
    )
  }
  const later = (f: () => void) => { onClose(); after(f) }
  return (
    <View {...({ dataSet: { menu: "views" } } as object)}>
      <Text accessibilityRole="header" style={font(500, 11, { color: th.sub, letterSpacing: lang === "zh" ? 1 : 0.5, textTransform: "uppercase", paddingTop: c ? 2 : 4, paddingBottom: c ? 4 : 6 })}>{t.saved.views}</Text>
      {row("all", null, t.saved.allNotes, "", notes.length)}
      {vs.views.map((v) => row(v.id, v.id, v.name, summary(v.filter, w), counts.get(v.id) ?? 0))}
      {row(IMPORTANT, IMPORTANT, t.important, "", stars, true)}
      <View style={{ flexDirection: "row", alignItems: "center", minHeight: phone ? 48 : 38 }}>
        <Pressable onPress={() => later(() => vs.open({ k: "edit", id: null, filter: vs.active ? NO_FILTER : vs.filter }))} accessibilityRole="button" {...({ dataSet: { btn: "newview" } } as object)}
          style={({ pressed }) => [{ flex: 1, flexDirection: "row", alignItems: "center", alignSelf: "stretch", opacity: pressed ? 0.5 : 1 }, NO_RING]}>
          <View style={{ width: phone ? 36 : 30 }}><Icon name="plus" size={phone ? 18 : 16} sw={1.6} color={th.sub} /></View>
          <Text style={font(400, c ? 15 : 17, { color: th.sub })}>{t.saved.newView}</Text>
        </Pressable>
        {vs.views.length > 0 && <Quiet hook="editviews" label={t.saved.edit} onPress={() => later(() => vs.open({ k: "list" }))} />}
      </View>
    </View>
  )
}
