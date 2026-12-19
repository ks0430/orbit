import { describe, expect, it } from "vitest"
import { CELL, cellLines, fitCount, isSpan, linesIn, monthCell, monthOrder, monthWeeks, notesByDay, sameSpan, shownOf, spanKey, textEms, weekDays, weekStart } from "./calendar"
import { demoNotes } from "./demo"
import { dayKey, sortNotes, stepDate, type Note, type Status } from "./notes"

const day = (m: number, d: number, h = 0, min = 0) => new Date(2026, m - 1, d, h, min).getTime()
const dates = (ds: number[]) => ds.map((d) => `${new Date(d).getMonth() + 1}/${new Date(d).getDate()}`)
let seq = 0
const n = (t: number, status?: Status, body = "note"): Note => ({ id: `n${seq++}`, body, created: t, updated: t, ...(status ? { status } : {}) })

describe("a week is a calendar week, Monday to Sunday", () => {
  it("starts on the Monday before (or on) the day, at midnight", () => {
    expect(weekStart(day(12, 15, 21, 33))).toBe(day(12, 14)) // Tue 15 Dec 2026
    expect(weekStart(day(12, 14))).toBe(day(12, 14)) // a Monday is its own
    expect(weekStart(day(12, 20, 23, 59))).toBe(day(12, 14)) // Sunday closes the week
    expect(weekStart(day(12, 21))).toBe(day(12, 21))
    expect(weekStart(day(12, 1))).toBe(day(11, 30)) // into the month before
    expect(weekStart(new Date(2027, 0, 1).getTime())).toBe(day(12, 28)) // and the year before
  })
  it("has seven days, each at midnight", () => {
    const w = weekDays(day(12, 15, 12))
    expect(dates(w)).toEqual(["12/14", "12/15", "12/16", "12/17", "12/18", "12/19", "12/20"])
    expect(w.map((d) => new Date(d).getDay())).toEqual([1, 2, 3, 4, 5, 6, 0])
    expect(w.every((d) => new Date(d).getHours() === 0)).toBe(true)
    expect(dates(weekDays(day(12, 3)))).toEqual(["11/30", "12/1", "12/2", "12/3", "12/4", "12/5", "12/6"])
  })
  it("‹ and › go from one calendar week to the next, never past this week", () => {
    const today = day(12, 15)
    const back = stepDate("week", today, -1, today)
    expect(dates(weekDays(back))).toEqual(["12/7", "12/8", "12/9", "12/10", "12/11", "12/12", "12/13"])
    expect(weekStart(stepDate("week", back, -1, today))).toBe(day(11, 30))
    // forward from any day of last week lands in this week, on a day that is not after today
    for (const d of weekDays(back)) {
      const next = stepDate("week", d, 1, today)
      expect(weekStart(next)).toBe(day(12, 14))
      expect(next).toBeLessThanOrEqual(today)
    }
    expect(sameSpan("week", stepDate("week", today, 1, today), today)).toBe(true)
  })
})

describe("what is on the page", () => {
  it("one key for a day, a week, a month", () => {
    expect(spanKey("day", day(12, 15, 9))).toBe("2026-12-15")
    expect(spanKey("week", day(12, 20))).toBe("w2026-12-14")
    expect(spanKey("month", day(12, 20))).toBe("m2026-12-01")
    expect(sameSpan("week", day(12, 14), day(12, 20, 23))).toBe(true)
    expect(sameSpan("week", day(12, 13), day(12, 14))).toBe(false)
    expect(sameSpan("month", day(12, 1), day(12, 31))).toBe(true)
    expect(sameSpan("month", day(11, 30), day(12, 1))).toBe(false)
    expect(sameSpan("day", day(12, 15, 1), day(12, 15, 23))).toBe(true)
    expect(isSpan("week")).toBe(true)
    expect(isSpan("all")).toBe(false)
    expect(isSpan(undefined)).toBe(false)
  })
})

describe("a month is a calendar of whole weeks", () => {
  it("December 2026: 30 Nov to 3 Jan, five weeks", () => {
    const g = monthWeeks(day(12, 15))
    expect(g.length).toBe(5)
    expect(g.every((r) => r.length === 7 && new Date(r[0]).getDay() === 1)).toBe(true)
    expect(dates(g[0])).toEqual(["11/30", "12/1", "12/2", "12/3", "12/4", "12/5", "12/6"])
    expect(dates(g[4])).toEqual(["12/28", "12/29", "12/30", "12/31", "1/1", "1/2", "1/3"])
    expect(g.flat().filter((d) => new Date(d).getMonth() === 11).length).toBe(31)
  })
  it("four, five or six weeks as the month needs", () => {
    expect(monthWeeks(new Date(2027, 1, 10).getTime()).length).toBe(4) // Feb 2027: Mon 1 – Sun 28
    expect(monthWeeks(day(8, 3)).length).toBe(6) // Aug 2026 begins on a Saturday
    expect(dates(monthWeeks(day(8, 3))[0])[0]).toBe("7/27")
    expect(dates(monthWeeks(day(8, 3))[5])[6]).toBe("9/6")
  })
})

describe("a day's notes in Month", () => {
  it("open to-dos first (Doing, then To do), thoughts in time order, finished last", () => {
    const a = n(day(12, 15, 8)), b = n(day(12, 15, 9), "done"), c = n(day(12, 15, 10), "todo"), d = n(day(12, 15, 11)), e = n(day(12, 15, 12), "doing"), f = n(day(12, 15, 13), "todo"), g = n(day(12, 15, 14), "done")
    const list = [a, b, c, d, e, f, g]
    expect(monthOrder(list).map((x) => x.id)).toEqual([e, c, f, a, d, b, g].map((x) => x.id))
    expect(list[0]).toBe(a) // the list itself is left as it was
    expect(monthOrder([])).toEqual([])
  })
  it("the demo's 15 Dec: the car insurance (doing) leads, the two to-dos follow, the finished one closes", () => {
    const today = notesByDay(sortNotes(demoNotes())).get("2026-12-15")!
    expect(today.length).toBe(13)
    const o = monthOrder(today)
    expect(o.slice(0, 4).map((x) => x.status)).toEqual(["doing", "doing", "todo", "todo"])
    expect(o[0].id).toBe("k150016") // 00:16 before the one moved to 12:00
    expect(o[1].body).toBe("Renew the car insurance")
    expect(o.at(-1)!.status).toBe("done")
    expect(o.slice(4, -1).every((x) => !x.status)).toBe(true)
  })
  it("groups by the day a note stands on, in the order given, without the deleted ones", () => {
    const moved: Note = { ...n(day(12, 14, 10)), at: day(12, 15, 12) }
    const gone: Note = { ...n(day(12, 14, 11)), deleted: true }
    const late = n(day(12, 14, 23, 59)), early = n(day(12, 15, 0, 1))
    const m = notesByDay(sortNotes([moved, gone, late, early]))
    expect([...m.keys()]).toEqual(["2026-12-14", "2026-12-15"])
    expect(m.get("2026-12-14")!.map((x) => x.id)).toEqual([late.id])
    expect(m.get("2026-12-15")!.map((x) => x.id)).toEqual([early.id, moved.id])
    const demo = notesByDay(sortNotes(demoNotes()))
    expect(demo.get("2026-12-13")!.length).toBe(73)
    expect(demo.get(dayKey(day(12, 9)))).toBeUndefined()
  })
  it("shows as many as fit, the rest is +N more", () => {
    expect(shownOf(0, 3)).toEqual({ shown: 0, more: 0 })
    expect(shownOf(3, 3)).toEqual({ shown: 3, more: 0 })
    expect(shownOf(4, 3)).toEqual({ shown: 3, more: 1 })
    expect(shownOf(73, 3)).toEqual({ shown: 3, more: 70 })
    expect(shownOf(5, 0)).toEqual({ shown: 0, more: 5 })
  })
})

describe("how much fits", () => {
  it("a Month cell holds one to three lines and +N more", () => {
    const need = (lines: number) => CELL.top + CELL.number + CELL.gap + lines * CELL.line + CELL.more
    expect(cellLines(need(3))).toBe(3)
    expect(cellLines(need(3) - 1)).toBe(2)
    expect(cellLines(need(2))).toBe(2)
    expect(cellLines(CELL.max)).toBe(3)
    expect(cellLines(CELL.min)).toBe(2)
    expect(cellLines(60)).toBe(1)
    expect(cellLines(400)).toBe(3)
  })
  it("the cells share the height there is, within their smallest and biggest size", () => {
    expect(monthCell(640, 5)).toEqual({ h: CELL.max, lines: 3 })
    expect(monthCell(540, 5)).toEqual({ h: 108, lines: 2 })
    expect(monthCell(640, 6)).toEqual({ h: 106, lines: 2 })
    expect(monthCell(300, 6)).toEqual({ h: CELL.min, lines: 2 }) // too little room: the page scrolls
    expect(monthCell(0, 0).h).toBe(CELL.min)
  })
  it("a Week column: rows while they fit, with room kept for +N more", () => {
    expect(fitCount([50, 50, 50], 150, 26)).toBe(3) // all fit: no line for more
    expect(fitCount([50, 50, 50, 50], 150, 26)).toBe(2) // the third would leave no room for "+2 more"
    expect(fitCount([50, 50, 50, 50], 176, 26)).toBe(3)
    expect(fitCount([49, 66, 49, 66, 49], 200, 26)).toBe(3)
    expect(fitCount([49, 66, 49, 66, 49], 189, 26)).toBe(2)
    expect(fitCount([80], 60, 26)).toBe(0)
    expect(fitCount([], 100, 26)).toBe(0)
    expect(fitCount([50, 50], 10, 26)).toBe(0)
  })
  it("words are guessed wide rather than narrow: one line only when surely one", () => {
    expect(textEms("今天不追高")).toBe(5)
    expect(textEms("reader as a tool")).toBeGreaterThan(6)
    expect(textEms("reader as a tool")).toBeLessThan(8.5)
    expect(linesIn("今天不追高", 108, 12.5)).toBe(1)
    expect(linesIn("a short one", 108, 12.5)).toBe(1)
    expect(linesIn("reader as a tool", 108, 12.5)).toBe(2) // it would just fit: in doubt, two
    expect(linesIn("reader as a tool", 140, 12.5)).toBe(1)
    expect(linesIn("怎么样才算一个完整的突破图形", 108, 12.5)).toBe(2)
    expect(linesIn("Renew the car insurance", 108, 12.5)).toBe(2)
    expect(linesIn("", 108, 12.5)).toBe(1)
  })
})
