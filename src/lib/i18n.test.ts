import { describe, expect, it } from "vitest"
import { dates, detectLang, htmlLang, STRINGS, translateError } from "./i18n"
import { arcLine, type Note } from "./notes"

const tue = new Date(2026, 11, 15, 21, 33).getTime() // Tue 15 Dec 2026

describe("default language", () => {
  it("zh* → zh, anything else → en", () => {
    expect(detectLang(["zh-CN", "en-AU"])).toBe("zh")
    expect(detectLang(["zh-Hans-AU"])).toBe("zh")
    expect(detectLang(["zh-TW"])).toBe("zh")
    expect(detectLang(["en-AU", "zh-CN"])).toBe("en")
    expect(detectLang(["fr-FR"])).toBe("en")
    expect(detectLang([])).toBe("en")
    expect(detectLang([undefined, "zh"])).toBe("zh")
  })
  it("html lang", () => {
    expect(htmlLang("zh")).toBe("zh-Hans")
    expect(htmlLang("en")).toBe("en")
  })
})

describe("dates", () => {
  it("day titles", () => {
    expect(dates.daySmall("en", tue, true)).toBe("Today · Tuesday")
    expect(dates.daySmall("zh", tue, true)).toBe("今天 · 星期二")
    expect(dates.daySmall("zh", tue, false)).toBe("星期二")
    expect(dates.dayMonth("en", tue)).toBe("15 Dec")
    expect(dates.dayMonth("zh", tue)).toBe("12月15日")
    expect(dates.dayBar("en", tue, true)).toBe("Today")
    expect(dates.dayBar("zh", tue, true)).toBe("今天")
    expect(dates.dayBar("en", tue, false)).toBe("Tue 15 Dec")
    expect(dates.dayBar("zh", tue, false)).toBe("12月15日 周二")
    expect(dates.dayShort("en", tue, true)).toBe("Today · Tue")
    expect(dates.dayShort("zh", tue, true)).toBe("今天 · 周二")
    expect(dates.dayShort("en", tue, false)).toBe("Tue")
  })
  it("week ranges, month and year", () => {
    const a = new Date(2026, 11, 9).getTime(), b = new Date(2026, 10, 28).getTime(), c = new Date(2026, 11, 4).getTime()
    expect(dates.range("en", a, tue)).toBe("9 – 15 Dec")
    expect(dates.range("zh", a, tue)).toBe("12月9日 – 15日")
    expect(dates.range("en", b, c)).toBe("28 Nov – 4 Dec")
    expect(dates.range("zh", b, c)).toBe("11月28日 – 12月4日")
    expect(dates.month("en", tue)).toBe("December")
    expect(dates.month("zh", tue)).toBe("12月")
    expect(dates.year("zh", tue)).toBe("2026年")
    expect(dates.monthYear("en", tue)).toBe("December 2026")
    expect(dates.monthYear("zh", tue)).toBe("2026年12月")
  })
  it("the bar's date on each span, and a day inside its week", () => {
    const mon = new Date(2026, 11, 14).getTime(), sun = new Date(2026, 11, 20).getTime()
    expect(dates.dayFull("en", tue, true)).toBe("Today · Tue 15 Dec")
    expect(dates.dayFull("en", mon, false)).toBe("Mon 14 Dec")
    expect(dates.dayFull("zh", tue, true)).toBe("今天 · 12月15日 周二")
    expect(dates.range("en", mon, sun)).toBe("14 – 20 Dec")
    expect(dates.range("zh", mon, sun)).toBe("12月14日 – 20日")
    expect(dates.range("en", new Date(2026, 10, 30).getTime(), new Date(2026, 11, 6).getTime())).toBe("30 Nov – 6 Dec")
    expect(dates.monthYearShort("en", tue)).toBe("Dec 2026")
    expect(dates.monthYearShort("zh", tue)).toBe("2026年12月")
    expect(dates.weekdayShort("en", mon)).toBe("Mon")
    expect(dates.weekdayShort("zh", sun)).toBe("周日")
    expect(dates.dayInWeek("en", mon, false)).toBe("Mon 14")
    expect(dates.dayInWeek("en", tue, true)).toBe("Today · Tue 15")
    expect(dates.dayInWeek("zh", mon, false)).toBe("14日 周一")
    expect(dates.dayInWeek("zh", tue, true)).toBe("今天 · 15日 周二")
  })
  it("every string is there in both languages", () => {
    const keys = (o: object, pre = ""): string[] => Object.entries(o).flatMap(([k, v]) => (v && typeof v === "object" && !Array.isArray(v) ? keys(v, `${pre}${k}.`) : [`${pre}${k}`]))
    expect(keys(STRINGS.zh).sort()).toEqual(keys(STRINGS.en).sort())
    expect(STRINGS.en.nMore(4)).toBe("+4 more")
    expect(STRINGS.zh.nMore(4)).toBe("还有 4 条")
    expect(STRINGS.en.menuItems.timeline).toBe("Notes")
  })
  it("note stamps keep the 24 h time", () => {
    expect(dates.stamp("en", tue)).toBe("Tue 15 Dec · 21:33")
    expect(dates.stamp("zh", tue)).toBe("12月15日 周二 · 21:33")
    expect(dates.stampShort("en", tue, tue)).toBe("Tue 15 · 21:33")
    expect(dates.stampShort("zh", tue, tue)).toBe("15日 周二 · 21:33")
    expect(dates.stampShort("zh", tue, new Date(2027, 0, 2).getTime())).toBe("12月15日 周二 · 21:33")
    expect(dates.dayTime("zh", tue)).toBe("12月15日 · 21:33")
    expect(dates.letters("zh")[0]).toBe("日")
  })
})

describe("strings", () => {
  it("both languages have every key", () => {
    const keys = (o: object): string[] => Object.entries(o).flatMap(([k, v]) => (v && typeof v === "object" && !Array.isArray(v) ? keys(v).map((x) => `${k}.${x}`) : [k])).sort()
    expect(keys(STRINGS.zh)).toEqual(keys(STRINGS.en))
  })
  it("counts", () => {
    expect(STRINGS.en.selected(3)).toBe("3 selected")
    expect(STRINGS.zh.selected(3)).toBe("已选 3 条")
    expect(STRINGS.en.tags(1)).toBe("1 tag")
    expect(STRINGS.zh.thoughts(115)).toBe("115 条念头")
  })
  it("auth errors follow the language; unknown ones stay", () => {
    expect(translateError("zh", "That code didn't work")).toBe("验证码不对")
    expect(translateError("en", "That code didn't work")).toBe("That code didn't work")
    expect(translateError("zh", "Network down")).toBe("Network down")
  })
  it("the arc line follows the UI language when given", () => {
    const n: Note[] = [{ id: "a", body: "我的想法", created: tue, updated: tue }]
    expect(arcLine(n, "en")).toBe("About “我的想法”")
    expect(arcLine(n)).toBe("关于 “我的想法”")
  })
})
