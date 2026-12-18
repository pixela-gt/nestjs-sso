import * as oidc from 'openid-client';
import { OidcAdapter } from './oidc.adapter';
import { InMemoryTransactionStore } from '../../stores/in-memory-transaction.store';
import { ISsoOidcConfig } from '../../interfaces/config/sso-provider-config.interface';
import { SsoProtocol } from '../../core/types/sso.enums';
import { IOidcTransaction } from './interfaces/oidc-transaction.interface';
import { SSO_DEFAULT_TRANSACTION_TTL } from '../../core/sso.constants';

jest.mock('openid-client', () => ({
  discovery: jest.fn(),
  randomState: jest.fn(),
  randomNonce: jest.fn(),
  randomPKCECodeVerifier: jest.fn(),
  calculatePKCECodeChallenge: jest.fn(),
  buildAuthorizationUrl: jest.fn(),
  authorizationCodeGrant: jest.fn(),
  enableNonRepudiationChecks: jest.fn(),
}));

const oidcMock = jest.mocked(oidc);

describe('OidcAdapter', () => {
  let adapter: OidcAdapter;
  let transactionStore: InMemoryTransactionStore;

  const state = 'test-state';
  const nonce = 'test-nonce';
  const codeVerifier = 'test-code-verifier';
  const codeChallenge = 'test-code-challenge';
  const sessionBinding = 'test-session-binding';
  const authorizationCode = 'test-authorization-code';

  const providerConfig: ISsoOidcConfig = {
    name: 'test-provider',
    protocol: SsoProtocol.OPENID_CONNECT,
    issuer: 'https://idp.example.com',
    clientId: 'test-client-id',
    clientSecret: 'test-client-secret',
    redirectUri: 'https://app.example.com/auth/callback',
  };

  const configuration = {} as oidc.Configuration;

  const authorizationUrl = new URL(
    'https://idp.example.com/authorize',
  );

  const callbackRequest = {
    query: {
      state,
      code: authorizationCode,
    },
  };

  beforeEach(() => {
    jest.resetAllMocks();
    jest.useFakeTimers();

    transactionStore = new InMemoryTransactionStore();

    adapter = new OidcAdapter(
      providerConfig,
      transactionStore,
    );

    oidcMock.discovery.mockResolvedValue(configuration);

    oidcMock.randomState.mockReturnValue(state);

    oidcMock.randomNonce.mockReturnValue(nonce);

    oidcMock.randomPKCECodeVerifier.mockReturnValue(
      codeVerifier,
    );

    oidcMock.calculatePKCECodeChallenge.mockResolvedValue(
      codeChallenge,
    );

    oidcMock.buildAuthorizationUrl.mockReturnValue(
      authorizationUrl,
    );
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('getAuthorizationRequest', () => {
    it('should return an authorization request', async () => {
      const result =
        await adapter.getAuthorizationRequest(sessionBinding);

      expect(result).toEqual({
        url: authorizationUrl.toString(),
        method: 'GET',
      });
    });

    it('should discover the provider configuration', async () => {
      await adapter.getAuthorizationRequest(sessionBinding);

      expect(oidcMock.discovery).toHaveBeenCalledWith(
        new URL(providerConfig.issuer),
        providerConfig.clientId,
        providerConfig.clientSecret,
        undefined,
        {
          execute: [oidcMock.enableNonRepudiationChecks],
        },
      );
    });

    it('should generate the authorization parameters', async () => {
      await adapter.getAuthorizationRequest(sessionBinding);

      expect(oidcMock.randomState).toHaveBeenCalledTimes(1);

      expect(oidcMock.randomNonce).toHaveBeenCalledTimes(1);

      expect(
        oidcMock.randomPKCECodeVerifier,
      ).toHaveBeenCalledTimes(1);

      expect(
        oidcMock.calculatePKCECodeChallenge,
      ).toHaveBeenCalledWith(codeVerifier);

      expect(
        oidcMock.buildAuthorizationUrl,
      ).toHaveBeenCalledWith(configuration, {
        redirect_uri: providerConfig.redirectUri,
        response_type: 'code',
        scope: 'openid profile email',
        state,
        nonce,
        code_challenge: codeChallenge,
        code_challenge_method: 'S256',
      });
    });

    it('should include the openid scope when custom scopes are provided', async () => {
      const customAdapter = new OidcAdapter(
        {
          ...providerConfig,
          scopes: ['email', 'custom-scope'],
        },
        transactionStore,
      );

      await customAdapter.getAuthorizationRequest(
        sessionBinding,
      );

      expect(
        oidcMock.buildAuthorizationUrl,
      ).toHaveBeenCalledWith(
        configuration,
        expect.objectContaining({
          scope: 'openid email custom-scope',
        }),
      );
    });

    it('should not duplicate scopes', async () => {
      const customAdapter = new OidcAdapter(
        {
          ...providerConfig,
          scopes: ['openid', 'email', 'email'],
        },
        transactionStore,
      );

      await customAdapter.getAuthorizationRequest(
        sessionBinding,
      );

      expect(
        oidcMock.buildAuthorizationUrl,
      ).toHaveBeenCalledWith(
        configuration,
        expect.objectContaining({
          scope: 'openid email',
        }),
      );
    });

    it('should save the authentication transaction', async () => {
      const saveSpy = jest.spyOn(transactionStore, 'save');

      await adapter.getAuthorizationRequest(sessionBinding);

      const expectedTransaction: IOidcTransaction = {
        state,
        nonce,
        codeVerifier,
      };

      expect(saveSpy).toHaveBeenCalledWith(
        expect.any(String),
        expectedTransaction,
        SSO_DEFAULT_TRANSACTION_TTL,
      );

      const transactionKey = saveSpy.mock.calls[0][0];

      expect(
        await transactionStore.get(transactionKey),
      ).toEqual(expectedTransaction);

      expect(transactionKey).not.toContain(sessionBinding);
    });

    it('should reject an empty session binding', async () => {
      const saveSpy = jest.spyOn(transactionStore, 'save');

      await expect(
        adapter.getAuthorizationRequest(''),
      ).rejects.toThrow('SSO session binding is required');

      expect(saveSpy).not.toHaveBeenCalled();
    });

    it('should reuse the discovered configuration', async () => {
      await adapter.getAuthorizationRequest(sessionBinding);
      await adapter.getAuthorizationRequest(sessionBinding);

      expect(oidcMock.discovery).toHaveBeenCalledTimes(1);
    });

    it('should reuse an ongoing discovery request', async () => {
      await Promise.all([
        adapter.getAuthorizationRequest(sessionBinding),
        adapter.getAuthorizationRequest(sessionBinding),
      ]);

      expect(oidcMock.discovery).toHaveBeenCalledTimes(1);
    });

    it('should retry discovery after a failed attempt', async () => {
      oidcMock.discovery.mockRejectedValueOnce(
        new Error('Discovery failed'),
      );

      await expect(
        adapter.getAuthorizationRequest(sessionBinding),
      ).rejects.toThrow('Discovery failed');

      await expect(
        adapter.getAuthorizationRequest(sessionBinding),
      ).resolves.toEqual({
        url: authorizationUrl.toString(),
        method: 'GET',
      });

      expect(oidcMock.discovery).toHaveBeenCalledTimes(2);
    });

    it.each([
      'https://app.example.com/callback?foo=bar',
      'https://app.example.com/callback#fragment',
    ])('should reject an invalid redirect URI: %s', async (redirectUri) => {
      const invalidAdapter = new OidcAdapter(
        {
          ...providerConfig,
          redirectUri,
        },
        transactionStore,
      );

      await expect(
        invalidAdapter.getAuthorizationRequest(sessionBinding),
      ).rejects.toThrow(
        'OIDC redirect URI must not contain query parameters or fragments',
      );
    });
  });

  describe('handleCallback', () => {
    const claims = {
      sub: 'external-user-id',
      email: 'user@example.com',
      email_verified: true,
      given_name: 'Test',
      family_name: 'User',
      name: 'Test User',
    };

    const tokenResponse = {
      access_token: 'test-access-token',
      refresh_token: 'test-refresh-token',
      id_token: 'test-id-token',
      token_type: 'Bearer',
      expires_in: 3600,
      scope: 'openid profile email',
      claims: jest.fn(),
      expiresIn: jest.fn(),
    };

    beforeEach(() => {
      tokenResponse.claims.mockReturnValue(claims);
      tokenResponse.expiresIn.mockReturnValue(3600);

      oidcMock.authorizationCodeGrant.mockResolvedValue(
        tokenResponse as unknown as Awaited<
          ReturnType<typeof oidc.authorizationCodeGrant>
        >,
      );
    });

    it('should process a valid authentication callback', async () => {
      await adapter.getAuthorizationRequest(sessionBinding);

      const result = await adapter.handleCallback(
        callbackRequest,
        sessionBinding,
      );

      expect(result.provider).toBe(providerConfig.name);

      expect(result.protocol).toBe(
        SsoProtocol.OPENID_CONNECT,
      );

      expect(result.user.id).toBe(claims.sub);
    });

    it('should exchange the authorization code using the stored transaction', async () => {
      await adapter.getAuthorizationRequest(sessionBinding);

      await adapter.handleCallback(
        callbackRequest,
        sessionBinding,
      );

      const expectedCallbackUrl = new URL(
        providerConfig.redirectUri,
      );

      expectedCallbackUrl.searchParams.set('state', state);

      expectedCallbackUrl.searchParams.set(
        'code',
        authorizationCode,
      );

      expect(
        oidcMock.authorizationCodeGrant,
      ).toHaveBeenCalledWith(
        configuration,
        expectedCallbackUrl,
        {
          pkceCodeVerifier: codeVerifier,
          expectedState: state,
          expectedNonce: nonce,
          idTokenExpected: true,
        },
      );
    });

    it('should normalize the user identity', async () => {
      await adapter.getAuthorizationRequest(sessionBinding);

      const result = await adapter.handleCallback(
        callbackRequest,
        sessionBinding,
      );

      expect(result.user).toEqual({
        id: claims.sub,
        email: claims.email,
        firstName: claims.given_name,
        lastName: claims.family_name,
        fullName: claims.name,
        attributes: claims,
      });
    });

    it('should normalize the provider tokens', async () => {
      await adapter.getAuthorizationRequest(sessionBinding);

      const result = await adapter.handleCallback(
        callbackRequest,
        sessionBinding,
      );

      expect(result.tokens).toEqual({
        accessToken: tokenResponse.access_token,
        refreshToken: tokenResponse.refresh_token,
        idToken: tokenResponse.id_token,
        tokenType: tokenResponse.token_type,
        expiresAt: new Date(Date.now() + 3_600_000),
        scopes: ['openid', 'profile', 'email'],
      });
    });

    it('should allow missing optional user claims', async () => {
      tokenResponse.claims.mockReturnValue({
        sub: 'external-user-id',
      });

      await adapter.getAuthorizationRequest(sessionBinding);

      const result = await adapter.handleCallback(
        callbackRequest,
        sessionBinding,
      );

      expect(result.user.id).toBe('external-user-id');
      expect(result.user.email).toBeUndefined();
      expect(result.user.firstName).toBeUndefined();
      expect(result.user.lastName).toBeUndefined();
      expect(result.user.fullName).toBeUndefined();
    });

    it.each([undefined, {}, { sub: '' }, { sub: 123 }])(
      'should reject invalid identity claims: %j',
      async (invalidClaims) => {
        tokenResponse.claims.mockReturnValue(invalidClaims);

        await adapter.getAuthorizationRequest(sessionBinding);

        await expect(
          adapter.handleCallback(
            callbackRequest,
            sessionBinding,
          ),
        ).rejects.toThrow(
          'Invalid or missing subject in ID token claims',
        );
      },
    );

    it.each([undefined, '', 123, ['state-1', 'state-2']])(
      'should reject an invalid state: %j',
      async (invalidState) => {
        await expect(
          adapter.handleCallback(
            {
              query: {
                state: invalidState,
                code: authorizationCode,
              },
            },
            sessionBinding,
          ),
        ).rejects.toThrow(
          'Missing or invalid OIDC state',
        );

        expect(
          oidcMock.authorizationCodeGrant,
        ).not.toHaveBeenCalled();
      },
    );

    it.each([undefined, '', 123, ['code-1', 'code-2']])(
      'should reject an invalid authorization code: %j',
      async (invalidCode) => {
        await expect(
          adapter.handleCallback(
            {
              query: {
                state,
                code: invalidCode,
              },
            },
            sessionBinding,
          ),
        ).rejects.toThrow(
          'Missing or invalid OIDC authorization code',
        );

        expect(
          oidcMock.authorizationCodeGrant,
        ).not.toHaveBeenCalled();
      },
    );

    it('should reject a nonexistent transaction', async () => {
      await expect(
        adapter.handleCallback(
          callbackRequest,
          sessionBinding,
        ),
      ).rejects.toThrow(
        'Invalid or expired OIDC transaction',
      );

      expect(
        oidcMock.authorizationCodeGrant,
      ).not.toHaveBeenCalled();
    });

    it('should reject an expired transaction', async () => {
      await adapter.getAuthorizationRequest(sessionBinding);

      jest.advanceTimersByTime(
        SSO_DEFAULT_TRANSACTION_TTL * 1000,
      );

      await expect(
        adapter.handleCallback(
          callbackRequest,
          sessionBinding,
        ),
      ).rejects.toThrow(
        'Invalid or expired OIDC transaction',
      );

      expect(
        oidcMock.authorizationCodeGrant,
      ).not.toHaveBeenCalled();
    });

    it('should reject an incorrect session binding', async () => {
      await adapter.getAuthorizationRequest(sessionBinding);

      await expect(
        adapter.handleCallback(
          callbackRequest,
          'incorrect-session-binding',
        ),
      ).rejects.toThrow(
        'Invalid or expired OIDC transaction',
      );

      expect(
        oidcMock.authorizationCodeGrant,
      ).not.toHaveBeenCalled();

      // The original transaction must remain available.
      await expect(
        adapter.handleCallback(
          callbackRequest,
          sessionBinding,
        ),
      ).resolves.toBeDefined();
    });

    it('should reject a reused callback', async () => {
      await adapter.getAuthorizationRequest(sessionBinding);

      await adapter.handleCallback(
        callbackRequest,
        sessionBinding,
      );

      await expect(
        adapter.handleCallback(
          callbackRequest,
          sessionBinding,
        ),
      ).rejects.toThrow(
        'Invalid or expired OIDC transaction',
      );

      expect(
        oidcMock.authorizationCodeGrant,
      ).toHaveBeenCalledTimes(1);
    });

    it('should allow only one concurrent callback', async () => {
      await adapter.getAuthorizationRequest(sessionBinding);

      const results = await Promise.allSettled([
        adapter.handleCallback(
          callbackRequest,
          sessionBinding,
        ),
        adapter.handleCallback(
          callbackRequest,
          sessionBinding,
        ),
      ]);

      expect(
        results.filter(
          (result) => result.status === 'fulfilled',
        ),
      ).toHaveLength(1);

      expect(
        results.filter(
          (result) => result.status === 'rejected',
        ),
      ).toHaveLength(1);

      expect(
        oidcMock.authorizationCodeGrant,
      ).toHaveBeenCalledTimes(1);
    });

    it('should propagate authorization grant errors', async () => {
      const error = new Error('Invalid ID token signature');

      oidcMock.authorizationCodeGrant.mockRejectedValueOnce(
        error,
      );

      await adapter.getAuthorizationRequest(sessionBinding);

      await expect(
        adapter.handleCallback(
          callbackRequest,
          sessionBinding,
        ),
      ).rejects.toBe(error);
    });

    it('should not restore a consumed transaction after a grant failure', async () => {
      oidcMock.authorizationCodeGrant.mockRejectedValueOnce(
        new Error('Token exchange failed'),
      );

      await adapter.getAuthorizationRequest(sessionBinding);

      await expect(
        adapter.handleCallback(
          callbackRequest,
          sessionBinding,
        ),
      ).rejects.toThrow('Token exchange failed');

      await expect(
        adapter.handleCallback(
          callbackRequest,
          sessionBinding,
        ),
      ).rejects.toThrow(
        'Invalid or expired OIDC transaction',
      );
    });

    it('should reject malformed parameters without consuming the transaction', async () => {
      await adapter.getAuthorizationRequest(sessionBinding);

      await expect(
        adapter.handleCallback(
          {
            query: {
              ...callbackRequest.query,
              iss: ['issuer-1', 'issuer-2'],
            },
          },
          sessionBinding,
        ),
      ).rejects.toThrow(
        'Invalid OIDC callback parameter "iss"',
      );

      await expect(
        adapter.handleCallback(
          callbackRequest,
          sessionBinding,
        ),
      ).resolves.toBeDefined();
    });

    it('should reject a callback containing both code and error', async () => {
      await expect(
        adapter.handleCallback(
          {
            query: {
              state,
              code: authorizationCode,
              error: 'access_denied',
            },
          },
          sessionBinding,
        ),
      ).rejects.toThrow('Invalid OIDC error response');

      expect(
        oidcMock.authorizationCodeGrant,
      ).not.toHaveBeenCalled();
    });

    it('should propagate provider authorization errors', async () => {
      const error = new Error('access_denied');

      oidcMock.authorizationCodeGrant.mockRejectedValueOnce(
        error,
      );

      await adapter.getAuthorizationRequest(sessionBinding);

      await expect(
        adapter.handleCallback(
          {
            query: {
              state,
              error: 'access_denied',
            },
          },
          sessionBinding,
        ),
      ).rejects.toBe(error);

      expect(
        oidcMock.authorizationCodeGrant,
      ).toHaveBeenCalledTimes(1);
    });
  });
});