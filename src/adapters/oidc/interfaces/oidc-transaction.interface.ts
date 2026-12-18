/**
 * Represents an OpenID Connect (OIDC) transaction, containing the necessary parameters for the authentication flow.
*/
export interface IOidcTransaction {
  /**
   * The state parameter used to maintain state between the authentication request and the callback.
   */
  state: string;
  /**
   * The nonce parameter used to associate a client session with an ID token and to mitigate replay attacks.
   */
  nonce: string;
  /**
   * The code verifier used in the PKCE (Proof Key for Code Exchange) flow to enhance security.
   */
  codeVerifier: string;
}