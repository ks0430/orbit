// Expo's Metro config, plus one rule for the web's rich writing box (ui/RichField.web.tsx, loaded only when its switch
// is on): Lexical's default entry files import their development AND production builds and pick one at run time, which
// would put both in the chunk. Ask for the one build that fits instead. Nothing else is resolved differently, and the
// apps never import Lexical.
const { getDefaultConfig } = require("expo/metro-config")

const config = getDefaultConfig(__dirname)
const LEXICAL = /^(lexical|@lexical\/.+)$/
const base = config.resolver.resolveRequest

config.resolver.resolveRequest = (context, moduleName, platform) => {
  const resolve = base ?? context.resolveRequest
  if (!LEXICAL.test(moduleName)) return resolve(context, moduleName, platform)
  const build = context.dev ? "development" : "production"
  return resolve({ ...context, unstable_conditionNames: [build, ...(context.unstable_conditionNames ?? [])] }, moduleName, platform)
}

module.exports = config
