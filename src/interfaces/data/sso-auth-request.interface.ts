/**
 * Interface and type definitions for SSO authorization requests, including HTTP method and request details.
 */

import { SsoHttpMethod } from "../../core/types/sso.enums";

export interface ISsoAuthRequest {
  /**
   * Identity Provider authorization endpoint.
   */
  url: string;

  /**
   * HTTP method used to submit the authorization request.
   */
  method: SsoHttpMethod;

  /**
   * Form fields required for POST-based authorization requests.
   */
  formFields?: Record<string, string>;
}