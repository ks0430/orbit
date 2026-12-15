/** small settings and the draft (AsyncStorage: localStorage on web); tokens go to secure storage, see auth.ts */
import AsyncStorage from "@react-native-async-storage/async-storage"

export const prefs = {
  get: (k: string) => AsyncStorage.getItem(`orbit.${k}`),
  set: (k: string, v: string | null) => (v == null ? AsyncStorage.removeItem(`orbit.${k}`) : AsyncStorage.setItem(`orbit.${k}`, v)),
}
