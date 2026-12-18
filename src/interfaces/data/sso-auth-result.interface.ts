import { SsoProtocol } from "../../core/types/sso.enums";
import { ISsoTokens } from "./sso-tokens.interface";
import { ISsoUser } from "./sso-user.interface";

/**
 * Interface and type definitions for the result
 * of an successful SSO authentication attempt.
 */
export interface ISsoAuthResult {
  /**
   * Formatted and normalized user information obtained from the Identity Provider.
   */
  user: ISsoUser;

  /**
   * Identifier of the Identity Provider that authenticated the user.
   */
  provider: string;

  /**
   * SSO protocol used for the authentication, e.g., "OIDC" or "SAML".
   */
  protocol: SsoProtocol;

  /**
   * Tokens issued by the Identity Provider as part of the authentication process.
   */
  tokens?: ISsoTokens;
}