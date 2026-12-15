import infra from "../../infra.json"

/** ids and URLs written by infra/setup.sh (no secrets) */
export const config = infra as {
  region: string
  api: string
  site: string
  userPoolId: string
  clientId: string
  authDomain: string
  google: boolean
}
export const COGNITO = `https://cognito-idp.${config.region}.amazonaws.com/`
