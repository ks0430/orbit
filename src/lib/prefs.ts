/** small settings and the draft (AsyncStorage: localStorage on web); tokens go to secure storage, see auth.ts */
import AsyncStorage from "@react-native-async-storage/async-storage"

export const prefs = {
  get: (k: string) => AsyncStorage.getItem(`orbit.${k}`),
  set: (k: string, v: string | null) => (v == null ? AsyncStorage.removeItem(`orbit.${k}`) : AsyncStorage.setItem(`orbit.${k}`, v)),
  /** the web can read a setting at once (AsyncStorage is localStorage there), so a page opens as it was left instead of
   *  drawing the defaults first and the saved choice a moment later; the apps get null and wait for `get` */
  peek: (k: string): string | null => {
    try { return typeof localStorage === "undefined" ? null : localStorage.getItem(`orbit.${k}`) } catch { return null }
  },
}
