import * as oidc from 'openid-client';
import { ISsoAdapter } from '../../interfaces/behavior/sso-adapter.interface';
import { ISsoTransactionStore } from '../../interfaces/behavior/sso-transaction-store.interface';
import { ISsoOidcConfig } from '../../interfaces/config/sso-provider-config.interface';
import { ISsoAuthRequest } from '../../interfaces/data/sso-auth-request.interface';
import { ISsoCallbackRequest } from '../../interfaces/data/sso-callback-request.interface';
import { ISsoAuthResult } from '../../interfaces/data/sso-auth-result.interface';
import { IOidcTransaction } from './interfaces/oidc-transaction.interface';
import { SSO_DEFAULT_TRANSACTION_TTL } from '../../core/sso.constants';
import { SsoHttpMethod } from '../../core/types/sso.enums';
import { createHash } from 'node:crypto';

export class OidcAdapter implements ISsoAdapter {
  private configuration?: Promise<oidc.Configuration>;

  constructor(
    private readonly config: ISsoOidcConfig,
    private readonly transactionStore: ISsoTransactionStore,
  ) {}

  /**
   * Retrieves the OIDC configuration, performing discovery if necessary.
   * Caches the configuration for subsequent calls.
   * @param sessionBinding A string used to bind the session to the authorization request.
   * @returns The OIDC configuration.
   */
  async getAuthorizationRequest(
    sessionBinding: string,
  ): Promise<ISsoAuthRequest> {
    const redirectUri = new URL(this.config.redirectUri);

    if (redirectUri.search || redirectUri.hash) {
      throw new Error(
        'OIDC redirect URI must not contain query parameters or fragments',
      );
    }

    // Initialize the OIDC configuration by performing discovery if necessary.
    const configuration = await this.getConfiguration();

    // Initialize the transaction data for the authentication request.
    const state = oidc.randomState();
    const nonce = oidc.randomNonce();
    const codeVerifier = oidc.randomPKCECodeVerifier();
    const codeChallenge =
      await oidc.calculatePKCECodeChallenge(codeVerifier);
    const scopes = [
      ...new Set(['openid', ...(this.config.scopes ?? ['profile', 'email'])]),
    ];

    // Build the authorization URL using the OIDC configuration and transaction data.
    const authorizationUrl = oidc.buildAuthorizationUrl(configuration, {
      redirect_uri: this.config.redirectUri,
      response_type: 'code',
      scope: scopes.join(' '),
      state,
      nonce,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
    });

    // Store the transaction data in the transaction store for later verification during the callback.
    const transaction: IOidcTransaction = { state, nonce, codeVerifier };
    await this.transactionStore.save(
      this.getTransactionKey(state, sessionBinding),
      transaction,
      SSO_DEFAULT_TRANSACTION_TTL,
    );

    return {
      url: authorizationUrl.toString(),
      method: SsoHttpMethod.GET,
    };
  }

  async handleCallback(
    request: ISsoCallbackRequest,
    sessionBinding: string,
  ): Promise<ISsoAuthResult> {
    // Ensure that the callback request contains the necessary query parameters for OIDC.
    const state = request.query?.state;
    const code = request.query?.code;
    const error = request.query?.error;

    // Validate the presence and format of the state parameter in the callback request.
    if (typeof state !== 'string' || !state) {
      throw new Error('Missing or invalid OIDC state');
    }

    // Validate the presence and format of the authorization code or error parameter in the callback request.
    if (error !== undefined) {
      if (
        typeof error !== 'string' ||
        !error ||
        code !== undefined
      ) {
        // If an error is present, throw an error
        throw new Error('Invalid OIDC error response');
      }
    } else if (typeof code !== 'string' || !code) {
      // If no error is present, but the authorization code is missing or invalid, throw an error.
      throw new Error('Missing or invalid OIDC authorization code');
    }


    // Build the full callback URL from the incoming request for use in the token exchange.
    const callbackUrl = this.buildCallbackUrl(request);

    // Retrieve and consume the transaction data associated with the state and session binding to ensure it is valid and has not been reused.
    const transaction =
      await this.transactionStore.consume<IOidcTransaction>(
        this.getTransactionKey(state, sessionBinding),
      );

    // If the transaction could not be retrieved, throw an error indicating an invalid or expired OIDC transaction.
    if (!transaction) {
      throw new Error('Invalid or expired OIDC transaction');
    }

    // Retrieve the OIDC provider configuration for use in the token exchange.
    const configuration = await this.getConfiguration();

    // Exchange the authorization code for tokens using the OIDC authorization code grant flow.
    const tokens = await oidc.authorizationCodeGrant(
      configuration,
      callbackUrl,
      {
        pkceCodeVerifier: transaction.codeVerifier,
        expectedState: transaction.state,
        expectedNonce: transaction.nonce,
        idTokenExpected: true,
      },
    );
    
    // Get, validate and format user information from the ID token claims.
    const claims = tokens.claims();

    if (!claims || !claims.sub || typeof claims.sub !== 'string') {
      throw new Error('Invalid or missing subject in ID token claims');
    }

    return {
      provider: this.config.name,
      protocol: this.config.protocol,
      user: {
        id: claims.sub,
        email:
          typeof claims.email === 'string'
            ? claims.email
            : undefined,
        firstName:
          typeof claims.given_name === 'string'
            ? claims.given_name
            : undefined,
        lastName:
          typeof claims.family_name === 'string'
            ? claims.family_name
            : undefined,
        fullName:
          typeof claims.name === 'string'
            ? claims.name
            : undefined,
        attributes: { ...claims },
      },
      tokens: {
        accessToken: tokens.access_token,
        refreshToken: tokens.refresh_token,
        idToken: tokens.id_token,
        tokenType: tokens.token_type,
        expiresAt:
          typeof tokens.expires_in === 'number'
            ? new Date(Date.now() + tokens.expires_in * 1000)
            : undefined,
        scopes: tokens.scope?.split(/\s+/).filter(Boolean),
      },
    };
  }

  private getConfiguration(): Promise<oidc.Configuration> {
    this.configuration ??= oidc
      .discovery(
        new URL(this.config.issuer),
        this.config.clientId,
        this.config.clientSecret,
        undefined,
        {
          execute: [oidc.enableNonRepudiationChecks],
        },
      )
      .catch((error) => {
        this.configuration = undefined;

        throw error;
      });

    return this.configuration;
  }

  /**
   * Generates a unique key for storing and retrieving the OIDC transaction
   * associated with the given state and session binding. The key is derived
   * from the provider name, state, and a SHA-256 hash of the session binding.
   * Throws an error if the session binding is missing.
   */
  private getTransactionKey(
    state: string,
    sessionBinding: string,
  ): string {
    if (!sessionBinding) {
      throw new Error('SSO session binding is required');
    }
    const bindingHash = createHash('sha256')
      .update(sessionBinding)
      .digest('hex');
    return `sso:oidc:${this.config.name}:${state}:${bindingHash}`;
  }

  /**
   * Builds the full callback URL for the OIDC authorization response by appending
   * query parameters from the incoming request to the configured redirect URI.
   * Throws an error if any parameter is missing, invalid, or duplicated.
  */
private buildCallbackUrl(
  request: ISsoCallbackRequest,
): URL {
    const callbackUrl = new URL(this.config.redirectUri);

    if (callbackUrl.search || callbackUrl.hash) {
      throw new Error(
        'OIDC redirect URI must not contain query parameters or fragments',
      );
    }

    for (const [key, value] of Object.entries(
      request.query ?? {},
    )) {
      if (typeof value !== 'string') {
        throw new Error(
          `Invalid OIDC callback parameter "${key}"`,
        );
      }

      callbackUrl.searchParams.append(key, value);
    }

    return callbackUrl;
  }
}