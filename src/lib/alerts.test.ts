/** Reminder alerts: when they ring (any time vs a clock time; on the day, 1 hour, 1 day, 1 week before; daylight saving in
 *  Melbourne), which ones the phone keeps ready, what a notification says, and its Done / Tomorrow buttons. */
import { beforeAll, describe, expect, it } from "vitest"
import { alertAt, onItsDay, readRingData, ringData, ringsKey, ringsOn, ringText, toTomorrow, upcoming, RING_MAX } from "./alerts"
import { spawnNext, statusRows, withPlan, withoutPlan, planOf, isFreshNext } from "./plan"
import { withStatus, type Note } from "./notes"

// before any date is made (the lists below are made when the file is read)
process.env.TZ = "Australia/Melbourne"

const ymdhm = (t: number | null) => { if (t == null) return null; const d = new Date(t), p = (x: number) => String(x).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}` }
const at = (y: number, m: number, d: number, h = 0, mi = 0) => new Date(y, m - 1, d, h, mi).getTime()
const note = (x: Partial<Note>): Note => ({ id: "n1", body: "Water bill\nmore", created: at(2026, 12, 1, 8), updated: 1, status: "todo", ...x })

beforeAll(() => {
  expect(new Date(2026, 0, 1).getTimezoneOffset()).toBe(-660)
})

describe("when an alert rings", () => {
  it("any time: on the day at 9:00, a day / a week before at 9:00", () => {
    const n = note({ at: at(2026, 12, 22), alert: "day" })
    expect(ymdhm(alertAt(n))).toBe("2026-12-22 09:00")
    expect(ymdhm(alertAt({ ...n, alert: "1d" }))).toBe("2026-12-21 09:00")
    expect(ymdhm(alertAt({ ...n, alert: "1w" }))).toBe("2026-12-15 09:00")
    // an hour before a note without a time (the sheet does not offer it): an hour before 9:00
    expect(ymdhm(alertAt({ ...n, alert: "1h" }))).toBe("2026-12-22 08:00")
  })
  it("a clock time: on the day at that time, an hour / a day / a week before it", () => {
    const n = note({ at: at(2026, 12, 16, 10, 30), timed: true, alert: "day" })
    expect(ymdhm(alertAt(n))).toBe("2026-12-16 10:30")
    expect(ymdhm(alertAt({ ...n, alert: "1h" }))).toBe("2026-12-16 09:30")
    expect(ymdhm(alertAt({ ...n, alert: "1d" }))).toBe("2026-12-15 10:30")
    expect(ymdhm(alertAt({ ...n, alert: "1w" }))).toBe("2026-12-09 10:30")
    // an hour before 00:30 is the day before
    expect(ymdhm(alertAt({ ...n, at: at(2026, 12, 16, 0, 30), alert: "1h" }))).toBe("2026-12-15 23:30")
  })
  it("none: no alert, no day, done or deleted", () => {
    expect(alertAt(note({ at: at(2026, 12, 22) }))).toBeNull()
    expect(alertAt(note({ alert: "day" }))).toBeNull() // never given a day
    expect(alertAt(note({ at: at(2026, 12, 22), alert: "day", status: "done" }))).toBeNull()
    expect(alertAt(note({ at: at(2026, 12, 22), alert: "day", deleted: true }))).toBeNull()
    expect(alertAt(note({ at: at(2026, 12, 22), alert: "soon" as never }))).toBeNull()
  })
  it("daylight saving: a day before across 4 Oct (23 hours) and 4 Apr (25 hours) keeps the clock time", () => {
    const fwd = note({ at: at(2026, 10, 4, 10, 0), timed: true, alert: "1d" })
    expect(ymdhm(alertAt(fwd))).toBe("2026-10-03 10:00")
    expect((fwd.at! - alertAt(fwd)!) / 3600000).toBe(23)
    const back = note({ at: at(2027, 4, 4, 10, 0), timed: true, alert: "1d" })
    expect(ymdhm(alertAt(back))).toBe("2027-04-03 10:00")
    expect((back.at! - alertAt(back)!) / 3600000).toBe(25)
    // a week before, across the change: still 9:00 on the clock
    expect(ymdhm(alertAt(note({ at: at(2026, 10, 8), alert: "1w" })))).toBe("2026-10-01 09:00")
    // an hour before 3:30 on the morning the clocks go forward (2:00 → 3:00): a real hour earlier is 1:30
    expect(ymdhm(alertAt(note({ at: at(2026, 10, 4, 3, 30), timed: true, alert: "1h" })))).toBe("2026-10-04 01:30")
  })
})

describe("the alerts the phone keeps ready", () => {
  const now = at(2026, 12, 15, 12)
  const list = [
    note({ id: "a", at: at(2026, 12, 22), alert: "day" }), // 22 Dec 9:00
    note({ id: "b", at: at(2026, 12, 16, 10, 30), timed: true, alert: "1h" }), // 16 Dec 9:30
    note({ id: "c", at: at(2026, 12, 15, 9), timed: true, alert: "day" }), // passed
    note({ id: "d", at: at(2027, 6, 1), alert: "day" }), // too far ahead
    note({ id: "e", at: at(2026, 12, 20), alert: "day", status: "done" }),
    note({ id: "f", at: at(2026, 12, 20) }), // no alert
  ]
  it("soonest first, only what is still to come and near", () => {
    expect(upcoming(list, now).map((r) => r.note.id)).toEqual(["b", "a"])
    expect(upcoming(list, now)[0].key).toBe(`b@${at(2026, 12, 16, 9, 30)}`)
  })
  it("at most RING_MAX", () => {
    const many = Array.from({ length: 80 }, (_, i) => note({ id: `m${i}`, at: at(2026, 12, 16) + i * 3600000, timed: true, alert: "day" }))
    expect(upcoming(many, now)).toHaveLength(RING_MAX)
  })
  it("the same list makes the same key; a new first line or language another", () => {
    const r = upcoming(list, now)
    expect(ringsKey(r, "en")).toBe(ringsKey(upcoming([...list].reverse(), now), "en"))
    expect(ringsKey(r, "en")).not.toBe(ringsKey(r, "zh"))
    expect(ringsKey(upcoming(list.map((n) => (n.id === "a" ? { ...n, body: "Gas bill" } : n)), now), "en")).not.toBe(ringsKey(r, "en"))
  })
  it("on its day (Tomorrow fits) or ahead of it", () => {
    const [b, a] = upcoming(list, now)
    expect(onItsDay(b)).toBe(true)
    expect(onItsDay(a)).toBe(true)
    expect(onItsDay({ note: list[0], at: at(2026, 12, 21, 9) })).toBe(false)
  })
  it("its data comes back as it went", () => {
    const r = upcoming(list, now)[0]
    expect(readRingData(JSON.parse(JSON.stringify(ringData(r))))).toEqual({ id: "b", day: "2026-12-16", at: r.at })
    expect(readRingData({ id: 1 })).toBeNull()
    expect(readRingData(null)).toBeNull()
  })
})

describe("what the notification says", () => {
  const water = note({ at: at(2026, 12, 22), alert: "day", repeat: { every: "quarter" } })
  it("on the day, any time, repeating", () => {
    expect(ringText(water, at(2026, 12, 22, 9), "en")).toEqual({ title: "Water bill", body: "Due today · repeats every 3 months" })
    expect(ringText(water, at(2026, 12, 22, 9), "zh").body).toBe("今天到期 · 每 3 个月重复")
  })
  it("with a time: today, tomorrow, a week ahead", () => {
    const blood = note({ body: "Blood test (fasting)", at: at(2026, 12, 30, 8, 15), timed: true, alert: "1d" })
    expect(ringText(blood, at(2026, 12, 29, 8, 15), "en").body).toBe("Tomorrow at 08:15")
    expect(ringText(blood, at(2026, 12, 30, 7, 15), "en").body).toBe("Today at 08:15")
    expect(ringText(blood, at(2026, 12, 23, 8, 15), "en").body).toBe("Wed 30 Dec at 08:15 · in 7 days")
    expect(ringText(blood, at(2026, 12, 23, 8, 15), "zh").body).toBe("12月30日 周三 08:15 · 7 天后")
    expect(ringText({ ...blood, body: "  \n" }, at(2026, 12, 29, 8, 15), "en").title).toBe("Reminder")
  })
  it("the sheet's line: when it rings, or nothing once that has passed", () => {
    const now = at(2026, 12, 15, 12)
    expect(ringsOn(note({ at: at(2026, 12, 22), alert: "1d" }), now, "en")).toBe("Mon 21 Dec, 09:00")
    expect(ringsOn(note({ at: at(2026, 12, 15, 18), timed: true, alert: "1h" }), now, "en")).toBe("Today, 17:00")
    expect(ringsOn(note({ at: at(2026, 12, 15), alert: "day" }), now, "en")).toBeNull()
  })
})

describe("the notification's buttons", () => {
  const now = at(2026, 12, 22, 9, 2)
  it("Tomorrow: the same clock time the next day, the move in its log", () => {
    const n = note({ at: at(2026, 12, 22, 10, 30), timed: true, alert: "day" })
    const m = toTomorrow(n, now)
    expect(ymdhm(m.at!)).toBe("2026-12-23 10:30")
    expect(m.timed).toBe(true)
    expect(m.alert).toBe("day")
    expect(m.log).toEqual([{ t: now, k: "move", from: n.at }])
    expect(m.updated).toBe(now)
    expect(ymdhm(alertAt(m))).toBe("2026-12-23 10:30")
  })
  it("Tomorrow: an any-time note stays any time, at the next day's start", () => {
    const m = toTomorrow(note({ at: at(2026, 12, 22), alert: "day" }), now)
    expect(ymdhm(m.at!)).toBe("2026-12-23 00:00")
    expect(m.timed).toBeUndefined()
    expect(ymdhm(alertAt(m))).toBe("2026-12-23 09:00")
  })
  it("Tomorrow: across the clocks going forward the time on the clock stays", () => {
    const m = toTomorrow(note({ at: at(2026, 10, 3, 10), timed: true, alert: "day" }), at(2026, 10, 3, 10))
    expect(ymdhm(m.at!)).toBe("2026-10-04 10:00")
  })
  it("Tomorrow: one that is there already stays as it is", () => {
    const n = note({ at: at(2026, 12, 23, 10), timed: true, alert: "1d" })
    expect(toTomorrow(n, now)).toBe(n)
  })
  it("Done on a repeating note: the next one is made, with the same alert, and it rings on its own day", () => {
    const n = note({ at: at(2026, 12, 22), alert: "day", repeat: { every: "quarter" } })
    const rows = statusRows(n, withStatus(n, "done", now), [n], now)
    expect(rows).toHaveLength(2)
    expect(rows[1].alert).toBe("day")
    expect(ymdhm(alertAt(rows[1]))).toBe("2027-03-22 09:00")
    expect(alertAt(rows[0])).toBeNull() // the done one rings no more
  })
})

describe("the plan carries the alert", () => {
  const n = note({})
  it("saved, read back, taken off with Remove", () => {
    const p = withPlan(n, { day: at(2026, 12, 22), alert: "1d" }, 5)
    expect(p.alert).toBe("1d")
    expect(planOf(p).alert).toBe("1d")
    expect(withoutPlan(p, 6).alert).toBeUndefined()
    expect(withPlan(p, { day: at(2026, 12, 22) }, 7).alert).toBeUndefined()
  })
  it("1 hour before without a time rings on the day instead; an unknown one is dropped", () => {
    expect(withPlan(n, { day: at(2026, 12, 22), alert: "1h" }, 5).alert).toBe("day")
    expect(withPlan(n, { day: at(2026, 12, 22), time: 600, alert: "1h" }, 5).alert).toBe("1h")
    expect(withPlan(n, { day: at(2026, 12, 22), alert: "x" as never }, 5).alert).toBeUndefined()
  })
  it("the next one of a series copies it; a changed alert makes it no longer the fresh next one", () => {
    const p = withPlan(n, { day: at(2026, 12, 22), repeat: { every: "month" }, alert: "1w" }, 5)
    const next = spawnNext(p, 9)!
    expect(next.alert).toBe("1w")
    expect(isFreshNext(next, p)).toBe(true)
    expect(isFreshNext({ ...next, alert: "day" }, p)).toBe(false)
  })
})
