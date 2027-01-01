/** the writing box's words: kept outside React state while they are typed, and on the device for the next time */
import { useEffect, useRef, useState, useSyncExternalStore, type ComponentProps } from "react"
import { AppState, Platform } from "react-native"
import { prefs } from "../lib/prefs"
import { Composer } from "./Composer"

const web = Platform.OS === "web"

export type Draft = { get: () => string; set: (s: string) => void; subscribe: (f: () => void) => () => void }
/** the writing box's words, held outside React state: the page reads them when it sends, only LiveComposer draws them */
export function useDraft(): Draft {
  const [d] = useState<Draft>(() => {
    let text = ""
    const subs = new Set<() => void>()
    return {
      get: () => text,
      set: (s) => { if (s === text) return; text = s; subs.forEach((f) => f()) },
      subscribe: (f) => { subs.add(f); return () => { subs.delete(f) } },
    }
  })
  return d
}

/** the writing box with its words. They are saved a moment after the last letter, not on every letter (a storage write
 *  per key slowed typing on the phones); what is still waiting is written at once when the app goes to the background,
 *  the page closes or the box goes (EV0-111) */
export function LiveComposer({ draft, slot = "draft", ...rest }: { draft: Draft; /** where its words are kept (a chat has its own, EV0-142) */ slot?: string } & Omit<ComponentProps<typeof Composer>, "value" | "onChange">) {
  const value = useSyncExternalStore(draft.subscribe, draft.get, draft.get)
  const unsaved = useRef<string | null | undefined>(undefined)
  const flush = useRef(() => { if (unsaved.current !== undefined) prefs.set(slot, unsaved.current); unsaved.current = undefined }).current
  const was = useRef(value)
  useEffect(() => {
    if (rest.editing) return flush() // editing a note: the draft it set aside stays as it was
    if (value === was.current) return // nothing typed since the box came (the saved draft may still be on its way)
    was.current = value
    unsaved.current = value || null
    const t = setTimeout(flush, 400)
    return () => clearTimeout(t)
  }, [value, rest.editing, flush])
  useEffect(() => {
    const sub = AppState.addEventListener("change", (st) => { if (st !== "active") flush() })
    if (web) window.addEventListener("pagehide", flush)
    return () => { sub.remove(); if (web) window.removeEventListener("pagehide", flush); flush() }
  }, [flush])
  return <Composer value={value} onChange={draft.set} {...rest} />
}
