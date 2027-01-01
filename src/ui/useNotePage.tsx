/** what a page of notes can do with them (the Timeline, and a chat of the Chats look): edit in the writing box, delete, the
 *  options (the strip or the phones' sheet), select mode, "Select text", "Date & repeat", undo and redo with the keys, and
 *  the one lasting set of handlers its rows are drawn with. The page brings its notes, its draft and its files, and says
 *  what is its own: where an undone change leads, whether a changed note stays on the page, what a trace opens. */
import * as Clipboard from "expo-clipboard"
import { useEffect, useMemo, useRef, useState } from "react"
import { AccessibilityInfo, Keyboard, Platform, type ViewInstance } from "react-native"
import { dates } from "../lib/i18n"
import { useT } from "../lib/lang"
import { nextStatus, shownAt, toggleGroup, type Note, type NoteFile, type Status, type Trace } from "../lib/notes"
import { prefs } from "../lib/prefs"
import { rememberCopy, unmark } from "../lib/rawHash"
import { toggleCheck } from "../lib/rich"
import { useStore } from "../lib/store"
import { asSheet, staysPut, stripTop, type Place } from "../lib/tray"
import { useTrayOpen } from "../lib/trayPref"
import { useAddToNote, type Attachments } from "./Attach"
import { useDims } from "./compact"
import type { RowHandlers } from "./DayViews"
import type { Draft } from "./Draft"
import { NoteSheet } from "./NoteSheet"
import { TRAY_GAP, TRAY_H, TRAY_MS } from "./NoteTray"
import { PlanSheet } from "./PlanSheet"
import { TextPage } from "./TextPage"
import { useToast } from "./Toast"

const web = Platform.OS === "web"

type Options = {
  /** the page's live notes (the note whose options or plan are open is looked up here) */
  all: Note[]
  /** the tags used last first */
  recent: string[]
  draft: Draft
  att: Attachments
  searching: boolean
  /** the rows on the page can be swiped */
  swipes: boolean
  /** is a note, once changed, still one of the notes shown? */
  stays: (n: Note) => boolean
  /** a change was undone or done again: the notes it was about */
  onStep?: (notes: Note[]) => void
  /** the note's options are about to close */
  onTrayShut?: () => void
  onTrace?: (x: Trace) => void
  flash?: RowHandlers["flash"]
  onFlashRow?: (row: ViewInstance | null) => void
}

export type NotePage = ReturnType<typeof useNotePage>
export function useNotePage(opts: Options) {
  const { all, recent, draft, att, searching, swipes, flash } = opts
  const o = useRef(opts)
  o.current = opts
  const s = useStore()
  const toast = useToast()
  const { t, lang } = useT()
  const { phone } = useDims()
  const sheet = asSheet(phone, Platform.OS) // a note's options: a sheet from the bottom, not the strip over the notes
  const [editing, setEditing] = useState<Note | null>(null)
  const addTo = useAddToNote() // "Add file" on a note that is there already
  // the note whose options are open (wide screens: a popup above the writing box, or right above the note it would cover
  // there; phones and the apps: a sheet from the bottom), and the place (lib/tray) where the note is drawn
  const [picked, setPicked] = useState<{ place: Place; id: string } | null>(null)
  const [popTop, setPopTop] = useState<number | null>(null)
  const [textOf, setTextOf] = useState<Note | null>(null) // "Select text": this note's words on a page of their own
  const [planning, setPlanning] = useState<string | null>(null) // "Date & repeat": the note whose sheet is open
  const tray = picked?.place.key ?? null
  const press = useTrayOpen() === "press" // they open with a long press on an empty part of the note, not a swipe left
  const [selected, setSelected] = useState<string[] | null>(null) // select mode (bulk delete): null = off
  // Esc ends select mode on the web
  useEffect(() => {
    if (Platform.OS !== "web" || !selected) return
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setSelected(null)
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [selected != null]) // eslint-disable-line react-hooks/exhaustive-deps

  /** the note being edited is saved with these words */
  const saveEdit = (body: string, files: NoteFile[], more: { status?: Status; star?: boolean }) => {
    if (!editing) return
    const undo = s.edit(editing.id, body, files, more) // a status / Important picked with "/" (EV0-132)
    att.restore()
    setEditing(null)
    draft.set("")
    prefs.get("draftBeforeEdit").then((d) => { draft.set(d ?? ""); prefs.set("draftBeforeEdit", null) })
    toast(t.noteEdited, undo)
  }
  const startEdit = (n: Note) => {
    setTray(null)
    prefs.set("draftBeforeEdit", draft.get() || null)
    setEditing(n)
    draft.set(n.body)
    att.load(n.files ?? []) // its files wait above the words, each with its x
  }
  const cancelEdit = () => {
    setEditing(null)
    att.restore()
    prefs.get("draftBeforeEdit").then((d) => { draft.set(d ?? ""); prefs.set("draftBeforeEdit", null) })
  }
  const del = (n: Note) => {
    setTray(null)
    const undo = s.remove(n.id)
    toast(t.noteDeleted, undo)
  }
  /** one step back through every change (or forward again); the page goes where it happened (onStep) */
  const back = (redo = false) => {
    const done = (redo ? s.redo : s.undo)?.()
    if (!done) return
    setTray(null)
    if (editing && done.notes.some((n) => n.id === editing.id)) cancelEdit()
    o.current.onStep?.(done.notes)
    toast((redo ? t.redid : t.undid)(done.what), () => stepBack.current(!redo), redo ? t.undo : t.redo)
  }
  const stepBack = useRef(back)
  stepBack.current = back
  // web: Cmd/Ctrl+Z and Shift with it (or Ctrl+Y), except where there are words to undo
  const canStep = !searching && !selected
  useEffect(() => {
    if (!web || !canStep) return
    const key = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase(), el = document.activeElement as HTMLInputElement | null
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.isComposing || (k !== "z" && k !== "y") || (k === "y" && e.metaKey)) return
      if (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && el.value) return
      if (document.querySelector("[aria-modal=true]")) return
      e.preventDefault()
      stepBack.current(k === "y" || e.shiftKey)
    }
    window.addEventListener("keydown", key)
    return () => window.removeEventListener("keydown", key)
  }, [canStep])
  const startSelect = (n: Note) => {
    setTray(null)
    Keyboard.dismiss()
    setTimeout(() => setSelected([n.id]), TRAY_MS) // the tray closes first: select mode draws the rows anew
  }
  const delSelected = () => {
    if (!selected?.length) return
    const undo = s.removeMany(selected)
    toast(t.deletedN(selected.length), undo)
    setSelected(null)
  }
  const selSet = useMemo(() => (selected ? new Set(selected) : null), [selected])

  // ---- a note's options: the strip above the writing box, or the phones' sheet ----
  const area = useRef<ViewInstance>(null)
  const setTray = (place: Place | null, note?: Note, row?: ViewInstance | null) => {
    if ((place?.key ?? null) === tray) return
    if (place && note) {
      Keyboard.dismiss()
      // a popup: the list stays as it is. Where the popup would cover its own note, it stands right above the note
      const show = (top: number | null) => { setPopTop(top); setPicked({ place, id: note.id }) }
      const a = area.current
      if (!row || !a || sheet) return show(null)
      let shown = false
      const once = (top: number | null) => { if (!shown) { shown = true; show(top) } }
      row.measureInWindow((_x, y, _w, h) => a.measureInWindow((_ax, ay, _aw, ah) => once(stripTop(y - ay, y + h - ay, ah, TRAY_H, TRAY_GAP))))
      setTimeout(() => once(null), 120) // never measured: its usual place
    } else {
      o.current.onTrayShut?.()
      setPicked(null)
    }
  }
  useEffect(() => { if (web) document.documentElement.toggleAttribute("data-press", press) }, [press])
  const pickedNote = useMemo(() => (picked ? all.find((n) => n.id === picked.id) ?? null : null), [all, picked])
  useEffect(() => { if (picked && !pickedNote) setPicked(null) }, [picked, pickedNote]) // the note is gone (deleted elsewhere)
  const pickedAt = useMemo(() => (picked && pickedNote ? { note: pickedNote, place: picked.place } : null), [picked, pickedNote])
  // the strip: a tap anywhere else closes it (a scroll does not), so does Esc. (The sheet has both of its own.)
  useEffect(() => {
    if (!web || !tray || sheet) return
    const click = (e: MouseEvent) => { if (!(e.target as Element | null)?.closest?.("[data-tray]")) act.current.setTray(null) }
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && !e.isComposing) act.current.setTray(null) }
    document.addEventListener("click", click, true)
    window.addEventListener("keydown", key)
    return () => { document.removeEventListener("click", click, true); window.removeEventListener("keydown", key) }
  }, [tray, sheet])
  // web: a mouse drag selects text, so the notes' swipe never hears of the mouse (a finger or pen still swipes)
  useEffect(() => {
    const el = area.current as unknown as HTMLElement | null
    if (!web || !el?.addEventListener || !swipes) return
    const f = (e: PointerEvent) => { if (e.pointerType === "mouse") e.stopPropagation() }
    el.addEventListener("pointerdown", f, true)
    return () => el.removeEventListener("pointerdown", f, true)
  }, [swipes, searching])
  const [reader, setReader] = useState(false)
  useEffect(() => {
    if (web) return
    AccessibilityInfo.isScreenReaderEnabled().then(setReader)
    const sub = AccessibilityInfo.addEventListener("screenReaderChanged", setReader)
    return () => sub.remove()
  }, [])

  /** a repeating note set to Done has its next one made with it: say when that is (Undo takes both back) */
  const setStatus = (n: Note, status: Note["status"]) => {
    const next = s.setStatus(n.id, status)
    if (next) toast(t.plan.nextOn(dates.dayBar(lang, shownAt(next), false)), () => stepBack.current())
  }
  const handlers: RowHandlers = {
    lastAdded: s.lastAdded,
    selected: selSet,
    tray, reader, press, recent,
    setTray,
    onToggle: (n) => setSelected((x) => (x ? toggleGroup(x, [n.id]) : x)),
    onToggleSession: (ss) => setSelected((x) => (x ? toggleGroup(x, ss.notes.map((n) => n.id)) : x)),
    onStatus: (n) => setStatus(n, nextStatus(n.status)),
    onDone: (n) => setStatus(n, n.status === "done" ? undefined : "done"),
    onCheck: (n, line) => s.edit(n.id, toggleCheck(n.body, line)),
    onChange: (before, after, place) => {
      const write = () => { if (after.body !== before.body) s.edit(before.id, after.body); else setStatus(before, after.status) }
      if (staysPut(before, after, place, []) && o.current.stays(after)) return write()
      setTray(null) // the note moves away (to the finished ones, another tag, out of the filter): close first
      setTimeout(write, TRAY_MS)
    },
    onMove: (n) => {
      setTray(null) // the note leaves this day (its trace stays): close first
      setTimeout(() => toast(t.movedToToday, s.moveToToday(n.id)), TRAY_MS)
    },
    onTrace: (x) => o.current.onTrace?.(x),
    onEdit: startEdit, onDelete: del, onSelect: startSelect,
    onAttach: (n) => { setTray(null); addTo(n) },
    onText: (n) => { setTray(null); setTextOf(n) },
    onPlan: (n) => { setTray(null); setPlanning(n.id) },
    onStar: (n) => s.setStar(n.id, !n.star),
    onCopy: (n) => { setTray(null); rememberCopy(n.body); Clipboard.setStringAsync(unmark(n.body)); toast(t.copied) },
    flash,
    onFlashRow: (row) => o.current.onFlashRow?.(row),
  }
  // the rows get one lasting set of handlers, so typing in the composer does not draw every note again
  const act = useRef(handlers)
  act.current = handlers
  const h = useMemo(() => {
    const out: any = {}
    for (const k of Object.keys(act.current) as (keyof RowHandlers)[]) out[k] = typeof act.current[k] === "function" ? (...a: unknown[]) => (act.current[k] as any)(...a) : act.current[k]
    return out as RowHandlers
  }, [s.lastAdded, selSet, tray, reader, press, recent, flash])

  return {
    sheet, tray, press, h, area, setStatus,
    editing, startEdit, cancelEdit, saveEdit, del, back,
    pickedAt, popTop, setTray, dropTray: () => setPicked(null),
    textOf, setTextOf, planning, setPlanning,
    selected, setSelected, delSelected,
  }
}

/** the sheets a note's options lead to: its text, the options themselves on phones, "Date & repeat" (`notes`: the dots
 *  in its small calendar) */
export function NoteSheets({ page: p, all, notes, today }: { page: NotePage; all: Note[]; notes: Note[]; today: number }) {
  const s = useStore()
  const toast = useToast()
  const { t, lang } = useT()
  const planNote = useMemo(() => (p.planning ? all.find((n) => n.id === p.planning) ?? null : null), [all, p.planning])
  return (
    <>
      <TextPage note={p.textOf} onClose={() => p.setTextOf(null)} />
      {p.sheet && <NoteSheet at={p.pickedAt} h={p.h} onClose={() => p.setTray(null)} />}
      {/* saving it says where the note stands now */}
      <PlanSheet note={planNote} today={today} notes={notes} onClose={() => p.setPlanning(null)}
        onSave={(n, x) => { p.setPlanning(null); toast(t.plan.setFor(dates.dayBar(lang, x.day, false)), s.setPlan(n.id, x)) }}
        onRemove={(n) => { p.setPlanning(null); toast(t.plan.removed, s.setPlan(n.id, null)) }} />
    </>
  )
}
