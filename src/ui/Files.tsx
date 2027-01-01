/** A note's files as they show: pictures as a row of squares under the words (up to three, then "+N" on the last),
 *  other files as chips (icon, name, kind · size). A tap on a picture opens the full-screen viewer (ui/FileViewer), on
 *  a chip the file itself (lib/openFile: a PDF inside Orbit, anything else in a new tab). The same squares and chips wait above the writing box while a note is written
 *  (WaitingFiles), each with an x and, while it goes up, a ring.
 *  A square keeps its size whatever happens inside it: the picture arrives later, over a quiet box, and the list does
 *  not move for it. */
import { createElement, memo, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { Image, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native"
import Svg, { Circle } from "react-native-svg"
import { fileLine, splitFiles, squares, type NoteFile } from "../lib/files"
import { hasFileStore, link, useFileLink, type Variant } from "../lib/fileLinks"
import { openFile, pdfClick } from "../lib/openFile"
import { dates } from "../lib/i18n"
import { useT } from "../lib/lang"
import { fallbackTitle, shownAt, type Note } from "../lib/notes"
import { contrast } from "../lib/colour"
import { alpha, mix, softBox, subOn, type Tone } from "../lib/themes"
import { openViewer } from "../lib/viewing"
import { useDims } from "./compact"
import { SOLID } from "./hold"
import { Icon } from "./Icon"
import { useTheme } from "./ThemeProvider"
import { useToast } from "./Toast"
import { cjk, inter, NO_RING } from "./theme"

const web = Platform.OS === "web"
const data = (k: string, v = "1") => ({ dataSet: { [k]: v } }) as object
/** a square in a note: phones, wide screens */
export const SQUARE = { phone: 84, wide: 150 }
const GAP = 6

/** which of a picture a square shows */
const inSquare = (f: NoteFile): Variant => (f.thumb ? "thumb" : "full")
/** asks for the addresses of what these notes will show, all in one call, before they are drawn */
export function askLinks(notes: readonly Note[]) {
  for (const n of notes) {
    if (!n.files?.length) continue
    const { pictures, others } = splitFiles(n.files)
    for (const f of pictures.slice(0, squares(pictures.length).shown)) link(f, inSquare(f))
    if (web) for (const f of others) link(f, "full")
  }
}

/** a picture filling its box, once it has arrived: nothing before that, a faint mark if it cannot be had */
export function Picture({ file, variant, fit = "cover", src, eager, onShown }: { file: Pick<NoteFile, "id" | "name">; variant: Variant; fit?: "cover" | "contain"; /** a picture that is here already (one just chosen) */ src?: string; eager?: boolean; /** it has loaded */ onShown?: () => void }) {
  const th = useTheme()
  const got = useFileLink(src ? null : file, variant)
  const url = src ?? got.url
  const [seen, setSeen] = useState<string | null>(null) // the address that has loaded
  const [bad, setBad] = useState<string | null>(null)
  const tries = useRef(0)
  useEffect(() => { tries.current = 0 }, [file.id, variant])
  const failed = () => {
    // an address that ran out: ask for a new one, once
    if (!src && tries.current++ < 1 && hasFileStore()) got.retry()
    else setBad(url ?? null)
  }
  if (!url || bad === url) return got.failed || bad ? <View style={[StyleSheet.absoluteFill, { alignItems: "center", justifyContent: "center", opacity: 0.35 }]}><Icon name="image" size={20} sw={1.4} color={th.sub} /></View> : null
  if (web) return createElement("img", {
    src: url, alt: "", loading: eager ? "eager" : "lazy", decoding: "async", draggable: false,
    onLoad: () => { setSeen(url); onShown?.() }, onError: failed,
    style: { position: "absolute", left: 0, top: 0, width: "100%", height: "100%", objectFit: fit, opacity: seen === url ? 1 : 0, transition: "opacity .18s ease", pointerEvents: "none", userSelect: "none", WebkitUserSelect: "none", WebkitTouchCallout: "none" },
  })
  return <Image source={{ uri: url }} resizeMode={fit} onLoad={onShown} onError={failed} style={StyleSheet.absoluteFill} />
}

/** how far an upload is: a thin ring, the done part in the ink */
export function Ring({ p, size = 26, color = "#1C1F24", track = "rgba(28,31,36,0.18)", sw = 2.4 }: { p: number; size?: number; color?: string; track?: string; sw?: number }) {
  const r = (size - sw) / 2 - 0.6, c = 2 * Math.PI * r, part = Math.max(0.08, Math.min(1, p))
  return (
    <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      <Circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={sw} />
      <Circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeDasharray={`${c * part} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
    </Svg>
  )
}

/** the colours of a chip on this surface: a soft box (a thin line where a box would not read), the icon on a lighter one */
function useChip(tone?: Tone) {
  const th = useTheme(), on = tone ?? th
  const soft = softBox(on)
  // the quiet "PDF · 212 KB": the surface's grey where it reads on the chip's box (with a margin: glass is a touch
  // lighter at its top than `bg` says), else a firmer one
  const seen = soft.fill ? mix(on.bg, on.ink, on.dark ? 0.11 : 0.07) : on.bg
  return {
    on,
    sub: contrast(on.sub, seen) >= 4.8 ? on.sub : subOn(seen, on.ink, 4.8),
    box: soft.fill ? { backgroundColor: soft.fill } : { borderWidth: 1, borderColor: alpha(on.ink, 0.28) },
    hold: alpha(on.ink, on.dark ? 0.1 : 0.06),
    icon: on.dark ? alpha(on.ink, 0.12) : "rgba(255,255,255,0.92)",
  }
}

/** what is in a chip: the file icon on its small box, the name, "PDF · 212 KB" */
function ChipBody({ file, tone, wide, right }: { file: Pick<NoteFile, "name" | "type" | "size">; tone?: Tone; wide: boolean; right?: ReactNode }) {
  const c = useChip(tone)
  return (
    <>
      <View style={{ width: 26, height: 26, borderRadius: 8, backgroundColor: c.icon, alignItems: "center", justifyContent: "center" }}><Icon name="file" size={15} sw={1.5} color={c.on.sub} /></View>
      <View style={{ flexShrink: 1, minWidth: 0 }}>
        <Text numberOfLines={1} selectable={false} style={cjk(500, wide ? 12.5 : 13, { color: c.on.ink, lineHeight: 17 })}>{file.name}</Text>
        <Text numberOfLines={1} selectable={false} style={inter(400, 11, { color: c.sub, lineHeight: 14 })}>{fileLine(file)}</Text>
      </View>
      {right}
    </>
  )
}
const chipBox = (wide: boolean, x: boolean) => ({ flexDirection: "row", alignItems: "center", gap: 9, height: wide ? 40 : 44, paddingLeft: 10, paddingRight: x ? 8 : 14, borderRadius: 14, maxWidth: "100%" }) as const

/** a file in a note: a tap opens it (lib/openFile: a PDF in Orbit's viewer, else a new tab / a download). The address is asked for with the note's
 *  pictures and kept fresh, so on the web the chip is a real link */
export function FileLink({ file, tone, inert }: { file: NoteFile; tone?: Tone; inert?: boolean }) {
  const { t } = useT()
  const toast = useToast()
  const { phone } = useDims()
  const c = useChip(tone)
  const got = useFileLink(file, "full", { fresh: true, off: !web || inert })
  const box = [chipBox(!phone, false), c.box, { alignSelf: "flex-start" } as const]
  if (inert) return <View style={box}><ChipBody file={file} tone={tone} wide={!phone} /></View>
  const open = () => openFile(file, toast, t.files)
  // web, the address is here: a link the browser opens itself (middle click and "save link as" work too); a plain
  // click on a PDF opens it inside Orbit instead (lib/openFile)
  const href = web && got.url ? { href: got.url, hrefAttrs: { target: "_blank", rel: "noopener noreferrer", download: file.name }, onPress: (e: any) => pdfClick(file, e) } : { onPress: open }
  return (
    <Pressable {...SOLID} {...data("file", file.id)} {...(href as object)} accessibilityRole={web && got.url ? "link" : "button"} accessibilityLabel={t.files.open(file.name)}
      style={({ pressed }) => [...box, { opacity: pressed ? 0.6 : 1 }, web && ({ textDecorationLine: "none", cursor: "pointer" } as object), NO_RING]}>
      <ChipBody file={file} tone={tone} wide={!phone} />
    </Pressable>
  )
}

/** a note's files, under its words: `top` = the space above them (none when the note has no words) */
export const NoteFiles = memo(function NoteFiles({ note, tone, inert, top = 8 }: { note: Note; tone?: Tone; /** select mode: a tap selects the note */ inert?: boolean; top?: number }) {
  const { t, lang } = useT()
  const { phone } = useDims()
  const c = useChip(tone)
  const { pictures, others } = useMemo(() => splitFiles(note.files), [note.files])
  if (!pictures.length && !others.length) return null
  const side = phone ? SQUARE.phone : SQUARE.wide
  const { shown, more } = squares(pictures.length)
  const show = (i: number) => openViewer({ files: pictures, index: i, caption: [fallbackTitle([{ ...note, files: undefined }]), dates.dayBar(lang, shownAt(note), false)].filter((x) => x && x !== "Untitled").join(" · ") })
  // a square is `side` wide and never wider than a third of the note's column (a narrow phone, a chat bubble): it
  // shrinks with it and stays square. Its size never depends on the picture
  const square = { width: side, flexShrink: 1, aspectRatio: 1, borderRadius: 12, overflow: "hidden", backgroundColor: c.hold } as const
  return (
    <View {...data("files", note.id)} style={{ marginTop: top, gap: 8 }}>
      {pictures.length > 0 && (
        <View style={{ flexDirection: "row", gap: GAP }}>
          {pictures.slice(0, shown).map((f, i) => {
            const last = more > 0 && i === shown - 1
            const inside = (
              <>
                <Picture file={f} variant={inSquare(f)} />
                {last && (
                  <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(20,24,32,0.45)", alignItems: "center", justifyContent: "center" }]}>
                    <Text selectable={false} style={inter(500, phone ? 16 : 18, { color: "#FFFFFF" })}>+{more}</Text>
                  </View>
                )}
              </>
            )
            if (inert) return <View key={f.id} style={square}>{inside}</View>
            return (
              <Pressable key={f.id} {...SOLID} {...data("file", f.id)} onPress={() => show(i)} accessibilityRole="button" accessibilityLabel={last ? `${t.files.picture(f.name, i + 1, pictures.length)}, ${t.files.more(more)}` : t.files.picture(f.name, i + 1, pictures.length)}
                style={({ pressed }) => [square, { opacity: pressed ? 0.8 : 1 }, web && ({ cursor: "pointer" } as object), NO_RING]}>
                {inside}
              </Pressable>
            )
          })}
        </View>
      )}
      {others.map((f) => <FileLink key={f.id} file={f} tone={tone} inert={inert} />)}
    </View>
  )
})

// ---- waiting above the writing box ----
/** a file chosen for the note being written: going up, there, or not sent */
export type Waiting = {
  /** the file's id */
  key: string
  name: string
  type: string
  size: number
  state: "busy" | "ready" | "failed"
  /** how far it is, 0 to 1 */
  p: number
  /** a picture just chosen: shown from the device while it goes up */
  preview?: string
  /** what the note will keep, once it is there */
  file?: NoteFile
  picture: boolean
}

const X = 18
/** the chosen files in a row above the words: 56 px squares for pictures, a chip for anything else, each with an x.
 *  While one goes up it wears a ring; one that was not sent says so and a tap sends it again. `note` = a quiet line
 *  under them (files that stay on this device only) */
export function WaitingFiles({ items, onRemove, onRetry, tone, note }: { items: Waiting[]; onRemove: (key: string) => void; onRetry: (key: string) => void; tone?: Tone; note?: string }) {
  const { t, font } = useT()
  const c = useChip(tone)
  const { phone } = useDims()
  if (!items.length) return null
  const x = (w: Waiting, dark: boolean) => (
    <Pressable onPress={() => onRemove(w.key)} accessibilityRole="button" accessibilityLabel={t.files.remove(w.name)} hitSlop={dark ? 8 : 10} {...data("fileRemove", w.key)}
      style={({ pressed }) => [dark ? { position: "absolute", right: 4, top: 4, width: X, height: X, borderRadius: X / 2, backgroundColor: "rgba(20,24,32,0.6)", alignItems: "center", justifyContent: "center", zIndex: 2 } : { width: 22, height: 26, alignItems: "center", justifyContent: "center", marginLeft: -2 }, { opacity: pressed ? 0.5 : 1 }, NO_RING]}>
      <Icon name="close" size={dark ? 10 : 13} sw={dark ? 2.4 : 1.9} color={dark ? "#FFFFFF" : c.on.sub} />
    </Pressable>
  )
  const state = (w: Waiting) => (w.state === "busy" ? t.files.uploading(w.name) : w.state === "failed" ? t.files.retry(w.name) : w.name)
  return (
    <View {...data("waiting")} accessibilityLabel={t.files.names(items.length)} style={{ paddingBottom: 10 }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="always" style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8, alignItems: "center", paddingRight: 4 }}>
        {items.map((w) => {
          const veil = w.state !== "ready" && (
            <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(255,255,255,0.55)", alignItems: "center", justifyContent: "center" }]}>
              {w.state === "busy" ? <Ring p={w.p} /> : <Text selectable={false} style={inter(700, 18, { color: "#1C1F24" })}>!</Text>}
            </View>
          )
          if (w.picture) return (
            <View key={w.key} {...data("waitingItem", w.state)} style={{ width: 56, height: 56 }}>
              <Pressable disabled={w.state !== "failed"} onPress={() => onRetry(w.key)} accessibilityRole={w.state === "failed" ? "button" : "image"} accessibilityLabel={state(w)}
                style={[{ width: 56, height: 56, borderRadius: 12, overflow: "hidden", backgroundColor: c.hold }, NO_RING]}>
                <Picture file={{ id: w.key, name: w.name }} variant={w.file?.thumb ? "thumb" : "full"} src={w.preview} eager />
                {veil}
              </Pressable>
              {x(w, true)}
            </View>
          )
          return (
            <View key={w.key} {...data("waitingItem", w.state)} style={[chipBox(!phone, true), c.box, { maxWidth: 260 }]}>
              <Pressable disabled={w.state !== "failed"} onPress={() => onRetry(w.key)} accessibilityRole={w.state === "failed" ? "button" : "text"} accessibilityLabel={state(w)} style={[{ flexDirection: "row", alignItems: "center", gap: 9, flexShrink: 1 }, NO_RING]}>
                {w.state === "ready" ? <ChipBody file={w} tone={tone} wide={!phone} />
                  : (
                    <>
                      <View style={{ width: 26, height: 26, alignItems: "center", justifyContent: "center" }}>
                        {w.state === "busy" ? <Ring p={w.p} size={22} color={c.on.ink} track={alpha(c.on.ink, 0.18)} sw={2.2} /> : <Text selectable={false} style={inter(700, 16, { color: c.on.ink })}>!</Text>}
                      </View>
                      <View style={{ flexShrink: 1, minWidth: 0 }}>
                        <Text numberOfLines={1} selectable={false} style={cjk(500, phone ? 13 : 12.5, { color: c.on.ink, lineHeight: 17 })}>{w.name}</Text>
                        <Text numberOfLines={1} selectable={false} style={inter(400, 11, { color: c.sub, lineHeight: 14 })}>{fileLine(w)}</Text>
                      </View>
                    </>
                  )}
              </Pressable>
              {x(w, false)}
            </View>
          )
        })}
      </ScrollView>
      {!!note && <Text style={font(400, 11.5, { color: c.on.sub, marginTop: 7 })}>{note}</Text>}
    </View>
  )
}
