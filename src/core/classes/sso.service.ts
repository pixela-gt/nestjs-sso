import { Inject, Injectable } from '@nestjs/common';

import { ISsoOptions } from '../../interfaces/config/sso-options.interface';
import { SSO_MODULE_OPTIONS } from '../sso.constants';
import { SsoAdapterRegistry } from './sso-adapter-registry';

import { ISsoAuthRequest } from '../../interfaces/data/sso-auth-request.interface';
import { ISsoAuthResult } from '../../interfaces/data/sso-auth-result.interface';
import { ISsoCallbackRequest } from '../../interfaces/data/sso-callback-request.interface';

/**
 * Service for handling SSO operations, including generating authorization requests and processing callback responses.
 * It ensures that the requested SSO provider is configured and delegates the actual operations to the corresponding SSO adapter.
 */
@Injectable()
export class SsoService {
  constructor(
    private readonly adapterRegistry: SsoAdapterRegistry,
  ) {}

  /**
   * Generates an authorization request for the specified SSO provider.
   * @param provider The unique name identifying the SSO provider.
   * @param sessionBinding A string used to bind the session to the authorization request.
   * @returns A promise that resolves to the SSO authorization request.
   * @throws Error if the specified provider is not configured.
   */
  async getAuthorizationRequest(
    provider: string,
    sessionBinding: string,
  ): Promise<ISsoAuthRequest> {
    const adapter = this.adapterRegistry.get(provider);

    return adapter.getAuthorizationRequest(sessionBinding);
  }

  /**
   * Handles the callback from the specified SSO provider.
   * @param provider The unique name identifying the SSO provider.
   * @param request The callback request containing authentication data.
   * @param sessionBinding A string used to bind the session to the callback handling process.
   * @returns A promise that resolves to the SSO authentication result.
   * @throws Error if the specified provider is not configured.
   */
  async handleCallback(
    provider: string,
    request: ISsoCallbackRequest,
    sessionBinding: string,
  ): Promise<ISsoAuthResult> {
    const adapter = this.adapterRegistry.get(provider);

    return adapter.handleCallback(request, sessionBinding);
  }
}