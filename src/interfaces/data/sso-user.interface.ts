/** 
 * Interface and type definitions for representing a processed user info object
 * after being authenticated via the Identity Provider in the SSO flow.
 */

export interface ISsoUser {
  /**
   * Unique identifier for the user within the Identity Provider's system.
   */
  id: string;

  /**
   * Email address of the user, if available.
   */
  email?: string;

  /**
   * First name of the user, if available.
   */
  firstName?: string;

  /**
   * Last name of the user, if available.
   */
  lastName?: string;

  /**
   * Full name of the user, if available.
   */
  fullName?: string;

  /**
   * Additional attributes of the user, if available.
   */
  attributes?: Record<string, unknown>;
}