/** the day page's views (List · Sessions · Tags · Chat) and the saved-pref migration */
export const DAY_VIEWS = ["list", "sessions", "tags", "chat"] as const
export type DayView = (typeof DAY_VIEWS)[number]

export const isDayView = (v: unknown): v is DayView => typeof v === "string" && (DAY_VIEWS as readonly string[]).includes(v)

/**
 * The view to open with: a valid URL param wins; otherwise the saved "dayView" pref. Tags used to be a Time | Tags
 * switch inside Sessions (pref "sessionsMode"), so an old "sessions" + "tags" opens as the Tags view.
 */
export function initialDayView(param: string | null | undefined, saved: string | null | undefined, sessionsMode?: string | null): DayView {
  if (isDayView(param)) return param
  if (saved === "sessions" && sessionsMode === "tags") return "tags"
  return isDayView(saved) ? saved : "list"
}

/** All's layouts (EV0-116): Coming up (the grouped page: Coming up · Important · Open · Everything) or List (every note,
 *  as the tag page shows them). Saved on the device as "allView"; anything else opens Coming up */
export const ALL_VIEWS = ["coming", "list"] as const
export type AllLayout = (typeof ALL_VIEWS)[number]
export const initialAllView = (saved: string | null | undefined): AllLayout => (saved === "list" ? "list" : "coming")
