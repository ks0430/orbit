import { describe, expect, it } from "vitest"
import { EMPTY, MAX_STEPS, move, record, same, what, type Change, type Data, type History } from "./history"
import type { Note } from "./notes"

const note = (body: string, more: Partial<Note> = {}): Note => ({ id: "a", body, created: 1, updated: 1, ...more })
const ch = (before: Note | undefined, after: Note): Change => ({ kind: "note", id: after.id, before, after })

/** a tiny store */
function store() {
  const rows: Record<string, Data> = {}
  let h: History = EMPTY, n = 0
  const go = (dir: "undo" | "redo", id?: number) => {
    const m = move(h, dir, (_k, x) => rows[x], 99, id)
    if (!m) return null
    h = m.history
    for (const r of m.rows) rows[r.id] = r.data
    return what(m.step)
  }
  return {
    rows, go, get h() { return h },
    put: (...after: Note[]) => { const s = { id: ++n, changes: after.map((x) => ch(rows[x.id] as Note | undefined, x)) }; for (const x of after) rows[x.id] = x; h = record(h, s); return n },
  }
}

describe("undo and redo", () => {
  it("steps back through every change, and forward again", () => {
    const s = store()
    s.put(note("one"))
    s.put(note("two"))
    s.put(note("two", { status: "done" }))
    s.put(note("two", { status: "done", deleted: true }))
    expect(s.go("undo")).toBe("delete")
    expect(s.rows.a).toMatchObject({ body: "two", status: "done", updated: 99 })
    expect(s.rows.a.deleted).toBeUndefined()
    expect(s.go("undo")).toBe("status")
    expect((s.rows.a as Note).status).toBeUndefined()
    expect(s.go("undo")).toBe("edit")
    expect((s.rows.a as Note).body).toBe("one")
    expect(s.go("undo")).toBe("add")
    expect(s.rows.a.deleted).toBe(true)
    expect(s.go("undo")).toBeNull()
    expect([1, 2, 3, 4].map(() => s.go("redo"))).toEqual(["add", "edit", "status", "delete"])
    expect(s.rows.a.deleted).toBe(true)
    expect(s.go("redo")).toBeNull()
  })
  it("a new change ends redo; a change of nothing is no step", () => {
    const s = store()
    s.put(note("one")); s.put(note("two")); s.go("undo")
    s.put(note("one", { updated: 5 }))
    expect(s.h.future).toHaveLength(1)
    s.put(note("three"))
    expect(s.h.future).toHaveLength(0)
  })
  it("many notes are one step", () => {
    const s = store()
    s.put(note("a"), note("b", { id: "b" }))
    s.put(note("a", { deleted: true }), note("b", { id: "b", deleted: true }))
    s.go("undo")
    expect([s.rows.a.deleted, s.rows.b.deleted]).toEqual([undefined, undefined])
  })
  it("leaves alone what another device has changed since, and takes the step before", () => {
    const s = store()
    s.put(note("b", { id: "b" })); s.put(note("one")); s.put(note("two"))
    s.rows.a = note("from the phone")
    expect(s.go("undo")).toBe("add")
    expect((s.rows.a as Note).body).toBe("from the phone")
    expect(s.rows.b.deleted).toBe(true)
  })
  it("the Undo of a message undoes its own step, even with later ones after it", () => {
    const s = store()
    s.put(note("a"))
    const del = s.put(note("a", { deleted: true }))
    s.put(note("b", { id: "b" }))
    expect(s.go("undo", del)).toBe("delete")
    expect(s.rows.a.deleted).toBeUndefined()
    expect(s.go("undo", del)).toBeNull()
    expect(s.go("undo")).toBe("add")
    expect(s.rows.b.deleted).toBe(true)
  })
  it("keeps the last steps only", () => {
    const s = store()
    for (let i = 0; i < MAX_STEPS + 5; i++) s.put(note(`n${i}`))
    expect(s.h.past).toHaveLength(MAX_STEPS)
  })
  it("compares content, not times", () => {
    expect(same(note("a"), note("a", { updated: 7, deleted: false }))).toBe(true)
    expect(same(undefined, note("a", { deleted: true }))).toBe(true)
    expect(same(note("a"), note("a", { status: "todo" }))).toBe(false)
  })
})

describe("moving a note is a step too", () => {
  const moved = (n: Note, at: number): Note => ({ ...n, at, log: [...(n.log ?? []), { t: at, k: "move", from: n.at ?? n.created }], updated: at })
  it("a move changes neither words nor status, and is still a change", () => {
    const a = note("call the bank", { status: "todo" }), b = moved(a, 500)
    expect(same(a, b)).toBe(false)
    expect(same(b, { ...b, updated: 900 })).toBe(true)
    expect(same(b, moved(b, 500))).toBe(false) // the same place, one more line in the log
    expect(same(a, { ...a, log: [] })).toBe(true) // an empty log is no log
  })
  it("undo puts the note back on its day, redo moves it again: one step each", () => {
    const s = store()
    const a = note("call the bank", { status: "todo" })
    s.put(a)
    s.put(moved(a, 500))
    expect(s.h.past).toHaveLength(2)
    expect(s.go("undo")).toBe("move")
    expect((s.rows.a as Note).at).toBeUndefined()
    expect((s.rows.a as Note).log).toBeUndefined()
    expect(s.rows.a).toMatchObject({ body: "call the bank", status: "todo", updated: 99 })
    expect(s.go("redo")).toBe("move")
    expect(s.rows.a).toMatchObject({ at: 500, log: [{ t: 500, k: "move", from: 1 }] })
    expect(s.go("undo")).toBe("move")
    expect(s.go("undo")).toBe("add")
  })
})
