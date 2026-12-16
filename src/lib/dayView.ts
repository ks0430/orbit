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
