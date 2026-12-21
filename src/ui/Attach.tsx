/** Attaching files to a note (web; the apps only show them, lib/fileIO): the files chosen for the note being written
 *  (useAttachments: they go up at once and wait above the words), the phones' sheet behind the paperclip (Photos · Take
 *  a photo · File), a picture pasted into the writing box, files dropped on the page, and "Add file" for a note that is
 *  there already (useAddToNote). The limits and their words are here too: 25 MB a file, 10 files a note. */
import { useCallback, useEffect, useRef, useState } from "react"
import { Platform, Text, View } from "react-native"
import { admit, FILES_MAX, fileId, isPicture, pastedName, safeName, typeOf, type NoteFile } from "../lib/files"
import { attach, CAN_ATTACH, dropPreview, FileError, pick, previewOf, shrinks, type Chosen, type FileFault, type PickKind } from "../lib/fileIO"
import { hasFileStore } from "../lib/fileLinks"
import { useT } from "../lib/lang"
import type { Note } from "../lib/notes"
import { useStore } from "../lib/store"
import { alpha, sheetTone } from "../lib/themes"
import type { Waiting } from "./Files"
import { Icon, type IconName } from "./Icon"
import { Row, Sheet } from "./Sheet"
import { OnTone, useTheme } from "./ThemeProvider"
import { useToast } from "./Toast"

const web = Platform.OS === "web"
/** apps: ms between the sheet closing and the chooser opening, so iOS has taken the sheet away first */
const PICK_AFTER = 450
const offline = () => web && typeof navigator !== "undefined" && navigator.onLine === false

type Item = Waiting & { src?: Chosen; fault?: FileFault }
export type Attachments = ReturnType<typeof useAttachments>

/** the files chosen for one note. Each goes up as soon as it is chosen; the note takes those that have arrived.
 *  `tap` = there is something to tap to try a failed one again (the waiting row) */
export function useAttachments(tap = true) {
  const { t } = useT()
  const toast = useToast()
  const [items, setItems] = useState<Item[]>([])
  const live = useRef(items)
  const stops = useRef(new Map<string, AbortController>())
  const stash = useRef<Item[] | null>(null)
  const set = useCallback((f: (x: Item[]) => Item[]) => { live.current = f(live.current); setItems(live.current) }, [])
  const patch = useCallback((key: string, p: Partial<Item>) => set((x) => x.map((i) => (i.key === key ? { ...i, ...p } : i))), [set])
  const say = useRef({ t, toast })
  say.current = { t, toast }

  const run = useCallback((key: string, src: Chosen) => {
    const stop = new AbortController()
    stops.current.set(key, stop)
    attach(src, key, (p) => patch(key, { p }), stop.signal)
      .then((file) => patch(key, { state: "ready", p: 1, file, name: file.name, size: file.size, type: file.type, picture: isPicture(file) }))
      .catch((e) => {
        if (e?.name === "AbortError") return
        const fault: FileFault = e instanceof FileError ? e.fault : "failed"
        const { t, toast } = say.current, name = safeName(src.name)
        if (fault === "tooBig") { // only known once a picture was made smaller: it never joins the note
          set((x) => x.filter((i) => { if (i.key === key) dropPreview(i.preview); return i.key !== key }))
          return toast(t.files.tooBig(name))
        }
        patch(key, { state: "failed", fault })
        toast(fault === "offline" ? t.files.offline : fault === "auth" ? t.files.signIn : fault === "setup" ? t.files.notSetUp : tap ? t.files.failed(name) : t.files.failedPlain(name))
      })
      .finally(() => { if (stops.current.get(key) === stop) stops.current.delete(key) })
  }, [patch, set, tap])

  /** the chosen files join the note (`have` = files it has apart from the ones waiting here). Returns how many did */
  const add = useCallback((chosen: Chosen[], have = 0): number => {
    const { t, toast } = say.current
    if (!chosen.length) return 0
    if (hasFileStore() && offline()) { toast(t.files.offline); return 0 }
    const { ok, tooBig, tooMany } = admit(have + live.current.length, chosen, shrinks)
    if (tooBig.length) toast(tooBig.length === 1 ? t.files.tooBig(safeName(tooBig[0])) : t.files.tooBigN(tooBig.length))
    else if (tooMany) toast(t.files.tooMany)
    const fresh = ok.map((src): Item => {
      const type = typeOf(src.name, src.type)
      return { key: fileId(), name: safeName(src.name), type, size: src.size, state: "busy", p: 0, preview: previewOf(src), picture: isPicture({ type }), src }
    })
    if (!fresh.length) return 0
    set((x) => [...x, ...fresh])
    for (const i of fresh) run(i.key, i.src!)
    return fresh.length
  }, [run, set])

  const stopAll = (list: Item[]) => { for (const i of list) { stops.current.get(i.key)?.abort(); dropPreview(i.preview) } }
  const remove = useCallback((key: string) => {
    stops.current.get(key)?.abort()
    set((x) => x.filter((i) => { if (i.key === key) dropPreview(i.preview); return i.key !== key }))
  }, [set])
  const retry = useCallback((key: string) => {
    const i = live.current.find((x) => x.key === key)
    if (!i?.src || i.state !== "failed") return
    if (hasFileStore() && offline()) return say.current.toast(say.current.t.files.offline)
    patch(key, { state: "busy", p: 0, fault: undefined })
    run(key, i.src)
  }, [patch, run])
  /** a note opened to edit: its files wait here, each with its x; what was waiting before is put aside */
  const load = useCallback((files: NoteFile[]) => {
    stash.current ??= live.current
    set(() => files.map((f): Item => ({ key: f.id, name: f.name, type: f.type, size: f.size, state: "ready", p: 1, file: f, picture: isPicture(f) })))
  }, [set])
  /** the edit is over: what was waiting before it is back */
  const restore = useCallback(() => {
    const back = stash.current ?? []
    stash.current = null
    set((x) => { stopAll(x.filter((i) => !back.includes(i))); return back })
  }, [set]) // eslint-disable-line react-hooks/exhaustive-deps
  const clear = useCallback(() => set((x) => { stopAll(x); return [] }), [set]) // eslint-disable-line react-hooks/exhaustive-deps
  /** the files that are there, as the note keeps them */
  const files = useCallback((): NoteFile[] => live.current.flatMap((i) => (i.state === "ready" && i.file ? [i.file] : [])), [])
  useEffect(() => () => stopAll(live.current), []) // eslint-disable-line react-hooks/exhaustive-deps

  const busy = items.some((i) => i.state === "busy"), failed = items.some((i) => i.state === "failed")
  const p = busy ? items.filter((i) => i.state === "busy").reduce((a, i) => a + i.p, 0) / items.filter((i) => i.state === "busy").length : 1
  return { items: items as Waiting[], busy, failed, /** how far the ones still going up are, together */ p, add, remove, retry, load, restore, clear, files }
}

/** "Add file" on a note that is there already: the chooser opens, the files go up, and the note has them (one step to undo) */
export function useAddToNote(): (n: Note) => void {
  const s = useStore()
  const toast = useToast()
  const { t } = useT()
  const up = useAttachments(false)
  const target = useRef<string | null>(null)
  const notes = useRef(s.notes)
  notes.current = s.notes
  useEffect(() => {
    const id = target.current
    if (!id || !up.items.length || up.busy) return
    const ready = up.files()
    target.current = null
    up.clear()
    const n = notes.current.find((x) => x.id === id)
    if (!ready.length || !n || n.deleted) return // one that did not go up has said so itself
    toast(t.files.added(ready.length), s.edit(id, n.body, [...(n.files ?? []), ...ready].slice(0, FILES_MAX)))
  }, [up.items, up.busy]) // eslint-disable-line react-hooks/exhaustive-deps
  return useCallback((n: Note) => {
    if (!CAN_ATTACH) return
    if (hasFileStore() && offline()) return toast(t.files.offline)
    if ((n.files?.length ?? 0) >= FILES_MAX) return toast(t.files.tooMany)
    if (target.current && target.current !== n.id) return // one note at a time
    pick("file", (chosen) => {
      target.current = n.id
      const went = up.add(chosen, notes.current.find((x) => x.id === n.id)?.files?.length ?? 0)
      if (!went) target.current = null
    })
  }, [up.add, toast, t]) // eslint-disable-line react-hooks/exhaustive-deps
}

/** phones: the sheet behind the paperclip */
export function AttachSheet({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (kind: PickKind) => void }) {
  const page = useTheme()
  return <Sheet open={open} onClose={onClose}>{open && <OnTone tone={sheetTone(page)}><Lines onClose={onClose} onPick={onPick} /></OnTone>}</Sheet>
}
function Lines({ onClose, onPick }: { onClose: () => void; onPick: (kind: PickKind) => void }) {
  const { t, font } = useT()
  const th = useTheme()
  const rows: [PickKind, IconName, string, string?][] = [["photos", "image", t.files.photos, t.files.photosNote], ["camera", "camera", t.files.camera], ["file", "file", t.files.file, t.files.fileNote]]
  return (
    <View {...({ dataSet: { attachsheet: "1" } } as object)} accessibilityLabel={t.files.sheetTitle}>
      <Text style={font(500, 16, { color: th.ink, paddingBottom: 6 })}>{t.files.sheetTitle}</Text>
      {rows.map(([kind, icon, title, sub]) => (
        // web: the chooser must open inside the tap itself (a phone's browser lets nothing else open one). Apps: the
        // sheet goes first: a chooser opened over it went away with it on iOS, so nothing seemed to happen (EV0-113)
        <Row key={kind} height={56} onPress={() => { if (web) { onPick(kind); onClose() } else { onClose(); setTimeout(() => onPick(kind), PICK_AFTER) } }}
          left={<View style={{ width: 36 }}><Icon name={icon} size={20} sw={1.5} color={th.ink} /></View>}
          label={(
            <View {...({ dataSet: { attachRow: kind } } as object)} style={{ flexShrink: 1 }}>
              <Text numberOfLines={1} style={font(400, 15.5, { color: th.ink })}>{title}</Text>
              {!!sub && <Text numberOfLines={1} style={font(400, 12, { color: th.sub, marginTop: 1 })}>{sub}</Text>}
            </View>
          )} />
      ))}
    </View>
  )
}

/** web: a picture copied elsewhere and pasted into the writing box joins the note. Only when the clipboard holds no
 *  words: text copied from a spreadsheet or a document comes with a picture of itself, and that stays text */
export function usePasteFiles(on: boolean, add: (files: Chosen[]) => void) {
  const to = useRef(add)
  to.current = add
  useEffect(() => {
    if (!web || !on) return
    const paste = (e: ClipboardEvent) => {
      const d = e.clipboardData
      if (!d || !(e.target as Element | null)?.closest?.("[data-composer]")) return
      const files = Array.from(d.files ?? [])
      if (!files.length || d.getData("text/plain").trim()) return
      e.preventDefault()
      e.stopPropagation()
      // every browser calls a pasted picture "image.png"
      to.current(files.map((f, i) => (!f.name || /^image\.\w+$/.test(f.name) ? new File([f], pastedName(f.type || "image/png", Date.now() + i * 1000), { type: f.type || "image/png" }) : f)) as unknown as Chosen[])
    }
    document.addEventListener("paste", paste, true)
    return () => document.removeEventListener("paste", paste, true)
  }, [on])
}

/** web: files dragged over the page (true while they are) and dropped on it join the note */
export function useFileDrop(on: boolean, add: (files: Chosen[]) => void): boolean {
  const [over, setOver] = useState(false)
  const to = useRef(add)
  to.current = add
  useEffect(() => {
    if (!web || !on) return
    let depth = 0
    const files = (e: DragEvent) => !!e.dataTransfer && Array.from(e.dataTransfer.types ?? []).includes("Files")
    const enter = (e: DragEvent) => { if (files(e)) { depth++; setOver(true) } }
    const leave = (e: DragEvent) => { if (files(e) && --depth <= 0) { depth = 0; setOver(false) } }
    const move = (e: DragEvent) => { if (files(e)) { e.preventDefault(); e.dataTransfer!.dropEffect = "copy" } }
    const drop = (e: DragEvent) => {
      if (!files(e)) return
      e.preventDefault()
      e.stopPropagation()
      depth = 0
      setOver(false)
      if (document.querySelector("[aria-modal=true]")) return // a sheet or the viewer is up: nothing to drop on
      const got = Array.from(e.dataTransfer!.files ?? [])
      if (got.length) to.current(got as unknown as Chosen[])
    }
    window.addEventListener("dragenter", enter, true)
    window.addEventListener("dragleave", leave, true)
    window.addEventListener("dragover", move, true)
    window.addEventListener("drop", drop, true)
    return () => {
      window.removeEventListener("dragenter", enter, true)
      window.removeEventListener("dragleave", leave, true)
      window.removeEventListener("dragover", move, true)
      window.removeEventListener("drop", drop, true)
      setOver(false)
    }
  }, [on])
  return over
}

/** while files are dragged over the page: the page fades and says "Drop to attach" inside a dashed line */
export function DropVeil({ on }: { on: boolean }) {
  const th = useTheme()
  const { t, font } = useT()
  if (!on) return null
  return (
    <View pointerEvents="none" {...({ dataSet: { dropveil: "1" } } as object)} style={[{ position: "fixed", left: 0, top: 0, right: 0, bottom: 0, zIndex: 200, padding: 16, backgroundColor: alpha(th.page, 0.86) } as object]}>
      <View style={{ flex: 1, borderRadius: 26, borderWidth: 1.5, borderStyle: "dashed", borderColor: alpha(th.ink, 0.35), alignItems: "center", justifyContent: "center", gap: 10 }}>
        <Icon name="clip" size={24} sw={1.5} color={th.ink} />
        <Text style={font(500, 16, { color: th.ink })}>{t.files.drop}</Text>
      </View>
    </View>
  )
}
