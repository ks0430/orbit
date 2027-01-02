/** Timeline · Files: every picture and file of the notes the view lets through, across all dates, with no date steps
 *  (lib/gallery works out what is shown). At the top the kinds (All · Pictures · Files, with their counts) and the order
 *  (Newest / Oldest first; "Show words" for the dense look). Then day by day: a day's header opens it in Day; its
 *  pictures as tiles (the note's first line, time and first tag under each, unless the dense look), its other files as a
 *  short list. "Files" alone: one list (name, kind · size, the note, the date, download).
 *  A tile opens the viewer (ui/FileViewer) on every picture of the page, each with its note. On wide screens hovering a
 *  tile shows Open the note and Download; on phones a long press offers the same in a sheet.
 *  Its parts (the chips, the order menu, the days) are also the files of one chat (ui/chats/ChatFiles, EV0-155).
 *  40 tiles at a time: more when the page reaches its end (`ctl.more`, from the page's scroller) or "Show more". */
import { memo, useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from "react"
import { Linking, Platform, Pressable, StyleSheet, Text, View, type ViewInstance } from "react-native"
import { hasFileStore, link, useFileLink } from "../lib/fileLinks"
import { openFile, pdfClick } from "../lib/openFile"
import { fileLine, kindText, sizeText } from "../lib/files"
import { columns, counts as countOf, FILES_PAGE, FILE_KINDS, gather, isFileKind, isFileOrder, ofKind, otherTags, page, sortItems, type FileKind, type FileOrder, type Item } from "../lib/gallery"
import { dates } from "../lib/i18n"
import { useT } from "../lib/lang"
import { dayKey, firstLine, hhmm, parseTags, startOfDay, type Note } from "../lib/notes"
import { prefs } from "../lib/prefs"
import { alpha, softBox } from "../lib/themes"
import { openViewer } from "../lib/viewing"
import { eatClick } from "./AllView"
import { Box, hook, useBoxed, useCal } from "./CalendarViews"
import { useDims } from "./compact"
import { Picture } from "./Files"
import { SOLID } from "./hold"
import { Icon, type IconName } from "./Icon"
import { Divider, Popover, Row, Sheet } from "./Sheet"
import { InTheme, useOnBox, useTheme } from "./ThemeProvider"
import { useToast } from "./Toast"
import { cjk, inter, NO_RING } from "./theme"

const web = Platform.OS === "web"
const TABULAR = { fontVariant: ["tabular-nums"] } as const
/** the page's widest: as All, a little wider for five tiles a row on a laptop */
export const FILES_MAX_W = 1100

/** `shown`: how many tiles are drawn (EV0-119: kept with the page's place) */
export type FilesHandle = { more: () => void; shown: () => number }

/** the kind, the order and the look, as they were left (web: at once, so the first frame is right) */
export function useKept<T extends string>(key: string, ok: (v: unknown) => v is T, start: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => { const p = prefs.peek(key); return ok(p) ? p : start })
  useEffect(() => { if (!web) prefs.get(key).then((p) => ok(p) && setV(p)) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return [v, (x: T) => { setV(x); prefs.set(key, x === start ? null : x) }]
}
export type Look = "words" | "dense"
export const isLook = (v: unknown): v is Look => v === "words" || v === "dense"

export function FilesView({ notes, today, q, onDay, ctl, view, narrowed, onShowAll, start }: {
  /** every note there is, already through the filter */
  notes: Note[]
  today: number
  /** search words (the search field of the Files tab): a note's words or a file's name */
  q?: string
  /** open a day in Day; with a note, at that note */
  onDay: (day: number, note?: Note) => void
  ctl?: Ref<FilesHandle>
  /** the saved view in use (its name), and whether anything narrows the notes */
  view: string | null
  narrowed: boolean
  /** "Show all notes" */
  onShowAll: () => void
  /** so many tiles drawn from the first frame (EV0-119: back on the page, as many as were drawn when it was left) */
  start?: number
}) {
  const { t } = useT()
  const tone = useFileTone(), { c } = tone
  const { phone, w: winW } = useDims()
  const boxed = useBoxed()
  const [kind, setKind] = useKept<FileKind>("filesKind", isFileKind, "all")
  const [order, setOrder] = useKept<FileOrder>("filesOrder", isFileOrder, "new")
  const [look, setLook] = useKept<Look>("filesLook", isLook, "words")
  const all = useMemo(() => gather(notes, q), [notes, q])
  const counts = useMemo(() => countOf(all), [all])
  const items = useMemo(() => sortItems(ofKind(all, kind), order), [all, kind, order])
  const padIn = boxed ? (phone ? 12 : 22) : 0
  const [width, measure] = useRoom(Math.min(winW - 2 * (phone ? 14 : 48), FILES_MAX_W) - 2 * padIn)

  const nothing = counts.all === 0
  return (
    <View {...hook({ files: "1" })} style={{ width: "100%", maxWidth: FILES_MAX_W, alignSelf: "center", paddingBottom: 8, flexGrow: 1 }}>
      <Box style={{ paddingHorizontal: padIn, paddingTop: phone ? 12 : 16, paddingBottom: phone ? 12 : 22 }} plain={{ flexGrow: 1 }}>
        <View onLayout={measure}>
          {/* the kinds, and the order */}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: phone ? 6 : 10 }}>
            <View accessibilityRole="tablist" accessibilityLabel={t.gallery.kindsLabel} style={{ flexDirection: "row", alignItems: "center", gap: phone ? 6 : 4, flexShrink: 1 }}>
              {FILE_KINDS.map((k) => <KindChip key={k} tone={tone} k={k} label={t.gallery.kinds[k]} n={counts[k]} on={k === kind} onPress={() => setKind(k)} />)}
            </View>
            <View style={{ flex: 1 }} />
            <OrderMenu tone={tone} order={order} setOrder={setOrder} look={look} setLook={setLook} />
          </View>
          {!!q && !nothing && <Text style={inter(400, 12.5, { color: c.sub, marginBottom: 4 })}>{t.gallery.found(counts.all)}</Text>}

          {nothing ? (
            <Empty q={q} view={view} narrowed={narrowed} onShowAll={onShowAll} />
          ) : !items.length ? (
            <Text style={cjk(400, 15, { color: c.sub, paddingVertical: 28, textAlign: "center" })}>{t.gallery.empty(view ?? undefined)}</Text>
          ) : <FileDays tone={tone} ctl={ctl} items={items} today={today} width={width} look={look} oneList={kind === "files"} sig={`${kind}|${order}|${q}|${view}`} start={start} onNote={(n) => onDay(startOfDay(n.at ?? n.created), n)} onDay={onDay} />}
        </View>
      </Box>
    </View>
  )
}

/** the page's theme, the colours on its boxes and their greys: taken outside the box the parts below stand in */
export const useFileTone = () => { const th = useTheme(), on = useOnBox(), c = useCal(); return { th, on, c } }
export type FileTone = ReturnType<typeof useFileTone>

/** the room there is for the tiles: `first` until it is measured */
export function useRoom(first: number): [number, (e: { nativeEvent: { layout: { width: number } } }) => void] {
  const [width, setWidth] = useState(first)
  return [width, (e) => { const x = Math.floor(e.nativeEvent.layout.width); if (x > 0 && x !== width) setWidth(x) }]
}

/** a kind with its number; the chosen one in the ink */
export function KindChip({ tone: { on, c }, k, label, n, on: sel, onPress }: { tone: FileTone; k: string; label: string; n: number; on: boolean; onPress: () => void }) {
  const { font } = useT()
  const { phone } = useDims()
  const onInk = on.dark ? "#16191D" : "#FFFFFF" // words on the chosen kind's pill (the pill is the ink)
  return (
    <Pressable onPress={onPress} accessibilityRole="tab" aria-selected={sel} {...hook({ fileskind: k })}
      style={({ pressed }) => [{ height: phone ? 32 : 34, paddingHorizontal: phone ? 12 : 14, borderRadius: 17, flexDirection: "row", alignItems: "center", gap: 6, opacity: pressed ? 0.6 : 1 },
        sel ? { backgroundColor: on.ink } : phone && { backgroundColor: alpha(on.ink, on.dark ? 0.1 : 0.05) }, NO_RING]}>
      <Text style={font(500, phone ? 13.5 : 14, { color: sel ? onInk : on.ink })}>{label}</Text>
      <Text style={inter(400, phone ? 12.5 : 13, { color: sel ? alpha(onInk, 0.7) : c.sub, ...TABULAR })}>{n}</Text>
    </Pressable>
  )
}

/** the order, as a word (phones: "…"), with its menu: newest or oldest first, and on wide screens "Show words" */
export function OrderMenu({ tone: { th, c }, order, setOrder, look, setLook }: { tone: FileTone; order: FileOrder; setOrder: (o: FileOrder) => void; look: Look; setLook: (l: Look) => void }) {
  const { t, font } = useT()
  const { phone, w: winW } = useDims()
  const [sortAt, setSortAt] = useState<{ top: number; right: number } | null>(null)
  const sortBtn = useRef<ViewInstance>(null)
  const openSort = () => {
    const b = sortBtn.current
    if (!b) return setSortAt({ top: 120, right: 20 })
    b.measureInWindow((x, y, w, h) => setSortAt({ top: y + h + 6, right: Math.max(8, winW - x - w - 6) }))
  }
  const sortItemsMenu = (
    <>
      <Row compact label={t.gallery.newest} on={order === "new"} onPress={() => { setSortAt(null); setOrder("new") }} right={order === "new" ? <Icon name="check" size={16} color={th.ink} /> : undefined} />
      <Row compact label={t.gallery.oldest} on={order === "old"} onPress={() => { setSortAt(null); setOrder("old") }} right={order === "old" ? <Icon name="check" size={16} color={th.ink} /> : undefined} />
      {!phone && (
        <>
          <Divider gap={6} />
          <Row compact role="checkbox" checked={look === "words"} label={t.gallery.showWords} onPress={() => { setSortAt(null); setLook(look === "words" ? "dense" : "words") }}
            right={look === "words" ? <Icon name="check" size={16} color={th.ink} /> : undefined} />
        </>
      )}
    </>
  )
  return (
    <>
      <Pressable ref={sortBtn} onPress={openSort} accessibilityRole="button" accessibilityLabel={`${t.gallery.sort}: ${order === "new" ? t.gallery.newest : t.gallery.oldest}`} {...hook({ filessort: order })} hitSlop={8}
        style={({ pressed }) => [{ height: 34, flexDirection: "row", alignItems: "center", gap: 4, paddingLeft: 6, opacity: pressed ? 0.5 : 1 }, NO_RING]}>
        {!phone && <Text style={font(400, 14, { color: c.sub })}>{order === "new" ? t.gallery.newest : t.gallery.oldest}</Text>}
        <Icon name={phone ? "more" : "down"} size={phone ? 20 : 15} sw={1.8} color={c.sub} />
      </Pressable>
      <InTheme theme={th}>{phone ? <Sheet open={!!sortAt} onClose={() => setSortAt(null)}>{sortItemsMenu}</Sheet>
        : <Popover open={!!sortAt} onClose={() => setSortAt(null)} width={210} pad={16} origin="top right" at={sortAt ?? { top: 0, right: 0 }}>{sortItemsMenu}</Popover>}</InTheme>
    </>
  )
}

/** web: a finger, not a mouse (a tablet's browser) */
const touch = () => !web || (typeof matchMedia === "function" && matchMedia("(hover: none)").matches)
/** in a chat: its own tags (lower case), which its files need not repeat */
type InChat = { own: ReadonlySet<string> }

/** the items day by day (`oneList`: as one list), a page of them at a time, with the viewer and the long press's sheet.
 *  `width` = the room for the tiles, `sig` = what they were chosen by: another one starts from the first page again.
 *  `chat`: the files of one chat; their note is shown among its messages, not in Day */
export function FileDays({ tone: { th, on, c }, items, today, width, look, oneList, sig, start, ctl, onNote, onDay, chat }: {
  tone: FileTone; items: Item[]; today: number; width: number; look: Look; oneList?: boolean; sig: string; start?: number; ctl?: Ref<FilesHandle>
  onNote: (n: Note) => void; /** a day's header is pressed */ onDay?: (day: number) => void; chat?: InChat
}) {
  const { t, lang, font } = useT()
  const { phone } = useDims()
  const [shown, setShown] = useState(() => Math.max(FILES_PAGE, start ?? 0))
  // another kind, order, search or view: from the first page again (not on the first frame: `start` stands then)
  const was = useRef(sig)
  useEffect(() => { if (sig !== was.current) { was.current = sig; setShown(FILES_PAGE) } }, [sig])
  const days = useMemo(() => page(items, shown), [items, shown])
  const left = items.length - Math.min(shown, items.length)
  const more = () => setShown((x) => (x < items.length ? x + FILES_PAGE : x))
  const act = useRef({ more, shown })
  act.current = { more, shown }
  useImperativeHandle(ctl, () => ({ more: () => act.current.more(), shown: () => act.current.shown }), [])

  // the tiles: as many ~200 px as fit (dense: ~120 px, no words; phones: three a row, no words)
  const dense = phone || look === "dense"
  const gap = phone ? 4 : dense ? 8 : 16
  const cols = phone ? 3 : dense ? columns(width, 118, gap, 4, 10) : columns(width, 196, gap, 2, 6)
  const side = Math.floor((width - gap * (cols - 1)) / cols)

  // the viewer goes through every picture of the page (this kind, in this order), each with its note
  const pictures = useMemo(() => items.filter((i) => i.picture), [items])
  const inChat = !!chat
  const go = useRef({ onNote, pictures })
  go.current = { onNote, pictures }
  const openNote = useMemo(() => (n: Note) => go.current.onNote(n), [])
  const view1 = useMemo(() => (it: Item) => {
    const list = go.current.pictures, i = list.indexOf(it)
    openViewer({ files: list.map((x) => x.file), index: Math.max(0, i), caption: "", notes: list.map((x) => x.note), onNote: openNote, inChat })
  }, [openNote, inChat])
  const [held, setHeld] = useState<Item | null>(null) // phones: a long press's sheet

  return (
    <>
      {oneList ? (
        <View {...hook({ fileslist: "1" })} style={{ marginTop: 6 }}>
          <Text accessibilityRole="header" style={font(600, phone ? 14.5 : 15, { color: on.ink, marginBottom: 8, marginTop: 4 })}>{t.gallery.kinds.files} <Text style={inter(400, 13, { color: c.sub })}>{items.length}</Text></Text>
          {days.flatMap((d) => d.files).map((it) => <FileRow key={it.file.id} it={it} today={today} withDay onNote={openNote} />)}
        </View>
      ) : (
        days.map((d) => {
          const isToday = dayKey(today) === d.key
          const label = dates.dayFull(lang, d.day, isToday)
          const n = d.pictures.length
          return (
            <View key={d.key} {...hook({ filesday: d.key })} style={{ marginTop: phone ? 12 : 16 }}>
              <Pressable onPress={() => onDay?.(d.day)} disabled={!onDay} accessibilityRole={onDay ? "button" : "header"} accessibilityLabel={onDay ? t.gallery.openDay(label) : undefined} {...hook({ filesdayhead: d.key })}
                style={({ pressed }) => [{ flexDirection: "row", alignItems: "baseline", gap: 10, paddingBottom: phone ? 8 : 12, alignSelf: "flex-start", opacity: pressed ? 0.5 : 1 }, NO_RING]}>
                <Text style={font(500, phone ? 15 : 16.5, { color: on.ink })}>{label}</Text>
                <Text style={inter(400, phone ? 13 : 14, { color: c.sub, ...TABULAR })}>{n ? (phone ? String(n) : t.gallery.nPictures(n)) : t.gallery.nFiles(d.files.length)}</Text>
              </Pressable>
              {n > 0 && (
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap, rowGap: dense ? gap : 18 }}>
                  {d.pictures.map((it) => <Tile key={it.file.id} it={it} side={side} words={!dense} phone={phone} onOpen={view1} onNote={openNote} onHold={setHeld} chat={chat} />)}
                </View>
              )}
              {d.files.length > 0 && (
                <View style={{ marginTop: n ? 10 : 0 }}>{d.files.map((it) => <FileRow key={it.file.id} it={it} today={today} onNote={openNote} onHold={setHeld} chat={chat} />)}</View>
              )}
            </View>
          )
        })
      )}
      {left > 0 && (
        <Pressable onPress={more} accessibilityRole="button" {...hook({ filesmore: "1" })}
          style={({ pressed }) => [{ alignSelf: "center", marginTop: 22, height: 38, paddingHorizontal: 18, borderRadius: 19, justifyContent: "center", backgroundColor: alpha(on.ink, on.dark ? 0.1 : 0.06), opacity: pressed ? 0.5 : 1 }, NO_RING]}>
          <Text style={font(500, 13.5, { color: on.ink })}>{t.gallery.showMore(left)}</Text>
        </Pressable>
      )}
      <InTheme theme={th}><Sheet open={!!held} onClose={() => setHeld(null)}>
        {held && <HeldActions it={held} onClose={() => setHeld(null)} onNote={openNote} chat={inChat} />}
      </Sheet></InTheme>
    </>
  )
}

/** nothing at all in this view: what to do about it, and the way out of the view */
function Empty({ q, view, narrowed, onShowAll }: { q?: string; view: string | null; narrowed: boolean; onShowAll: () => void }) {
  const { t, font } = useT()
  const on = useOnBox(), c = useCal()
  const { phone } = useDims()
  if (q) return <Text {...hook({ filesempty: "search" })} style={cjk(400, 15, { color: c.sub, paddingVertical: 40, textAlign: "center" })}>{t.gallery.nothingFound}</Text>
  return (
    <View {...hook({ filesempty: view ? "view" : narrowed ? "filter" : "none" })} style={{ alignItems: "center", paddingTop: phone ? 60 : 110, paddingBottom: phone ? 60 : 120, paddingHorizontal: 20 }}>
      <Icon name="image" size={34} sw={1.3} color={c.sub} />
      <Text style={font(500, phone ? 16 : 17, { color: on.ink, marginTop: 14, textAlign: "center" })}>{view ? t.gallery.empty(view) : narrowed ? t.gallery.emptyFilter : t.gallery.empty()}</Text>
      <Text style={cjk(400, 14, { color: c.sub, marginTop: 10, lineHeight: 21, textAlign: "center", maxWidth: 440 })}>{t.gallery.emptyHint}</Text>
      {(view || narrowed) && (
        <Pressable onPress={onShowAll} accessibilityRole="button" {...hook({ filesshowall: "1" })}
          style={({ pressed }) => [{ marginTop: 20, height: 40, paddingHorizontal: 20, borderRadius: 20, justifyContent: "center", backgroundColor: alpha(on.ink, on.dark ? 0.1 : 0.06), opacity: pressed ? 0.5 : 1 }, NO_RING]}>
          <Text style={font(500, 14, { color: on.ink })}>{t.showAll}</Text>
        </Pressable>
      )}
    </View>
  )
}

/** opens a file (lib/openFile), or downloads it: web through a link, the apps hand it to the system */
function useOpen() {
  const { t } = useT()
  const toast = useToast()
  return async (it: Item, v: "full" | "download") => {
    if (v === "full") return openFile(it.file, toast, t.files) // a PDF inside Orbit, anything else in a new tab
    const url = await link(it.file, v)
    if (!url) return toast(hasFileStore() ? t.files.unavailable : t.files.gone)
    if (web) { const a = document.createElement("a"); a.href = url; a.download = it.file.name; a.target = "_blank"; a.rel = "noopener noreferrer"; document.body.appendChild(a); a.click(); a.remove() }
    else Linking.openURL(url).catch(() => toast(t.files.unavailable))
  }
}

/** a round button on a tile (wide screens, while the mouse is over it) */
function Round({ icon, label, onPress, hookKey }: { icon: IconName; label: string; onPress: () => void; hookKey: string }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} {...hook({ tileact: hookKey })} {...({ title: label } as object)}
      style={({ pressed }) => [{ width: 34, height: 34, borderRadius: 17, backgroundColor: "rgba(255,255,255,0.94)", alignItems: "center", justifyContent: "center", boxShadow: "0px 2px 8px rgba(0,0,0,0.18)", opacity: pressed ? 0.7 : 1 }, NO_RING]}>
      <Icon name={icon} size={16} sw={1.7} color="#1C1F24" />
    </Pressable>
  )
}

/** a picture of a note: the picture (its small square), and under it the note's first line, time and first tag */
const Tile = memo(function Tile({ it, side, words, phone, onOpen, onNote, onHold, chat }: { it: Item; side: number; words: boolean; phone: boolean; onOpen: (it: Item) => void; onNote: (n: Note) => void; onHold: (it: Item) => void; chat?: InChat }) {
  const { t, font } = useT()
  const on = useOnBox(), c = useCal()
  const [hover, setHover] = useState(false)
  const open = useOpen()
  const n = it.note
  const title = firstLine(n.body) || it.file.name
  const tag = chat ? otherTags(n, chat.own)[0] : parseTags(n.body)[0]
  const holds = phone || (!!chat && touch())
  const h = words ? Math.round(side * 0.72) : side
  const hold = alpha(on.ink, on.dark ? 0.1 : 0.06)
  return (
    <View {...hook({ tile: it.file.id })} style={{ width: side }} {...({ onMouseEnter: () => setHover(true), onMouseLeave: () => setHover(false) } as object)} {...(chat && byKeys(setHover))}>
      <View style={{ width: side, height: h, borderRadius: phone ? 4 : words ? 14 : 10, overflow: "hidden", backgroundColor: hold, borderWidth: words ? StyleSheet.hairlineWidth : 0, borderColor: on.hair }}>
        <Pressable {...SOLID} onPress={() => onOpen(it)} onLongPress={holds ? () => { eatClick(); onHold(it) } : undefined} delayLongPress={450} accessibilityRole="button" accessibilityLabel={`${it.file.name}, ${title}`}
          style={({ pressed }) => [StyleSheet.absoluteFill, { opacity: pressed ? 0.85 : 1 }, web && ({ cursor: "pointer" } as object), NO_RING]}>
          <Picture file={it.file} variant={it.file.thumb ? "thumb" : "full"} />
        </Pressable>
        {hover && !phone && (
          <View pointerEvents="box-none" style={{ position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: 10, paddingBottom: 8, paddingTop: 22, flexDirection: "row", alignItems: "flex-end", gap: 6, backgroundImage: "linear-gradient(rgba(0,0,0,0), rgba(0,0,0,0.45))" } as object}>
            <Text numberOfLines={1} pointerEvents="none" style={font(500, 12.5, { color: "#FFFFFF", flex: 1, marginBottom: 8 })}>{it.others > 0 ? t.gallery.moreInNote(it.others) : ""}</Text>
            <Round icon={chat ? "chat" : "notes"} label={chat ? t.chats.showInChat : t.gallery.openNote} onPress={() => onNote(n)} hookKey="note" />
            <Round icon="download" label={t.files.download} onPress={() => open(it, "download")} hookKey="download" />
          </View>
        )}
      </View>
      {words && (
        <View style={{ marginTop: 8 }}>
          <Text numberOfLines={1} style={cjk(400, 14, { color: on.ink, lineHeight: 20 })}>{title}</Text>
          <Text numberOfLines={1} style={inter(400, 12.5, { color: c.sub, marginTop: 2, ...TABULAR })}>{[hhmm(it.at), tag && `#${tag}`].filter(Boolean).join(" · ")}</Text>
        </View>
      )}
    </View>
  )
})

/** a chat's files: what the mouse brings up is there for the keyboard too */
const byKeys = (set: (v: boolean) => void): object | null => (web ? {
  onFocus: (e: any) => { if (e.target?.matches?.(":focus-visible")) set(true) },
  onBlur: (e: any) => { if (!e.currentTarget?.contains?.(e.relatedTarget)) set(false) },
} : null)

/** a file that is not a picture: its icon, name, "PDF · 212 KB · from “the note”", (the day), download. A tap opens it */
const FileRow = memo(function FileRow({ it, today, withDay, onNote, onHold, chat }: { it: Item; today: number; withDay?: boolean; onNote: (n: Note) => void; onHold?: (it: Item) => void; chat?: InChat }) {
  const { t, lang } = useT()
  const on = useOnBox(), c = useCal()
  const { phone } = useDims()
  const open = useOpen()
  const got = useFileLink(it.file, "full", { off: !web })
  const words = firstLine(it.note.body)
  const soft = softBox(on)
  const href = web && got.url ? { href: got.url, hrefAttrs: { target: "_blank", rel: "noopener noreferrer" }, onPress: (e: any) => pdfClick(it.file, e) } : { onPress: () => open(it, "full") }
  const day = dates.listDay(lang, it.at, today, phone).main
  const [hover, setHover] = useState(false)
  const tag = chat && otherTags(it.note, chat.own)[0], mouse = !!chat && !phone && !touch()
  const from = words && !(chat && phone) ? ` · ${t.gallery.from(words)}` : ""
  return (
    <View {...hook({ filerow: it.file.id })} style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: phone ? 58 : 54, borderTopWidth: 1, borderTopColor: on.hair }}
      {...(mouse && { onMouseEnter: () => setHover(true), onMouseLeave: () => setHover(false), ...byKeys(setHover) } as object)}>
      <Pressable {...SOLID} {...(href as object)} onLongPress={!chat ? () => onNote(it.note) : mouse ? undefined : () => { eatClick(); onHold?.(it) }} accessibilityRole={web && got.url ? "link" : "button"} accessibilityLabel={t.files.open(it.file.name)}
        style={({ pressed }) => [{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8, opacity: pressed ? 0.6 : 1 }, web && ({ textDecorationLine: "none", cursor: "pointer" } as object), NO_RING]}>
        <View style={{ width: phone ? 36 : 38, height: phone ? 36 : 38, borderRadius: 10, backgroundColor: soft.fill ?? alpha(on.ink, 0.06), alignItems: "center", justifyContent: "center" }}>
          <Icon name="file" size={17} sw={1.5} color={on.sub} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={cjk(500, phone ? 14.5 : 14.5, { color: on.ink, lineHeight: 20 })}>{it.file.name}</Text>
          <Text numberOfLines={1} style={inter(400, 12.5, { color: c.sub, lineHeight: 17 })}>
            {phone ? fileLine(it.file) : `${kindText(it.file)} · ${sizeText(it.file.size)}`}{from}{tag ? ` · #${tag}` : ""}
          </Text>
        </View>
      </Pressable>
      {withDay && <Text numberOfLines={1} style={inter(400, 13, { color: c.sub, ...TABULAR })}>{day}</Text>}
      {mouse && (
        <Pressable onPress={() => onNote(it.note)} accessibilityRole="button" accessibilityLabel={`${t.chats.showInChat}: ${it.file.name}`} hitSlop={8} {...hook({ filechat: it.file.id })} {...({ title: t.chats.showInChat } as object)}
          style={({ pressed }) => [{ width: 36, height: 36, alignItems: "center", justifyContent: "center", opacity: !hover ? 0 : pressed ? 0.5 : 1 }, NO_RING]}>
          <Icon name="chat" size={18} sw={1.7} color={on.ink} />
        </Pressable>
      )}
      <Pressable onPress={() => open(it, "download")} accessibilityRole="button" accessibilityLabel={`${t.files.download} ${it.file.name}`} hitSlop={8} {...hook({ filedl: it.file.id })}
        style={({ pressed }) => [{ width: 36, height: 36, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.5 : 1 }, NO_RING]}>
        <Icon name="download" size={18} sw={1.7} color={on.ink} />
      </Pressable>
    </View>
  )
})

/** phones: a long press on a tile */
function HeldActions({ it, onClose, onNote, chat }: { it: Item; onClose: () => void; onNote: (n: Note) => void; chat?: boolean }) {
  const { t, font } = useT()
  const c = useCal()
  const open = useOpen()
  return (
    <View {...hook({ tilesheet: it.file.id })}>
      <Text numberOfLines={1} style={font(400, 13, { color: c.sub, marginBottom: 6 })}>{it.file.name}</Text>
      <Row label={chat ? t.chats.showInChat : t.gallery.openNote} left={<View style={{ width: 32 }}><Icon name={chat ? "chat" : "notes"} /></View>} onPress={() => { onClose(); onNote(it.note) }} />
      <Row label={t.files.download} left={<View style={{ width: 32 }}><Icon name="download" /></View>} onPress={() => { onClose(); open(it, "download") }} />
    </View>
  )
}
