/**
 * Days of 23 and 25 hours (daylight saving): a step is made with the calendar's fields, never by adding 24 hours.
 * The time zone is set before any date is made; each block says which one it needs and checks that it took.
 */
import { describe, expect, it } from "vitest"
import { stepDate } from "./notes"
import { ghosts, nextAt, planAt, spawnNext, withPlan } from "./plan"
import type { Note } from "./notes"

const ymdhm = (t: number) => { const d = new Date(t), p = (x: number) => String(x).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}` }
const HOUR = 3600000
const zone = (tz: string) => { process.env.TZ = tz; return new Date(2026, 0, 1).getTimezoneOffset() }

describe("Melbourne: clocks go forward on 4 Oct 2026 (23 hours), back on 4 Apr 2027 (25 hours)", () => {
  const set = () => expect(zone("Australia/Melbourne")).toBe(-660)
  it("the two days are 23 and 25 hours long here", () => {
    set()
    expect((new Date(2026, 9, 5).getTime() - new Date(2026, 9, 4).getTime()) / HOUR).toBe(23)
    expect((new Date(2027, 3, 5).getTime() - new Date(2027, 3, 4).getTime()) / HOUR).toBe(25)
  })
  it("daily and weekly steps over them land on the day's start", () => {
    set()
    for (const [y, m, d] of [[2026, 9, 3], [2027, 3, 3]] as const) {
      let t = new Date(y, m, d).getTime()
      const days: string[] = []
      for (let i = 0; i < 3; i++) { t = nextAt(t, { every: "day" }); days.push(ymdhm(t)) }
      expect(days.every((x) => x.endsWith("00:00"))).toBe(true)
      expect(days.map((x) => Number(x.slice(8, 10)))).toEqual([d + 1, d + 2, d + 3])
    }
    expect(ymdhm(nextAt(new Date(2026, 8, 30).getTime(), { every: "week" }))).toBe("2026-10-07 00:00")
    expect(ymdhm(nextAt(new Date(2027, 2, 31).getTime(), { every: "week", n: 2 }))).toBe("2027-04-14 00:00")
  })
  it("a clock time stays the same on the clock", () => {
    set()
    expect(ymdhm(nextAt(new Date(2026, 9, 3, 10, 30).getTime(), { every: "day" }, true))).toBe("2026-10-04 10:30")
    expect(ymdhm(nextAt(new Date(2026, 8, 28, 8, 15).getTime(), { every: "week" }, true))).toBe("2026-10-05 08:15")
    expect(ymdhm(nextAt(new Date(2027, 2, 4, 8, 15).getTime(), { every: "month" }, true))).toBe("2027-04-04 08:15")
    // across the change the two are not a whole number of days apart: that is right
    const a = new Date(2026, 9, 3, 10, 30).getTime()
    expect((nextAt(a, { every: "day" }, true) - a) / HOUR).toBe(23)
  })
  it("a monthly one through both changes, the ghosts with it", () => {
    set()
    const n: Note = { id: "m", body: "Rent", created: 1, updated: 1, status: "todo", at: new Date(2026, 8, 4).getTime(), repeat: { every: "month" } }
    const g = ghosts([n], new Date(2026, 8, 5).getTime(), new Date(2027, 5, 1).getTime())
    expect([...g.keys()]).toEqual(["2026-10-04", "2026-11-04", "2026-12-04", "2027-01-04", "2027-02-04", "2027-03-04", "2027-04-04", "2027-05-04"])
    expect([...g.values()].every((x) => ymdhm(x[0].at).endsWith("00:00"))).toBe(true)
    const next = spawnNext({ ...n, status: "done" }, 9)!
    expect([next.id, ymdhm(next.at!)]).toEqual(["m~20261004", "2026-10-04 00:00"])
  })
  it("a time picked on the short day, and ‹ › over it", () => {
    set()
    const day = new Date(2026, 9, 4).getTime()
    expect(ymdhm(planAt({ day, time: 10 * 60 + 30 }))).toBe("2026-10-04 10:30")
    expect(ymdhm(withPlan({ id: "x", body: "x", created: 1, updated: 1 }, { day, time: 23 * 60 + 55 }, 2).at!)).toBe("2026-10-04 23:55")
    const today = new Date(2026, 9, 1).getTime()
    expect(ymdhm(stepDate("day", new Date(2026, 9, 3).getTime(), 1, today))).toBe("2026-10-04 00:00")
    expect(ymdhm(stepDate("day", day, 1, today))).toBe("2026-10-05 00:00")
    expect(ymdhm(stepDate("week", new Date(2026, 8, 29).getTime(), 1, today))).toBe("2026-10-06 00:00")
  })
})

describe("Santiago: the clocks change at midnight, so 6 Sep 2026 has no 00:00", () => {
  const set = () => expect(zone("America/Santiago")).toBe(180)
  it("the day starts at 01:00 there, and the day after is the next day all the same", () => {
    set()
    const sat = new Date(2026, 8, 5).getTime()
    const sun = nextAt(sat, { every: "day" })
    expect(ymdhm(sun)).toBe("2026-09-06 01:00")
    expect(ymdhm(nextAt(sun, { every: "day" }))).toBe("2026-09-07 00:00")
    expect(ymdhm(nextAt(new Date(2026, 7, 30).getTime(), { every: "week" }))).toBe("2026-09-06 01:00")
    expect(ymdhm(nextAt(new Date(2026, 7, 6).getTime(), { every: "month" }))).toBe("2026-09-06 01:00")
    expect(ymdhm(nextAt(nextAt(new Date(2026, 7, 6).getTime(), { every: "month" }), { every: "month" }))).toBe("2026-10-06 00:00")
  })
})
