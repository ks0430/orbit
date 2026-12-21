import { describe, expect, it } from "vitest"
import {
  blockAt, blockInSight, blocksInSight, CELL, cellLines, fitCount, isSpan, linesIn, monthInSight, monthRows, monthOrder, monthsApart, monthStart, monthTops, monthWeeks, notesByDay, rowsInSight, rowWeek,
  sameSpan, shownOf, spanKey, textEms, weekDays, weekRow, weekStart,
} from "./calendar"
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
  it("‹ and › go from one calendar week to the next, and on into the weeks to come", () => {
    const today = day(12, 15)
    const back = stepDate("week", today, -1, today)
    expect(dates(weekDays(back))).toEqual(["12/7", "12/8", "12/9", "12/10", "12/11", "12/12", "12/13"])
    expect(weekStart(stepDate("week", back, -1, today))).toBe(day(11, 30))
    // forward from any day of last week lands in this week, on the same weekday
    for (const d of weekDays(back)) {
      const next = stepDate("week", d, 1, today)
      expect(weekStart(next)).toBe(day(12, 14))
      expect(new Date(next).getDay()).toBe(new Date(d).getDay())
    }
    // and from this week into the next one: notes can be written for days to come
    const ahead = stepDate("week", today, 1, today)
    expect(dates(weekDays(ahead))).toEqual(["12/21", "12/22", "12/23", "12/24", "12/25", "12/26", "12/27"])
    expect(sameSpan("week", stepDate("week", ahead, -1, today), today)).toBe(true)
  })
})

describe("what is on the page", () => {
  it("one key for a day, a week, a month", () => {
    expect(spanKey("day", day(12, 15, 9))).toBe("2026-12-15")
    expect(spanKey("week", day(12, 20))).toBe("w2026-12-14")
    expect(spanKey("month", day(12, 20))).toBe("month") // one page for every month: it scrolls
    expect(sameSpan("week", day(12, 14), day(12, 20, 23))).toBe(true)
    expect(sameSpan("week", day(12, 13), day(12, 14))).toBe(false)
    expect(sameSpan("month", day(11, 30), day(12, 1))).toBe(true)
    expect(sameSpan("day", day(12, 15, 1), day(12, 15, 23))).toBe(true)
    expect(isSpan("week")).toBe(true)
    expect(spanKey("all", day(12, 20))).toBe("all") // one page, whatever the date
    expect(sameSpan("all", day(1, 1), day(12, 20))).toBe(true)
    expect(isSpan("all")).toBe(true)
    expect(isSpan("year")).toBe(false)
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
    expect(today.length).toBe(15) // 13 written notes and the two with files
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
  it("the weeks scroll by: whole weeks fill the height, each about the roomy cell", () => {
    expect(monthRows(620)).toEqual({ rows: 5, h: CELL.max, lines: 3 })
    expect(monthRows(600)).toEqual({ rows: 5, h: 120, lines: 3 })
    expect(monthRows(500)).toEqual({ rows: 4, h: 125, lines: 3 })
    expect(monthRows(700)).toEqual({ rows: 6, h: 116, lines: 3 })
    expect(monthRows(430)).toEqual({ rows: 3, h: 143, lines: 3 })
    expect(monthRows(190)).toEqual({ rows: 1, h: 190, lines: 3 }) // two would be lower than the least
    expect(monthRows(60)).toEqual({ rows: 1, h: CELL.min, lines: 2 }) // too little room: a week is cut
    expect(monthRows(0)).toEqual({ rows: 1, h: CELL.min, lines: 2 })
    for (let room = 200; room < 1400; room += 7) { // never lower than the least, never more than the room
      const { rows, h } = monthRows(room)
      expect(h).toBeGreaterThanOrEqual(CELL.min)
      expect(rows * h).toBeLessThanOrEqual(room)
      expect(room - rows * h).toBeLessThan(rows)
    }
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

describe("Month runs on from month to month", () => {
  const jan = (d: number) => new Date(2027, 0, d).getTime()
  it("months before and after", () => {
    expect(monthStart(day(12, 15, 9))).toBe(day(12, 1))
    expect(monthStart(day(12, 15), 1)).toBe(jan(1))
    expect(monthStart(day(1, 31), 1)).toBe(day(2, 1)) // not March: counted from the month, not the day
    expect(monthStart(day(12, 15), -12)).toBe(new Date(2025, 11, 1).getTime())
    expect(monthsApart(day(12, 31), jan(1))).toBe(1)
    expect(monthsApart(day(12, 1), day(12, 31))).toBe(0)
    expect(monthsApart(jan(5), day(10, 20))).toBe(-3)
    expect(monthsApart(day(3, 3), new Date(2028, 2, 1).getTime())).toBe(24)
  })
  it("wide: weeks are the rows of one list, across months and years, and across the clocks changing", () => {
    const first = day(10, 1) // Thu 1 Oct 2026: row 0 is the week of Mon 28 Sep
    expect(weekRow(first, day(9, 28))).toBe(0)
    expect(weekRow(first, day(10, 4))).toBe(0)
    expect(weekRow(first, day(10, 5))).toBe(1)
    expect(weekRow(first, day(12, 15))).toBe(11)
    expect(weekRow(first, jan(1))).toBe(13) // the week of Mon 28 Dec
    expect(weekRow(first, day(9, 27))).toBe(-1)
    expect(rowWeek(first, 0)).toBe(day(9, 28))
    expect(rowWeek(first, 11)).toBe(day(12, 14))
    expect(rowWeek(first, 14)).toBe(jan(4))
    for (let i = 0; i < 120; i++) { // two years on: every row a Monday at midnight, and back to its own number
      const w = rowWeek(first, i)
      expect([new Date(w).getDay(), new Date(w).getHours(), weekRow(first, w)]).toEqual([1, 0, i])
    }
  })
  it("draws the rows in sight and a few more", () => {
    expect(rowsInSight(0, 124, 620, 100, 3)).toEqual([0, 7]) // 5 in sight, 3 below
    expect(rowsInSight(1240, 124, 620, 100, 3)).toEqual([7, 17])
    expect(rowsInSight(1300, 124, 620, 100, 3)).toEqual([7, 18]) // a row cut at each end is in sight too
    expect(rowsInSight(124 * 97, 124, 620, 100, 3)).toEqual([94, 99])
    expect(rowsInSight(0, 124, 620, 0, 3)).toEqual([0, -1])
    expect(rowsInSight(99999, 124, 620, 10, 3)).toEqual([9, 9])
  })
  it("the bar names the month that fills most of what is in sight", () => {
    const first = day(10, 1), h = 124, view = 620, at = (d: number) => weekRow(first, d) * h
    const name = (y: number) => { const m = new Date(monthInSight(first, h, y, view)); return `${m.getFullYear()}-${m.getMonth() + 1}` }
    expect(name(at(day(12, 1)))).toBe("2026-12") // 30 Nov … 3 Jan
    expect(name(at(day(12, 7)))).toBe("2026-12") // opened at today: 7 Dec … 10 Jan
    expect(name(at(day(12, 14)))).toBe("2026-12") // 14 Dec … 17 Jan: 18 days of December, 17 of January
    expect(name(at(day(12, 21)))).toBe("2027-1") // 21 Dec … 24 Jan
    expect(name(at(jan(1)))).toBe("2027-1")
    expect(name(at(day(12, 14)) + h / 2)).toBe("2027-1") // half a row further: January has more
    expect(name(0)).toBe("2026-10")
    expect(name(at(day(10, 26)))).toBe("2026-11")
    expect(monthInSight(first, h, 0, 0)).toBe(day(10, 1)) // nothing measured yet: the month most of the first row is in
  })
  it("phones: the months stand one under the other, each as high as its weeks", () => {
    const size = { title: 30, row: 42, gap: 10 }
    const tops = monthTops(day(11, 20), 4, size) // Nov 2026 (6 weeks), Dec (5), Jan 2027 (5), Feb (4)
    expect(tops).toEqual([0, 292, 542, 792, 1000])
    expect(monthTops(day(11, 1), 0, size)).toEqual([0])
    expect(blockAt(tops, 0)).toBe(0)
    expect(blockAt(tops, 291)).toBe(0)
    expect(blockAt(tops, 292)).toBe(1) // December's title is at the line
    expect(blockAt(tops, 541.5)).toBe(1)
    expect(blockAt(tops, 999)).toBe(3)
    expect(blockAt(tops, 5000)).toBe(3) // past the end: the last
    expect(blockAt(tops, -40)).toBe(0)
    expect(blockAt([0], 0)).toBe(0)
    expect(blocksInSight(tops, 0, 440, 200)).toEqual([0, 2])
    expect(blocksInSight(tops, 600, 440, 0)).toEqual([2, 3])
    expect(blocksInSight(tops, 600, 440, 200)).toEqual([1, 3])
    expect(blocksInSight([0], 0, 440, 200)).toEqual([0, -1])
    expect(blockInSight(tops, 0, 440)).toBe(0) // November fills most of it
    expect(blockInSight(tops, 200, 440)).toBe(1) // 92 px of November, 348 of December
    expect(blockInSight(tops, 980, 440)).toBe(3) // past the end: the last
    expect(blockInSight(tops, 417, 250)).toBe(0 + 1) // 125 of December, 0 of January
    expect(blockInSight([0, 100, 200], 50, 100)).toBe(0) // alike: the earlier one
  })
})
