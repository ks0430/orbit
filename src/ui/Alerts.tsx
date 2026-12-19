/** The reminders' glue, always there while the app runs (app/_layout): it keeps the device's notifications in step with
 *  the notes (lib/notify: what lib/alerts says is still to ring, set again a moment after the notes change), and does
 *  what a notification's button asks once the notes are loaded: Done (a repeating one makes its next one, as in the
 *  app), Tomorrow (the same time the next day), Open (that note's day, in Day: ui/index listens with useAlertOpen). */
import { useEffect, useRef, useState } from "react"
import { AppState, Platform } from "react-native"
import { ringsKey, upcoming } from "../lib/alerts"
import { dates } from "../lib/i18n"
import { useT } from "../lib/lang"
import { dismiss, onResponse, schedule, type Response } from "../lib/notify"
import { parseDayKey, shownAt } from "../lib/notes"
import { useStore } from "../lib/store"
import { useToast } from "./Toast"

// ---- Open: a note's day, for the timeline. One asked for before the timeline is there waits for it ----
type Open = (id: string, day: number) => void
let opener: Open | null = null
let waiting: [string, number] | null = null
/** the timeline opens the day of a note a notification asked for */
export function useAlertOpen(f: Open) {
  const ref = useRef(f)
  ref.current = f
  useEffect(() => {
    const me: Open = (id, day) => ref.current(id, day)
    opener = me
    if (waiting) { const [id, day] = waiting; waiting = null; me(id, day) }
    return () => { if (opener === me) opener = null }
  }, [])
}
const open = (id: string, day: number) => { if (opener) opener(id, day); else waiting = [id, day] }

/** web: an alert that rang while the tab slept still shows this long after */
const LATE = 10 * 60_000

export function Alerts() {
  const s = useStore()
  const { t, lang } = useT()
  const toast = useToast()
  const on = s.mode === "account" || s.mode === "local" || s.mode === "demo"

  // ---- keep the notifications in step ----
  const [tick, setTick] = useState(0)
  useEffect(() => {
    const iv = setInterval(() => setTick((x) => x + 1), 5 * 60_000) // what has rung leaves the list
    const sub = AppState.addEventListener("change", (st) => st === "active" && setTick((x) => x + 1))
    return () => { clearInterval(iv); sub.remove() }
  }, [])
  useEffect(() => {
    if (s.mode === "signed-out") { schedule([], ringsKey([], lang), lang); return } // signed out: nothing rings any more
    if (!on) return
    const id = setTimeout(() => {
      const now = Date.now(), rings = upcoming(s.notes, Platform.OS === "web" ? now - LATE : now)
      schedule(rings, ringsKey(rings, lang), lang)
    }, 1500)
    return () => clearTimeout(id)
  }, [on, s.mode, s.notes, lang, tick])

  // ---- the buttons ----
  const pending = useRef<Response[]>([])
  const [got, setGot] = useState(0)
  useEffect(() => onResponse((r) => { pending.current.push(r); setGot((x) => x + 1) }), [])
  const act = useRef({ s, t, lang, toast })
  act.current = { s, t, lang, toast }
  useEffect(() => {
    if (!on || !pending.current.length) return
    const list = pending.current
    pending.current = []
    for (const r of list) {
      const { s, t, lang, toast } = act.current
      const n = s.notes.find((x) => x.id === r.data.id && !x.deleted)
      const day = n ? shownAt(n) : parseDayKey(r.data.day)
      dismiss(r.id)
      if (r.action === "done" && n) {
        if (n.status === "done") continue
        const next = s.setStatus(n.id, "done")
        toast(next ? t.plan.nextOn(dates.dayBar(lang, shownAt(next), false)) : t.done)
      } else if (r.action === "later" && n) {
        toast(t.alert.movedTomorrow, s.toTomorrow(n.id))
      } else if (day != null) open(r.data.id, day)
    }
  }, [on, got, s.notes]) // eslint-disable-line react-hooks/exhaustive-deps
  return null
}
