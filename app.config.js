// app.json is the base config; APP_VARIANT=development (eas.json "development" profile) makes the hot-reload dev
// build a separate app ("Orbit Dev", own package + URL scheme) so it installs next to the normal app.
const IS_DEV = process.env.APP_VARIANT === "development"

module.exports = ({ config }) => {
  if (!IS_DEV) return config
  return {
    ...config,
    name: "Orbit Dev",
    scheme: "orbit-dev",
    ios: { ...config.ios, bundleIdentifier: "com.ks0430.orbit.dev" },
    android: { ...config.android, package: "com.ks0430.orbit.dev" },
  }
}
