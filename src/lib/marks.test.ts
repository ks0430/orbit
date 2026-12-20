import { describe, expect, it } from "vitest"
import { record, EMPTY, move, what } from "./history"
import {
  cleanMark, covers, crossedOn, daysBetween, fromServer, isRange, marksOn, MARK_ICONS, oneEmoji, runOf, takes, toggledDay, weekBands, type DayMark, type DayState,
} from "./marks"
import { demoDays, demoMarks } from "./demo"

const m = (id: string, from: string, more: Partial<DayMark> = {}): DayMark => ({ id, name: id, icon: "gift", from, updated: 1, ...more })
const xmas = m("break", "2026-12-24", { to: "2027-01-03", icon: "tree" })
const week = (first: string) => Array.from({ length: 7 }, (_, i) => { const d = new Date(first + "T00:00:00"); d.setDate(d.getDate() + i); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` })

describe("ranges", () => {
  it("a one-day mark stands on its day only", () => {
    const c = m("c", "2026-12-25")
    expect(covers(c, "2026-12-25")).toBe(true)
    expect(covers(c, "2026-12-24")).toBe(false)
    expect(covers(c, "2027-12-25")).toBe(false)
    expect(isRange(c)).toBe(false)
  })
  it("a band runs over the year's end, both ends in", () => {
    expect(["2026-12-23", "2026-12-24", "2026-12-31", "2027-01-01", "2027-01-03", "2027-01-04"].map((k) => covers(xmas, k))).toEqual([false, true, true, true, true, false])
    expect(isRange(xmas)).toBe(true)
    expect(daysBetween("2026-12-24", "2027-01-03")).toBe(10)
  })
  it("a yearly one comes back every year, never before its first", () => {
    const y = { ...xmas, yearly: true }
    expect(covers(y, "2027-12-28")).toBe(true)
    expect(covers(y, "2028-01-02")).toBe(true)
    expect(covers(y, "2027-06-01")).toBe(false)
    expect(covers(y, "2025-12-28")).toBe(false)
    expect(runOf(y, "2028-01-02")).toEqual({ start: "2027-12-24", end: "2028-01-03" })
    const bday = m("b", "2026-03-09", { yearly: true })
    expect(covers(bday, "2030-03-09")).toBe(true)
    expect(covers(bday, "2030-03-10")).toBe(false)
  })
  it("a deleted mark stands nowhere", () => {
    expect(covers({ ...xmas, deleted: true }, "2026-12-25")).toBe(false)
  })
  it("one-day marks come before the bands on a day", () => {
    const c = m("christmas", "2026-12-25")
    expect(marksOn([xmas, c, m("other", "2026-12-26")], "2026-12-25").map((x) => x.id)).toEqual(["christmas", "break"])
  })
})

describe("weekBands", () => {
  it("cuts a band into the weeks it crosses, with its ends where they are", () => {
    const a = weekBands([xmas], week("2026-12-21")), b = weekBands([xmas], week("2026-12-28")), c = weekBands([xmas], week("2027-01-04"))
    expect(a.bands.map(({ start, end, head, tail }) => [start, end, head, tail])).toEqual([[3, 6, true, false]])
    expect(b.bands.map(({ start, end, head, tail }) => [start, end, head, tail])).toEqual([[0, 6, false, true]])
    expect(c.bands).toEqual([])
  })
  it("bands that meet go on lanes of their own; those that don't share one", () => {
    const one = m("one", "2026-12-21", { to: "2026-12-23" }), two = m("two", "2026-12-22", { to: "2026-12-27" }), three = m("three", "2026-12-25", { to: "2026-12-26" })
    const { bands, lanes } = weekBands([one, two, three], week("2026-12-21"))
    expect(lanes).toBe(2)
    expect(Object.fromEntries(bands.map((b) => [b.mark.id, b.lane]))).toEqual({ one: 0, two: 1, three: 0 })
  })
  it("one-day marks are no bands", () => {
    expect(weekBands([m("c", "2026-12-25")], week("2026-12-21")).lanes).toBe(0)
  })
})

describe("crossing off", () => {
  const today = "2026-12-15"
  it("the days that passed are crossed by themselves while the setting is on", () => {
    expect(crossedOn("2026-12-14", today, {}, true)).toBe(true)
    expect(crossedOn("2026-12-15", today, {}, true)).toBe(false)
    expect(crossedOn("2026-12-14", today, {}, false)).toBe(false)
  })
  it("by hand wins, both ways, and a deleted day state counts for nothing", () => {
    const days: Record<string, DayState> = { "2026-12-14": { id: "2026-12-14", crossed: false, updated: 1 }, "2026-12-20": { id: "2026-12-20", crossed: true, updated: 1 }, "2026-12-10": { id: "2026-12-10", crossed: false, updated: 1, deleted: true } }
    expect(crossedOn("2026-12-14", today, days, true)).toBe(false)
    expect(crossedOn("2026-12-20", today, days, true)).toBe(true)
    expect(crossedOn("2026-12-10", today, days, true)).toBe(true)
  })
  it("the toggle writes the other way round, and keeps nothing by hand where the setting agrees", () => {
    expect(toggledDay("2026-12-14", today, {}, true, 5)).toEqual({ id: "2026-12-14", crossed: false, updated: 5 })
    expect(toggledDay("2026-12-20", today, {}, true, 5)).toEqual({ id: "2026-12-20", crossed: true, updated: 5 })
    const back = { "2026-12-14": { id: "2026-12-14", crossed: false, updated: 5 } }
    expect(toggledDay("2026-12-14", today, back, true, 6)).toEqual({ id: "2026-12-14", updated: 6 })
    expect(toggledDay("2026-12-14", today, {}, false, 5)).toEqual({ id: "2026-12-14", crossed: true, updated: 5 })
  })
})

describe("icons and emoji", () => {
  it("21 line icons, the picker's three rows", () => expect(MARK_ICONS.length).toBe(21))
  it("one emoji is taken from what is typed; words are not emoji", () => {
    expect(oneEmoji("🎄")).toBe("🎄")
    expect(oneEmoji(" 🎂🎉")).toBe("🎂")
    expect(oneEmoji("👨‍👩‍👧")).toBe("👨‍👩‍👧")
    expect(oneEmoji("🇦🇺")).toBe("🇦🇺")
    expect(oneEmoji("❤️")).toBe("❤️")
    expect(oneEmoji("abc")).toBe(null)
    expect(oneEmoji("")).toBe(null)
  })
  it("cleanMark keeps a mark tidy", () => {
    expect(cleanMark(m("a", "2026-12-25", { name: "  " + "x".repeat(80), icon: "nonsense", to: "2026-12-20", color: "red", yearly: false }))).toEqual({ id: "a", name: "x".repeat(60), icon: "flag", from: "2026-12-25", updated: 1 })
    expect(cleanMark(m("a", "2026-12-25", { icon: "🎁", color: "#AABBCC" })).icon).toBe("🎁")
  })
})

describe("sync", () => {
  it("rows from the server become marks and days; other kinds are not ours", () => {
    expect(fromServer("mark", "m1", { name: "Xmas break", icon: "tree", from: "2026-12-24", to: "2027-01-03", color: "#6E9A7E", updated: 9, deleted: false }))
      .toEqual({ id: "m1", name: "Xmas break", icon: "tree", from: "2026-12-24", to: "2027-01-03", color: "#6E9A7E", updated: 9 })
    expect(fromServer("mark", "m2", { deleted: true, updated: 9 })).toMatchObject({ id: "m2", deleted: true })
    expect(fromServer("day", "2026-12-14", { crossed: false, updated: 3 })).toEqual({ id: "2026-12-14", crossed: false, updated: 3 })
    expect(fromServer("sticker", "s", { updated: 1 })).toBe(null)
    expect(fromServer("mark", "m3", { name: "no day", updated: 1 })).toBe(null)
  })
  it("the newer one wins", () => {
    expect(takes(undefined, { updated: 1 })).toBe(true)
    expect(takes({ updated: 5 }, { updated: 4 })).toBe(false)
    expect(takes({ updated: 5 }, { updated: 5 })).toBe(false)
    expect(takes({ updated: 5 }, { updated: 6 })).toBe(true)
  })
})

describe("undo", () => {
  it("adding, changing and removing a mark are steps of their own", () => {
    const a = m("u", "2026-12-25", { updated: 1 }), b = { ...a, name: "Christmas", updated: 2 }
    let h = record(EMPTY, { id: 1, changes: [{ kind: "mark", id: "u", after: a }] })
    h = record(h, { id: 2, changes: [{ kind: "mark", id: "u", before: a, after: b }] })
    expect(h.past.length).toBe(2)
    const back = move(h, "undo", () => b, 3)!
    expect(back.rows[0].data).toMatchObject({ name: "u" })
    expect(what(back.step)).toBe("mark")
    // crossing a day off and back
    const d = record(EMPTY, { id: 3, changes: [{ kind: "day", id: "2026-12-14", after: { id: "2026-12-14", crossed: false, updated: 1 } }] })
    expect(d.past.length).toBe(1)
  })
})

describe("demo", () => {
  it("has the Xmas break band and a past mark (crossed off by itself)", () => {
    const marks = demoMarks(), days = demoDays()
    expect(marks.find((x) => x.name === "Xmas break")).toMatchObject({ from: "2026-12-24", to: "2027-01-03" })
    expect(marks.some((x) => x.from < "2026-12-15")).toBe(true)
    expect(days).toEqual([])
  })
})
