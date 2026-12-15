import { useWindowDimensions } from "react-native"

/** phones (narrower than 600): chat-style layout, one slim top bar, tighter composer. Tablet / desktop keep the big titles. */
export const isPhone = (w: number) => w < 600

export function usePhone() {
  return isPhone(useWindowDimensions().width)
}
