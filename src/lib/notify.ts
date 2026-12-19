/**
 * The phone's own reminders (Android; iPhone works the same way): LOCAL notifications set on the device for the alerts
 * still to ring (lib/alerts: upcoming), set again whenever the notes change. No push server: the email (api/alerts.py)
 * is what reaches a phone without the app.
 * A notification has Done / Tomorrow / Open ("ahead of its day": Done / Open). Each button brings the app up and the
 * app does the rest (ui/Alerts): a button that works without opening the app would need a task that runs with the
 * app closed, without the notes loaded or signed in.
 * expo-notifications is a native part: an app built before it was added has none, and then nothing here does anything.
 * The web has its own (notify.web.ts).
 */
import { Platform } from "react-native"
import { onItsDay, readRingData, ringData, ringText, type Ring, type RingData } from "./alerts"
import { STRINGS, type Lang } from "./i18n"

type Mod = typeof import("expo-notifications")
let N: Mod | null = null
try {
  N = require("expo-notifications") as Mod
} catch {
  N = null
}

/** can this app notify at all: "granted", "ask" (not yet), "denied" (turned off in the phone's settings), "none" (no way) */
export type Permission = "granted" | "ask" | "denied" | "none"
export type Action = "done" | "later" | "open"
export type Response = { action: Action; data: RingData; id: string }

const CHANNEL = "reminders"
let readyFor = ""

/** the channel (Android asks for leave only once one is there) and the buttons, in the app's language */
async function setup(lang: Lang) {
  if (!N || readyFor === lang) return
  const a = STRINGS[lang].alert
  N.setNotificationHandler({ handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }) })
  if (Platform.OS === "android") await N.setNotificationChannelAsync(CHANNEL, { name: a.channel, importance: N.AndroidImportance.HIGH })
  const up = { opensAppToForeground: true }
  await N.setNotificationCategoryAsync("orbit_due", [
    { identifier: "done", buttonTitle: a.done, options: up },
    { identifier: "later", buttonTitle: a.later, options: up },
    { identifier: "open", buttonTitle: a.open, options: up },
  ])
  await N.setNotificationCategoryAsync("orbit_ahead", [
    { identifier: "done", buttonTitle: a.done, options: up },
    { identifier: "open", buttonTitle: a.open, options: up },
  ])
  readyFor = lang
}

/** may it notify? `ask` = ask now if it may still be asked (the first time an alert is picked) */
export async function permission(ask: boolean, lang: Lang): Promise<Permission> {
  if (!N) return "none"
  try {
    await setup(lang)
    let p = await N.getPermissionsAsync()
    if (!p.granted && ask && p.canAskAgain) p = await N.requestPermissionsAsync()
    return p.granted ? "granted" : p.canAskAgain ? "ask" : "denied"
  } catch {
    return "none"
  }
}

let last = ""
/** set the notifications for these alerts (and none other). `key` = the same list as last time: nothing to do */
export async function schedule(rings: readonly Ring[], key: string, lang: Lang): Promise<void> {
  if (!N || key === last) return
  if ((await permission(false, lang)) !== "granted") return
  last = key
  try {
    await N.cancelAllScheduledNotificationsAsync()
    for (const r of rings) {
      const { title, body } = ringText(r.note, r.at, lang)
      await N.scheduleNotificationAsync({
        identifier: r.key,
        content: { title, body, data: ringData(r), categoryIdentifier: onItsDay(r) ? "orbit_due" : "orbit_ahead" },
        trigger: { type: N.SchedulableTriggerInputTypes.DATE, date: r.at, channelId: CHANNEL },
      })
    }
  } catch {
    last = "" // try again the next time
  }
}

const ACTIONS: Record<string, Action> = { done: "done", later: "later", open: "open" }
const seen = new Set<string>()

/** the buttons pressed on a notification (and a tap on it = Open), also the one that started the app */
export function onResponse(f: (r: Response) => void): () => void {
  if (!N) return () => {}
  const mod = N
  const handle = (res: import("expo-notifications").NotificationResponse | null) => {
    if (!res) return
    const req = res.notification.request, once = `${req.identifier}|${res.actionIdentifier}|${res.notification.date}`
    if (seen.has(once)) return
    seen.add(once)
    const data = readRingData(req.content.data)
    mod.clearLastNotificationResponseAsync().catch(() => {})
    if (data) f({ action: ACTIONS[res.actionIdentifier] ?? "open", data, id: req.identifier })
  }
  mod.getLastNotificationResponseAsync().then(handle, () => {})
  const sub = mod.addNotificationResponseReceivedListener(handle)
  return () => sub.remove()
}

/** take a notification off the list once its button has been dealt with */
export const dismiss = (id: string) => { N?.dismissNotificationAsync(id).catch(() => {}) }
