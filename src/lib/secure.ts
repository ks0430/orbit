import * as SecureStore from "expo-secure-store"
export const secure = {
  get: (k: string) => SecureStore.getItemAsync(k),
  set: (k: string, v: string | null) => (v == null ? SecureStore.deleteItemAsync(k) : SecureStore.setItemAsync(k, v)),
}
