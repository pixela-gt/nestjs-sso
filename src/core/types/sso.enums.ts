export enum SsoProtocol {
  OAUTH2 = "oauth2",
  SAML = "saml",
  OPENID_CONNECT = "openid_connect"
}


/**
 * Supported HTTP methods for SSO authorization requests.
 */

export enum SsoHttpMethod {
  GET = 'GET',
  POST = 'POST',
}