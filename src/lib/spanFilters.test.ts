import { describe, expect, it } from "vitest"
import { filterOf, readSpanFilters, storeSpanFilters, withSpanFilter } from "./spanFilters"
import { NO_FILTER, type Filter } from "./views"

const tag: Filter = { tags: ["trading"], statuses: [], star: false }
const todo: Filter = { tags: [], statuses: ["todo"], star: false }

describe("span filters (EV0-112)", () => {
  it("each span keeps its own filter", () => {
    let m = withSpanFilter({}, "day", tag)
    m = withSpanFilter(m, "week", todo)
    expect(filterOf(m, "day")).toEqual(tag)
    expect(filterOf(m, "week")).toEqual(todo)
    expect(filterOf(m, "month")).toEqual(NO_FILTER)
    expect(filterOf(m, undefined)).toEqual(NO_FILTER)
  })
  it("clearing one span leaves the others", () => {
    const m = withSpanFilter(withSpanFilter({ day: tag }, "week", todo), "day", NO_FILTER)
    expect(m).toEqual({ week: todo })
  })
  it("no change keeps the same map", () => {
    const m = { day: tag }
    expect(withSpanFilter(m, "day", { tags: ["Trading"], statuses: [], star: false })).toBe(m)
    expect(withSpanFilter(m, "month", NO_FILTER)).toBe(m)
  })
  it("stores and reads back", () => {
    const m = { day: tag, week: todo, files: { tags: [], statuses: [], star: true } }
    expect(readSpanFilters(storeSpanFilters(m))).toEqual(m)
    expect(storeSpanFilters({})).toBeNull()
    expect(storeSpanFilters({ day: NO_FILTER })).toBeNull()
  })
  it("first run: nothing remembered", () => {
    expect(readSpanFilters(null)).toEqual({})
    expect(readSpanFilters(undefined, NO_FILTER)).toEqual({})
  })
  it("the one filter from before becomes every span's", () => {
    const m = readSpanFilters(null, tag)
    for (const s of ["day", "week", "month", "all", "files"] as const) expect(filterOf(m, s)).toEqual(tag)
    // once something per span is stored, the old one is not read again
    expect(readSpanFilters("{}", tag)).toEqual({})
  })
  it("bad data is dropped", () => {
    expect(readSpanFilters("not json")).toEqual({})
    expect(readSpanFilters("[1]")).toEqual({})
    expect(readSpanFilters(JSON.stringify({ day: { tags: ["#a", 3], statuses: ["todo", "x"] }, year: tag, week: {} }))).toEqual({
      day: { tags: ["a"], statuses: ["todo"], star: false },
    })
  })
})
