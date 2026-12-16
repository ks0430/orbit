import { Platform, useWindowDimensions } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

/** phones (narrower than 600): one slim top bar, the date and element scroll with the content. Wider: one top row. */
export const isPhone = (w: number) => w < 600

export function usePhone() {
  return isPhone(useWindowDimensions().width)
}

/** wide web: the element has its own column on the right, the text keeps clear of it */
export const ASIDE = 344
/** the narrowest window where a text column and the element both fit */
export const ASIDE_MIN = 900
/** measurements that depend on the window. `short` = small phones (iPhone SE): a more compact title block and bar */
export function useDims() {
  const { width: w, height: h } = useWindowDimensions()
  const inset = useSafeAreaInsets()
  const phone = isPhone(w)
  const short = phone && h - inset.top - inset.bottom < 700
  return { w, h, phone, short, barH: short ? 46 : 52, hero: short ? 128 : 176, aside: !phone && w >= ASIDE_MIN, wideWeb: Platform.OS === "web" && w >= 840 }
}
