import { SsoProtocol } from '../../core/types/sso.enums';

/**
 * Defines the base configuration and specific protocol configurations for SSO providers.
 */
export interface ISsoProviderBaseConfig {
  /**
   * The unique name identifying the SSO provider.
   */
  name: string;
  /**
   * The protocol used by the SSO provider (e.g., OpenID Connect, SAML).
   */
  protocol: SsoProtocol;
}

/**
 * Defines the configuration for an OpenID Connect (OIDC) SSO provider.
 */
export interface ISsoOidcConfig extends ISsoProviderBaseConfig {
  /**
   * The protocol for this SSO provider, which is OpenID Connect.
   */
  protocol: SsoProtocol.OPENID_CONNECT;
  /**
   * The issuer URL of the OpenID Connect provider.
   */
  issuer: string;
  /**
   * The client ID registered with the OpenID Connect provider.
   */
  clientId: string;
  /**
   * The client secret associated with the client ID.
   */
  clientSecret: string;
  /**
   * The redirect URI to which the OpenID Connect provider will send the authentication response.
   */
  redirectUri: string;
  /**
   * The scopes requested from the OpenID Connect provider.
   */
  scopes?: string[];
}

/**
 * Defines the configuration for a SAML SSO provider.
 */
export interface ISsoSamlConfig extends ISsoProviderBaseConfig {
  /**
   * The protocol for this SSO provider, which is SAML.
   */
  protocol: SsoProtocol.SAML;
  /**
   * The entry point URL of the SAML identity provider.
   */
  entryPoint: string;
  /**
   * The issuer of the SAML identity provider.
   */
  issuer: string;
  /**
   * The callback URL to which the SAML identity provider will send the authentication response.
   */
  callbackUrl: string;
  /**
   * The certificate of the SAML identity provider used to verify the SAML response.
   */
  cert: string;
}

/**
 * Represents the union type for all supported SSO provider configurations.
 */
export type ISsoProviderConfig =
  | ISsoOidcConfig
  | ISsoSamlConfig;