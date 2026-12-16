import Svg, { Circle, Defs, RadialGradient, Stop } from "react-native-svg"
import { useSvgId } from "./Icon"

/** Clear Glass's spheres: dark (#40454e -> #16181c) or soft white */
export function Orb({ dark, size, opacity = dark ? 1 : 0.95 }: { dark?: boolean; size: number; opacity?: number }) {
  const id = useSvgId("orb")
  return (
    <Svg width={size} height={size}>
      <Defs>
        {dark ? (
          <RadialGradient id={id} cx="38%" cy="32%" r="80%" fx="38%" fy="32%">
            <Stop offset="0" stopColor="#40454e" />
            <Stop offset="0.7" stopColor="#16181c" />
          </RadialGradient>
        ) : (
          <RadialGradient id={id} cx="35%" cy="30%" r="80%" fx="35%" fy="30%">
            <Stop offset="0" stopColor="#ffffff" />
            <Stop offset="0.6" stopColor="#d3d8e0" />
            <Stop offset="1" stopColor="#bcc3ce" />
          </RadialGradient>
        )}
      </Defs>
      <Circle cx={size / 2} cy={size / 2} r={size / 2} fill={`url(#${id})`} opacity={opacity} />
    </Svg>
  )
}
