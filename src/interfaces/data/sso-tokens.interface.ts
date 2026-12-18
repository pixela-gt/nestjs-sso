/**
 * Interface and type definitions for SSO tokens used in the authentication/authorization process.
 */

export interface ISsoTokens {
  /**
   * Access token issued by the Identity Provider.
   */
  accessToken?: string;

  /**
   * Refresh token issued by the Identity Provider.
   */
  refreshToken?: string;

  /**
   * ID token issued by the Identity Provider.
   */
  idToken?: string;

  /**
   * Type of the token, typically "Bearer".
   */
  tokenType?: string;

  /**
   * Expiration time of the access token.
   */
  expiresAt?: Date;

  /**
   * Scopes associated with the access token.
   */
  scopes?: string[];
}