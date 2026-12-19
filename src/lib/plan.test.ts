import { describe, expect, it } from "vitest"
import { monthOrder, notesByDay } from "./calendar"
import { demoNotes } from "./demo"
import { EMPTY, move, record, what, type Change, type Data, type History } from "./history"
import { STRINGS, dates } from "./i18n"
import { anyTime, dayKey, isMoved, moveToDay, sessions, shownAt, sortNotes, startOfDay, withStatus, type Note, type Repeat } from "./notes"
import {
  cleanRepeat, clock, comingUp, ghostRange, ghosts, important, isFreshNext, isPlanned, monthCounts, nextAt, nextId, onDay, openNotes, otherOf, otherRepeat,
  planAt, planOf, repeatFrom, repeatKind, seriesOf, spawnNext, starFirst, statusRows, upTo, withPlan, withStar, withoutPlan,
} from "./plan"

const at = (y: number, m: number, d: number, h = 0, min = 0) => new Date(y, m - 1, d, h, min).getTime()
const ymd = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` }
const hm = (t: number) => { const d = new Date(t); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}` }
const today = at(2026, 12, 15)
let seq = 0
const note = (more: Partial<Note> = {}): Note => ({ id: `n${++seq}`, body: "Water bill #bills", created: at(2026, 12, 15, 8, 50), updated: at(2026, 12, 15, 8, 50), ...more })
/** the dates a rule gives, one after the other */
const run = (from: number, r: Repeat, times: number, timed?: boolean) => {
  const out: string[] = []
  for (let t = from, i = 0; i < times; i++) { t = nextAt(t, r, timed); out.push(ymd(t)) }
  return out
}

describe("the next date of a repeat", () => {
  it("a day, a week, and every n of them", () => {
    expect(run(at(2026, 12, 30), { every: "day" }, 3)).toEqual(["2026-12-31", "2027-01-01", "2027-01-02"])
    expect(run(at(2026, 12, 22), { every: "week" }, 2)).toEqual(["2026-12-29", "2027-01-05"])
    expect(run(at(2026, 12, 22), { every: "week", n: 2 }, 2)).toEqual(["2027-01-05", "2027-01-19"])
    expect(run(at(2026, 12, 22), { every: "day", n: 10 }, 2)).toEqual(["2027-01-01", "2027-01-11"])
  })
  it("a month, a quarter, a year: the same day of the month", () => {
    expect(run(at(2026, 12, 28), { every: "month" }, 3)).toEqual(["2027-01-28", "2027-02-28", "2027-03-28"])
    expect(run(at(2026, 12, 22), { every: "quarter" }, 4)).toEqual(["2027-03-22", "2027-06-22", "2027-09-22", "2027-12-22"])
    expect(run(at(2026, 12, 22), { every: "year" }, 2)).toEqual(["2027-12-22", "2028-12-22"])
    expect(run(at(2026, 11, 15), { every: "month", n: 2 }, 2)).toEqual(["2027-01-15", "2027-03-15"])
    expect(run(at(2026, 11, 15), { every: "quarter", n: 2 }, 2)).toEqual(["2027-05-15", "2027-11-15"])
  })
  it("the end of a month: the last day where it is shorter, the 31st again after it", () => {
    const r = repeatFrom({ every: "month" }, at(2027, 1, 31))!
    expect(r).toEqual({ every: "month", d: 31 })
    expect(run(at(2027, 1, 31), r, 5)).toEqual(["2027-02-28", "2027-03-31", "2027-04-30", "2027-05-31", "2027-06-30"])
    // a leap year: 29 Feb
    expect(run(at(2028, 1, 31), r, 2)).toEqual(["2028-02-29", "2028-03-31"])
    // on the 30th: the 30th, February its last day
    expect(run(at(2027, 1, 30), repeatFrom({ every: "month" }, at(2027, 1, 30))!, 3)).toEqual(["2027-02-28", "2027-03-30", "2027-04-30"])
    // every 3 months from 30 Nov: February has no 30th
    expect(run(at(2026, 11, 30), repeatFrom({ every: "quarter" }, at(2026, 11, 30))!, 3)).toEqual(["2027-02-28", "2027-05-30", "2027-08-30"])
    // without the kept day (an old rule) the day drifts to the 28th: this is what `d` is for
    expect(run(at(2027, 1, 31), { every: "month" }, 2)).toEqual(["2027-02-28", "2027-03-28"])
  })
  it("29 Feb, yearly: 28 Feb in the years between, the 29th again in a leap year", () => {
    const r = repeatFrom({ every: "year" }, at(2028, 2, 29))!
    expect(r).toEqual({ every: "year", d: 29 })
    expect(run(at(2028, 2, 29), r, 4)).toEqual(["2029-02-28", "2030-02-28", "2031-02-28", "2032-02-29"])
  })
  it("over a year's end, and far ahead", () => {
    expect(run(at(2026, 12, 31), repeatFrom({ every: "month" }, at(2026, 12, 31))!, 2)).toEqual(["2027-01-31", "2027-02-28"])
    expect(run(at(2026, 10, 5), { every: "quarter" }, 1)).toEqual(["2027-01-05"])
    expect(run(at(2026, 12, 15), { every: "month", n: 99 }, 1)).toEqual(["2035-03-15"])
  })
  it("without a clock time it is the start of the day; with one, the same time", () => {
    const next = nextAt(at(2026, 12, 16, 10, 30), { every: "week" }, true)
    expect([ymd(next), hm(next)]).toEqual(["2026-12-23", "10:30"])
    const any = nextAt(at(2026, 12, 16), { every: "month" })
    expect(any).toBe(at(2027, 1, 16))
    expect(any).toBe(startOfDay(any))
    // a clock time that was not chosen is not kept
    expect(hm(nextAt(at(2026, 12, 16, 10, 30), { every: "week" }))).toBe("00:00")
  })
})

describe("the rule as it is kept", () => {
  it("only what is known", () => {
    expect(cleanRepeat(undefined)).toBeUndefined()
    expect(cleanRepeat({ every: "hour" } as never)).toBeUndefined()
    expect(cleanRepeat({ every: "week", n: 1 })).toEqual({ every: "week" })
    expect(cleanRepeat({ every: "week", n: 2.9 })).toEqual({ every: "week", n: 2 })
    expect(cleanRepeat({ every: "week", n: 500 })).toEqual({ every: "week" })
    expect(cleanRepeat({ every: "week", d: 31 })).toEqual({ every: "week" }) // a week has no day of the month
    expect(cleanRepeat({ every: "month", d: 28 })).toEqual({ every: "month" })
    expect(cleanRepeat({ every: "year", d: 29, x: 1 } as never)).toEqual({ every: "year", d: 29 })
  })
  it("the kept day follows the date the note is put on", () => {
    expect(repeatFrom({ every: "month", d: 31 }, at(2027, 1, 15))).toEqual({ every: "month" })
    expect(repeatFrom({ every: "month" }, at(2027, 1, 29))).toEqual({ every: "month", d: 29 })
    expect(repeatFrom({ every: "week" }, at(2027, 1, 31))).toEqual({ every: "week" })
    expect(repeatFrom(undefined, at(2027, 1, 31))).toBeUndefined()
  })
  it("the sheet's choices, and Other…", () => {
    expect(repeatKind(undefined)).toBe("never")
    expect((["week", "month", "quarter", "year"] as const).map((every) => repeatKind({ every }))).toEqual(["week", "month", "quarter", "year"])
    expect(repeatKind({ every: "day" })).toBe("other")
    expect(repeatKind({ every: "week", n: 2 })).toBe("other")
    expect(otherOf(undefined)).toEqual({ n: 2, unit: "week" })
    expect(otherOf({ every: "quarter" })).toEqual({ n: 3, unit: "month" })
    expect(otherOf({ every: "year" })).toEqual({ n: 12, unit: "month" })
    expect(otherOf({ every: "day", n: 10 })).toEqual({ n: 10, unit: "day" })
    expect(otherRepeat(1, "day")).toEqual({ every: "day" })
    expect(otherRepeat(6, "week")).toEqual({ every: "week", n: 6 })
    expect(otherRepeat(0, "month")).toEqual({ every: "month" })
    expect(otherRepeat(1000, "month")).toEqual({ every: "month", n: 99 })
  })
  it("reads in both languages", () => {
    const en = STRINGS.en.repeatLine, zh = STRINGS.zh.repeatLine
    expect([en({ every: "week" }), en({ every: "month" }), en({ every: "quarter" }), en({ every: "year" }), en({ every: "day" })]).toEqual(["Weekly", "Monthly", "Every 3 months", "Yearly", "Daily"])
    expect([en({ every: "week", n: 2 }), en({ every: "day", n: 10 }), en({ every: "quarter", n: 2 })]).toEqual(["Every 2 weeks", "Every 10 days", "Every 6 months"])
    for (const r of [{ every: "week" }, { every: "quarter" }, { every: "month", n: 5 }, { every: "day" }] as Repeat[]) {
      expect(zh(r)).toMatch(/[一-鿿]/)
      expect(zh(r)).not.toMatch(/[A-Za-z]/)
    }
  })
})

describe("a date, a time and a repeat on a note", () => {
  it("a note written for a day to come stands at that day's start, any time", () => {
    const n = onDay(note(), at(2026, 12, 18, 14, 5))
    expect(n.at).toBe(at(2026, 12, 18))
    expect(anyTime(n)).toBe(true)
    expect(clock(n)).toBe("—")
    expect(n.status).toBeUndefined() // a plain note: only the sheet makes it a to-do
    expect(isMoved(n)).toBe(false) // it was not moved: no "from …" beside it
    expect(n.log).toBeUndefined()
    expect(anyTime(note())).toBe(false) // one written now has its own time
    expect(clock(note({ created: at(2026, 12, 15, 21, 33) }))).toBe("21:33")
  })
  it("the sheet: a day sets the date and makes a to-do; a time and a repeat are kept", () => {
    const n = note()
    const a = withPlan(n, { day: at(2026, 12, 22) }, 9)
    expect(a).toMatchObject({ at: at(2026, 12, 22), status: "todo", updated: 9 })
    expect([a.timed, a.repeat, a.log]).toEqual([undefined, undefined, undefined])
    expect(isMoved(a)).toBe(false)
    const b = withPlan(a, { day: at(2026, 12, 30), time: 8 * 60 + 15, repeat: { every: "quarter" } }, 10)
    expect(b).toMatchObject({ at: at(2026, 12, 30, 8, 15), timed: true, repeat: { every: "quarter", d: 30 }, status: "todo" })
    expect(clock(b)).toBe("08:15")
    expect(planOf(b)).toEqual({ day: at(2026, 12, 30), time: 495, repeat: { every: "quarter", d: 30 } })
    expect(planAt(planOf(b))).toBe(b.at)
    // "Any time" again: the clock time goes, the day stays
    const c = withPlan(b, { day: at(2026, 12, 30), repeat: b.repeat }, 11)
    expect([c.at, c.timed]).toEqual([at(2026, 12, 30), undefined])
    // a status that is there is kept
    expect(withPlan(note({ status: "doing" }), { day: today }, 1).status).toBe("doing")
    expect(withPlan(note({ status: "done" }), { day: today }, 1).status).toBe("done")
    // midnight as a chosen time is a time, not "any time"
    const m = withPlan(n, { day: at(2026, 12, 22), time: 0 }, 1)
    expect([anyTime(m), clock(m)]).toEqual([false, "00:00"])
  })
  it("what counts as planned", () => {
    expect(isPlanned(note())).toBe(false)
    expect(isPlanned(moveToDay(note({ created: at(2026, 12, 14, 10), status: "todo" }), at(2026, 12, 15, 12)))).toBe(false)
    expect(isPlanned(onDay(note(), today))).toBe(true)
    expect(isPlanned(note({ at: at(2026, 12, 16, 10, 30), timed: true }))).toBe(true)
    expect(isPlanned(note({ repeat: { every: "week" } }))).toBe(true)
  })
  it("Remove: no time, no repeat, back where it was written; a note moved by hand stays where it stands", () => {
    const n = note()
    const back = withoutPlan(withPlan(n, { day: at(2026, 12, 30), time: 600, repeat: { every: "month" } }, 5), 6)
    expect([back.at, back.timed, back.repeat]).toEqual([undefined, undefined, undefined])
    expect(shownAt(back)).toBe(n.created)
    expect(back.status).toBe("todo") // the status it got stays: taking a date off does not untick anything
    const moved = moveToDay(note({ created: at(2026, 12, 10, 9), status: "todo" }), at(2026, 12, 15, 12))
    const planned = withPlan(moved, { day: at(2026, 12, 15), time: 9 * 60, repeat: { every: "week" } }, 7)
    const off = withoutPlan(planned, 8)
    expect([off.at, off.timed, off.repeat]).toEqual([planned.at, undefined, undefined])
  })
  it("Move to today keeps the clock time of a note that has one, and writes its log", () => {
    const n = note({ at: at(2026, 12, 10, 10, 30), timed: true, status: "todo" })
    const m = moveToDay(n, at(2026, 12, 15, 17, 2))
    expect(m.at).toBe(at(2026, 12, 15, 10, 30))
    expect(m.timed).toBe(true)
    expect(m.log?.at(-1)).toMatchObject({ k: "move" })
    expect(isMoved(m)).toBe(true)
  })
  it("the star", () => {
    const n = note()
    const on = withStar(n, true, 3)
    expect([on.star, on.updated]).toEqual([true, 3])
    const off = withStar(on, false, 4)
    expect("star" in off).toBe(false)
    expect(off.body).toBe(n.body)
  })
  it("any-time notes are a group of their own on a day, not part of a writing session", () => {
    const a = onDay(note(), at(2026, 12, 18)), b = onDay(note(), at(2026, 12, 18))
    const c = note({ created: at(2026, 12, 18, 0, 10) }), d = note({ created: at(2026, 12, 18, 0, 20) })
    const ss = sessions(sortNotes([a, b, c, d]))
    expect(ss.map((s) => s.notes.map((n) => n.id))).toEqual([[a.id, b.id], [c.id, d.id]])
  })
})

describe("done → the next one", () => {
  const water = () => note({ id: "w", at: at(2026, 12, 22), status: "todo", repeat: { every: "quarter" } })
  it("the next is a new to-do with the same words, time and rule, on the next date from the planned one", () => {
    const n = note({ id: "d", body: "Dentist #health", at: at(2026, 12, 16, 10, 30), timed: true, status: "todo", repeat: { every: "year" }, star: true })
    // ticked five days late: the next one is still counted from the 16th
    const next = spawnNext(withStatus(n, "done", at(2026, 12, 21, 9)), at(2026, 12, 21, 9))!
    expect(next).toEqual({ id: "d~20271216", body: "Dentist #health", created: at(2026, 12, 21, 9), updated: at(2026, 12, 21, 9), status: "todo", at: at(2027, 12, 16, 10, 30), timed: true, repeat: { every: "year" }, star: true })
    expect(spawnNext(note({ status: "done" }), 1)).toBeNull()
    // the id is the series' first id and the day: the same on every device, and it does not grow
    expect(seriesOf(next.id)).toBe("d")
    expect(nextId(next, at(2028, 12, 16))).toBe("d~20281216")
  })
  it("Done writes the note and the next one together; un-Done takes the next one back", () => {
    const n = water(), t = at(2026, 12, 22, 18)
    const done = withStatus(n, "done", t)
    const rows = statusRows(n, done, [n], t)
    expect(rows.map((r) => [r.id, r.status, ymd(shownAt(r))])).toEqual([["w", "done", "2026-12-22"], ["w~20270322", "todo", "2027-03-22"]])
    const next = rows[1]
    expect(isFreshNext(next, done)).toBe(true)
    // back to To do: the next one is deleted with it
    const undone = withStatus(done, "todo", t + 1)
    const back = statusRows(done, undone, [done, next], t + 1)
    expect(back.map((r) => [r.id, r.status, !!r.deleted])).toEqual([["w", "todo", false], ["w~20270322", "todo", true]])
    // and Done once more: the deleted one comes back as a fresh one
    const again = statusRows(undone, withStatus(undone, "done", t + 2), [undone, back[1]], t + 2)
    expect(again.map((r) => [r.id, !!r.deleted])).toEqual([["w", false], ["w~20270322", false]])
  })
  it("a next one that was touched stays when the first is un-ticked", () => {
    const n = water(), done = withStatus(n, "done", 5), next = spawnNext(done, 5)!
    for (const touched of [{ ...next, body: "Water bill (new provider) #bills" }, withStatus(next, "doing", 6), withPlan(next, { day: at(2027, 3, 25), repeat: next.repeat }, 6), withStar(next, true, 6)]) {
      expect(isFreshNext(touched, done)).toBe(false)
      expect(statusRows(done, withStatus(done, "todo", 7), [done, touched], 7).map((r) => r.id)).toEqual(["w"])
    }
  })
  it("no second next one: a live note of the series on that day is left as it is", () => {
    const n = water(), done = withStatus(n, "done", 5)
    const there: Note = { ...spawnNext(done, 5)!, body: "Water bill, already here" }
    expect(statusRows(n, done, [n, there], 5)).toEqual([done])
  })
  it("only Done and back make a next one; a note without a repeat is only itself", () => {
    const n = water()
    expect(statusRows(n, withStatus(n, "doing", 5), [n], 5)).toHaveLength(1)
    const plain = note({ status: "todo" })
    expect(statusRows(plain, withStatus(plain, "done", 5), [plain], 5)).toHaveLength(1)
    const done = withStatus(n, "done", 5)
    expect(statusRows(done, { ...done, updated: 6 }, [done], 6)).toHaveLength(1)
  })
  it("a chain: each Done makes the one after it, from the date before", () => {
    let cur: Note = note({ id: "p", body: "Phone bill #bills", at: at(2026, 12, 31), status: "todo", repeat: repeatFrom({ every: "month" }, at(2026, 12, 31)) })
    const all: Note[] = [cur], days: string[] = []
    for (let i = 0; i < 4; i++) {
      const done = withStatus(cur, "done", 100 + i)
      const rows = statusRows(cur, done, all, 100 + i)
      all.splice(all.indexOf(cur), 1, done)
      all.push(rows[1])
      cur = rows[1]
      days.push(ymd(shownAt(cur)))
    }
    expect(days).toEqual(["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30"])
    expect(all.map((x) => x.id)).toEqual(["p", "p~20270131", "p~20270228", "p~20270331", "p~20270430"])
  })
  it("one Undo takes back the tick and the next one, one Redo brings both again", () => {
    const rows: Record<string, Data> = {}
    let h: History = EMPTY, id = 0
    const put = (...after: Note[]) => {
      const changes: Change[] = after.map((x) => ({ kind: "note", id: x.id, before: rows[x.id], after: x }))
      for (const x of after) rows[x.id] = x
      h = record(h, { id: ++id, changes })
    }
    const go = (dir: "undo" | "redo") => {
      const m = move(h, dir, (_k, x) => rows[x], 999)
      if (!m) return null
      h = m.history
      for (const r of m.rows) rows[r.id] = r.data
      return what(m.step)
    }
    const n = water()
    put(n)
    put(...statusRows(n, withStatus(n, "done", 50), [n], 50))
    expect(Object.keys(rows)).toEqual(["w", "w~20270322"])
    expect(go("undo")).toBe("status")
    expect((rows.w as Note).status).toBe("todo")
    expect(rows["w~20270322"].deleted).toBe(true)
    expect(go("redo")).toBe("status")
    expect((rows.w as Note).status).toBe("done")
    expect(rows["w~20270322"].deleted).toBeUndefined()
    expect((rows["w~20270322"] as Note).at).toBe(at(2027, 3, 22))
  })
  it("the history names a date change and a star", () => {
    const n = note({ id: "h" })
    const step = (after: Note) => what({ id: 1, changes: [{ kind: "note", id: "h", before: n, after }] })
    expect(step(withStar(n, true, 2))).toBe("star")
    expect(step(withPlan({ ...n, status: "todo" }, { day: at(2026, 12, 22), repeat: { every: "week" } }, 2))).toBe("plan")
    expect(step({ ...n, status: "todo", timed: true, at: n.created })).toBe("plan")
    const moved = moveToDay({ ...n, created: at(2026, 12, 10, 9), status: "todo" }, at(2026, 12, 15, 12))
    expect(what({ id: 1, changes: [{ kind: "note", id: "h", before: { ...n, created: at(2026, 12, 10, 9), status: "todo" }, after: moved }] })).toBe("move")
    expect([STRINGS.en.undid("plan"), STRINGS.en.undid("star")]).toEqual(["Undone: date & repeat", "Undone: important"])
    expect([STRINGS.zh.undid("plan"), STRINGS.zh.undid("star")]).toEqual(["已撤销：日期与重复", "已撤销：重要"])
  })
})

describe("the repeats to come (ghosts)", () => {
  const range = (notes: Note[], from: number, to: number) => [...ghosts(notes, from, to)].map(([k, g]) => `${k} ${g.map((x) => x.note.body.split(" #")[0]).join("+")}`).sort()
  it("a range holds every later date of the rule, not the note's own day", () => {
    const w = note({ at: at(2026, 12, 22), status: "todo", repeat: { every: "quarter" } })
    expect(range([w], at(2026, 12, 1), at(2027, 1, 1))).toEqual([])
    expect(range([w], at(2027, 1, 1), at(2028, 1, 1))).toEqual(["2027-03-22 Water bill", "2027-06-22 Water bill", "2027-09-22 Water bill", "2027-12-22 Water bill"])
    // `to` is not included, `from` is
    expect(range([w], at(2027, 3, 22), at(2027, 6, 22))).toEqual(["2027-03-22 Water bill"])
  })
  it("the demo: January has the monthly one, March the quarterly one too", () => {
    const [from, to] = ghostRange(today)
    expect([ymd(from), ymd(to)]).toEqual(["2026-12-16", "2028-12-16"])
    const g = ghosts(demoNotes(), from, to)
    const month = (y: number, m: number) => [...g].filter(([k]) => k.startsWith(`${y}-${String(m).padStart(2, "0")}`)).map(([k, v]) => `${k.slice(8)} ${v.map((x) => x.note.body.split(" #")[0]).join("+")}`).sort()
    expect(month(2026, 12)).toEqual([]) // December's are real notes
    expect(month(2027, 1)).toEqual(["28 Phone bill"])
    expect(month(2027, 2)).toEqual(["28 Phone bill"])
    expect(month(2027, 3)).toEqual(["22 Water bill", "28 Phone bill"])
    // two years of it and no more: 23 phone bills (28 Jan 2027 – 28 Nov 2028), 7 water bills (22 Mar 2027 – 22 Sep 2028)
    const all = [...g.values()].flat()
    expect(all.filter((x) => x.note.body.startsWith("Phone")).length).toBe(23)
    expect(all.filter((x) => x.note.body.startsWith("Water")).length).toBe(7)
    expect(Math.max(...all.map((x) => x.at))).toBeLessThan(to)
    // the ghost points at the real note: tapping it opens that note's day
    expect(g.get("2027-01-28")![0].note.id).toBe("pphone~20261228")
    expect(g.get("2027-01-28")![0].key).toBe("pphone~20261228@2027-01-28")
  })
  it("only the last open note of a series gives ghosts; a done one, a deleted one and one without a rule give none", () => {
    const first = note({ id: "s", at: at(2026, 12, 1), status: "done", repeat: { every: "month" } })
    const next = note({ id: "s~20270101", at: at(2027, 1, 1), status: "todo", repeat: { every: "month" } })
    expect(range([first], at(2026, 12, 1), at(2027, 4, 1))).toEqual([]) // done and nothing after it: the series stands still
    expect(range([first, next], at(2026, 12, 1), at(2027, 4, 1))).toEqual(["2027-02-01 Water bill", "2027-03-01 Water bill"])
    expect(range([first, { ...next, deleted: true }], at(2026, 12, 1), at(2027, 4, 1))).toEqual([])
    expect(range([note({ at: at(2026, 12, 20), status: "todo" })], at(2026, 12, 1), at(2027, 4, 1))).toEqual([])
    // an older open one beside a newer one: the dates are counted once, from the newer one
    const late = note({ id: "s", at: at(2026, 12, 1), status: "todo", repeat: { every: "month" } })
    expect(range([late, next], at(2026, 12, 1), at(2027, 4, 1))).toEqual(["2027-02-01 Water bill", "2027-03-01 Water bill"])
  })
  it("a timed one keeps its time, days are sorted by time, and it stops", () => {
    const a = note({ id: "a", body: "Stand-up", at: at(2026, 12, 16, 9, 30), timed: true, status: "todo", repeat: { every: "day" } })
    const b = note({ id: "b", body: "Bins out", at: at(2026, 12, 16), status: "todo", repeat: { every: "week" } })
    const g = ghosts([a, b], at(2026, 12, 17), at(2026, 12, 31))
    expect(g.size).toBe(14)
    expect(g.get("2026-12-23")!.map((x) => [x.note.body, hm(x.at)])).toEqual([["Bins out", "00:00"], ["Stand-up", "09:30"]])
    // a daily one for two years is a few hundred, never an endless run
    const [from, to] = ghostRange(today)
    const many = [...ghosts([a], from, to).values()].flat().length
    expect(many).toBeGreaterThan(700)
    expect(many).toBeLessThanOrEqual(732)
    expect([...ghosts(Array.from({ length: 12 }, (_, i) => ({ ...a, id: `x${i}` })), from, to).values()].flat().length).toBe(4000)
  })
  it("thousands of notes without a rule cost nothing", () => {
    const notes = Array.from({ length: 20000 }, (_, i) => note({ created: at(2020, 1, 1) + i * 3600000 }))
    const t0 = Date.now()
    expect(ghosts(notes, at(2026, 12, 16), at(2028, 12, 16)).size).toBe(0)
    expect(Date.now() - t0).toBeLessThan(200)
  })
})

describe("the order inside a day", () => {
  it("Month: the star first, then Doing, To do, thoughts, and what is finished last; any time before a clock time", () => {
    const d = (h: number, min = 0) => at(2026, 12, 18, h, min)
    const any = note({ id: "any", at: d(0), status: "todo" })
    const timed = note({ id: "timed", at: d(10, 30), timed: true, status: "todo" })
    const doing = note({ id: "doing", created: d(15), status: "doing" })
    const thought = note({ id: "thought", created: d(8) })
    const star = note({ id: "star", created: d(20), star: true })
    const starTodo = note({ id: "startodo", at: d(0), status: "todo", star: true })
    const done = note({ id: "done", created: d(7), status: "done" })
    const starDone = note({ id: "stardone", created: d(21), status: "done", star: true })
    const day = sortNotes([done, starDone, timed, thought, doing, star, any, starTodo])
    expect(monthOrder(day).map((n) => n.id)).toEqual(["startodo", "star", "doing", "any", "timed", "thought", "stardone", "done"])
    // Week keeps the time order and only lifts the stars
    expect(starFirst(day).map((n) => n.id)).toEqual(["startodo", "star", "stardone", "any", "done", "thought", "timed", "doing"])
    const plain = sortNotes([done, thought])
    expect(starFirst(plain)).toBe(plain)
  })
  it("the demo: the starred note leads its day", () => {
    const by = notesByDay(sortNotes(demoNotes()))
    expect(monthOrder(by.get("2026-12-10")!)[0].id).toBe("pstar")
    expect(monthOrder(by.get("2026-12-19")!).map((n) => n.id)).toEqual(["pcoast"])
  })
})

describe("the All page", () => {
  const demo = demoNotes()
  const words = (ns: Note[]) => ns.map((n) => n.body.split(" #")[0])
  it("Coming up: what is after today and not done, the nearest first", () => {
    const up = comingUp(demo, today)
    expect(words(up)).toEqual(["Dentist check-up", "Call the cabin about checkout", "Leave at 8:30 for the coast", "Water bill", "Phone bill", "Blood test (fasting)", "Year recap: what worked, what to drop"])
    expect(up.map((n) => dates.coming("en", shownAt(n), today).main)).toEqual(["Tomorrow", "Fri 18", "Sat 19", "Tue 22", "Mon 28", "Wed 30", "Thu 31"])
    expect(dates.coming("en", shownAt(up[0]), today).sub).toBe("Wed 16")
    expect(dates.coming("zh", shownAt(up[0]), today)).toEqual({ main: "明天", sub: "16日 周三" })
    expect(dates.coming("en", at(2027, 1, 28), today)).toEqual({ main: "Thu 28", sub: "Jan 2027" })
    // nothing of today or before, nothing done, nothing deleted
    expect(up.every((n) => shownAt(n) >= at(2026, 12, 16))).toBe(true)
    const ticked = withStatus(up[0], "done", 1)
    expect(comingUp([ticked, { ...up[1], deleted: true }, up[2]], today).map((n) => n.id)).toEqual([up[2].id])
    // the same day: any time before the clock times
    const a = note({ at: at(2026, 12, 20, 9), timed: true }), b = note({ at: at(2026, 12, 20) })
    expect(comingUp([a, b], today).map((n) => n.id)).toEqual([b.id, a.id])
  })
  it("Important: the starred ones, the newest first, done or not", () => {
    expect(important(demo).map((n) => n.id)).toEqual(["pcoast", "pstar"])
    expect(important([note({ star: true, deleted: true })])).toEqual([])
  })
  it("Open: Doing, then To do, up to and with today, the newest first; a to-do past its day is still here", () => {
    const open = openNotes(demo, today)
    const doing = open.filter((n) => n.status === "doing").length
    expect(doing).toBeGreaterThan(0)
    expect(open.slice(0, doing).every((n) => n.status === "doing")).toBe(true)
    expect(open.slice(doing).every((n) => n.status === "todo")).toBe(true)
    expect(open.every((n) => shownAt(n) < at(2026, 12, 16))).toBe(true)
    for (const part of [open.slice(0, doing), open.slice(doing)]) expect(part.map(shownAt)).toEqual([...part.map(shownAt)].sort((x, y) => y - x))
    // nothing planned for later is in it
    expect(open.some((n) => ["pdentist", "pcabin", "pwater", "pblood"].includes(n.id))).toBe(false)
    // a planned to-do whose day has passed stays on its day, and shows here
    const due = note({ at: at(2026, 12, 9), status: "todo", repeat: { every: "month" } })
    const todays = note({ at: at(2026, 12, 15, 23, 59), timed: true, status: "todo" })
    expect(openNotes([due, todays, note({ at: at(2026, 12, 16), status: "todo" })], today).map((n) => n.id)).toEqual([todays.id, due.id])
    expect(dayKey(shownAt(due))).toBe("2026-12-09")
  })
  it("Everything: the months with their counts, the newest first", () => {
    const m = monthCounts(demo)
    expect(m.map((x) => ymd(x.month))).toEqual(["2026-12-01"])
    expect(m[0].count).toBe(demo.filter((n) => !n.deleted).length)
    const more = [note({ created: at(2025, 3, 31, 23, 59) }), note({ created: at(2025, 4, 1) }), note({ at: at(2027, 1, 28) }), note({ created: at(2025, 4, 2), deleted: true })]
    expect(monthCounts(more).map((x) => [ymd(x.month), x.count])).toEqual([["2027-01-01", 1], ["2025-04-01", 1], ["2025-03-01", 1]])
  })
  it("what looks back leaves the days to come out", () => {
    const past = upTo(demo, today)
    expect(past.length).toBe(demo.length - 7)
    expect(past.every((n) => shownAt(n) < at(2026, 12, 16))).toBe(true)
    expect(past.some((n) => n.id === "pstar")).toBe(true)
  })
  it("is quick with thousands of notes", () => {
    const notes = Array.from({ length: 30000 }, (_, i) => note({ created: at(2018, 1, 1) + i * 9000000, ...(i % 7 === 0 ? { status: "todo" as const } : {}), ...(i % 50 === 0 ? { star: true as const } : {}) }))
    const t0 = Date.now()
    comingUp(notes, today); important(notes); openNotes(notes, today); monthCounts(notes)
    expect(Date.now() - t0).toBeLessThan(400)
  })
})
