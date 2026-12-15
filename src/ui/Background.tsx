import { LinearGradient } from "expo-linear-gradient"
import { Platform, StyleSheet, View } from "react-native"

// web: paint the gradient + orbs once on their own GPU layer, so animating panels on top never re-paints them
const OWN_LAYER = Platform.OS === "web" ? ({ willChange: "transform", transform: [{ translateZ: 0 }] } as any) : null
import { Enter } from "./Enter"
import Svg, { Circle, Defs, RadialGradient, Stop } from "react-native-svg"

export type OrbSpec = { dark?: boolean; left?: number; right?: number; top: number; size: number }

/** one sphere: dark (#40454e -> #16181c) or soft white */
export function Orb({ dark, size }: { dark?: boolean; size: number }) {
  const id = dark ? "orbD" : "orbW"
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
      <Circle cx={size / 2} cy={size / 2} r={size / 2} fill={`url(#${id})`} opacity={dark ? 1 : 0.9} />
    </Svg>
  )
}

/** the cool grey gradient with the orbs behind the content */
export function Background({ orbs = [] }: { orbs?: OrbSpec[] }) {
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, OWN_LAYER]}>
      <LinearGradient colors={["#DFE3E9", "#C9CFD8", "#B9C0CA"]} locations={[0, 0.55, 1]} start={{ x: 0.33, y: 0 }} end={{ x: 0.67, y: 1 }} style={StyleSheet.absoluteFill} />
      {/* orbs drift in gently on each page */}
      <Enter scale={0.92} duration={520} style={StyleSheet.absoluteFill}>
        {orbs.map((o, i) => (
          <View key={i} style={{ position: "absolute", top: o.top, left: o.left, right: o.right }}>
            <Orb dark={o.dark} size={o.size} />
          </View>
        ))}
      </Enter>
    </View>
  )
}
