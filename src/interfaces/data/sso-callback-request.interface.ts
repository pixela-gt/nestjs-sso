/**
 * Interface and type definitions for callback requests
 * received from the Identity Provider during the SSO flow.
 */

export interface ISsoCallbackRequest {
  /**
   * Query parameters received in the callback.
   */
  query?: Record<string, unknown>;

  /**
   * Body parameters received in the callback.
   */
  body?: Record<string, unknown>;
}