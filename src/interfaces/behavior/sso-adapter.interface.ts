import { ISsoAuthResult } from '../data/sso-auth-result.interface';
import { ISsoAuthRequest } from '../data/sso-auth-request.interface';
import { ISsoCallbackRequest } from '../data/sso-callback-request.interface';

/**
 * Defines the contract for an SSO adapter.
*/
export interface ISsoAdapter {
  /**
   * Generates an authorization request for the identity provider.
   * @param sessionBinding A unique identifier for the current session, used to bind the authorization request to the session.
   */
  getAuthorizationRequest(
    sessionBinding: string,
  ): Promise<ISsoAuthRequest>;

  /**
   * Processes and validates the identity provider callback.
   * @param request The callback request received from the identity provider, containing authorization data.
   * @param sessionBinding A unique identifier for the current session, used to bind the callback to the session.
   */
  handleCallback(
    request: ISsoCallbackRequest,
    sessionBinding: string,
  ): Promise<ISsoAuthResult>;
}