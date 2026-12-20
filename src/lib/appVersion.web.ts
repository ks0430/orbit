/** the web: the build's short commit and time (set by infra/deploy-web.sh); the newest is in /version.json, and a
 *  reload loads it */
export type VersionInfo = { version: string; build: string; at: Date | null; canUpdate: boolean }
export type CheckResult = "latest" | "ready" | "unavailable" | "failed"

const BUILD = process.env.EXPO_PUBLIC_BUILD_HASH || "local"
const AT = process.env.EXPO_PUBLIC_BUILD_AT

export function versionInfo(): VersionInfo {
  return { version: "web", build: BUILD, at: AT ? new Date(AT) : null, canUpdate: BUILD !== "local" }
}

export async function checkForNewest(): Promise<CheckResult> {
  if (BUILD === "local") return "unavailable"
  try {
    const r = await fetch(`/version.json?t=${Date.now()}`, { cache: "no-store" })
    if (!r.ok) return "failed"
    const v = (await r.json()) as { build?: string }
    return v.build && v.build !== BUILD ? "ready" : "latest"
  } catch {
    return "failed"
  }
}

export async function applyNewest() {
  window.location.reload()
}
