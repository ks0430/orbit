export const secure = {
  get: async (k: string) => localStorage.getItem(k),
  set: async (k: string, v: string | null) => (v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v)),
}
