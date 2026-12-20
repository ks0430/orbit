/** which version of Orbit is running, and a way to fetch the newest by hand (Settings > Version). Apps: the build's
 *  version and the over-the-air update it runs (expo-updates); a check downloads the newest, a restart switches to it.
 *  The web has its own file (appVersion.web.ts). */
import Constants from "expo-constants"
import * as Updates from "expo-updates"

export type VersionInfo = { version: string; build: string; at: Date | null; canUpdate: boolean }
export type CheckResult = "latest" | "ready" | "unavailable" | "failed"

export function versionInfo(): VersionInfo {
  const version = Constants.expoConfig?.version ?? "?"
  // the update's id says which code runs; the app's own copy (no update yet) is "built-in"
  const build = Updates.isEnabled && Updates.updateId && !Updates.isEmbeddedLaunch ? Updates.updateId.slice(0, 8) : "built-in"
  return { version, build, at: Updates.isEnabled ? Updates.createdAt ?? null : null, canUpdate: Updates.isEnabled && !__DEV__ }
}

export async function checkForNewest(): Promise<CheckResult> {
  if (!Updates.isEnabled || __DEV__) return "unavailable"
  try {
    const r = await Updates.checkForUpdateAsync()
    if (!r.isAvailable) return "latest"
    await Updates.fetchUpdateAsync()
    return "ready"
  } catch {
    return "failed"
  }
}

/** restart into the update just downloaded */
export async function applyNewest() {
  await Updates.reloadAsync()
}
