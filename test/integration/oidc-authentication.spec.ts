import { Test, TestingModule } from '@nestjs/testing';
import * as oidc from 'openid-client';

import { SsoModule } from '../../src/sso.module';
import { SsoService } from '../../src/core/classes/sso.service';
import { SsoProtocol } from '../../src/core/types/sso.enums';
import { SSO_DEFAULT_TRANSACTION_TTL } from '../../src/core/sso.constants';
import { ISsoOidcConfig } from '../../src/interfaces/config/sso-provider-config.interface';
import { InMemoryTransactionStore } from '../../src/stores/in-memory-transaction.store';

jest.mock('openid-client', () => ({
  discovery: jest.fn(),
  enableNonRepudiationChecks: jest.fn(),
  randomState: jest.fn(),
  randomNonce: jest.fn(),
  randomPKCECodeVerifier: jest.fn(),
  calculatePKCECodeChallenge: jest.fn(),
  buildAuthorizationUrl: jest.fn(),
  authorizationCodeGrant: jest.fn(),
}));

describe('OIDC Authentication Integration', () => {
  let moduleRef: TestingModule;
  let service: SsoService;
  let transactionStore: InMemoryTransactionStore;

  const sessionBinding = 'test-session-binding';

  const firstProvider: ISsoOidcConfig = {
    name: 'first-provider',
    protocol: SsoProtocol.OPENID_CONNECT,
    issuer: 'https://first-idp.example.com',
    clientId: 'first-client-id',
    clientSecret: 'first-client-secret',
    redirectUri: 'https://app.example.com/auth/first/callback',
  };

  const secondProvider: ISsoOidcConfig = {
    name: 'second-provider',
    protocol: SsoProtocol.OPENID_CONNECT,
    issuer: 'https://second-idp.example.com',
    clientId: 'second-client-id',
    clientSecret: 'second-client-secret',
    redirectUri: 'https://app.example.com/auth/second/callback',
  };

  const mockedOidc = jest.mocked(oidc);

  beforeEach(async () => {
    jest.resetAllMocks();

    let stateCounter = 0;

    mockedOidc.discovery.mockResolvedValue(
      {} as oidc.Configuration,
    );

    mockedOidc.randomState.mockImplementation(
      () => `test-state-${++stateCounter}`,
    );

    mockedOidc.randomNonce.mockReturnValue('test-nonce');

    mockedOidc.randomPKCECodeVerifier.mockReturnValue(
      'test-code-verifier',
    );

    mockedOidc.calculatePKCECodeChallenge.mockResolvedValue(
      'test-code-challenge',
    );

    mockedOidc.buildAuthorizationUrl.mockImplementation(
      (_configuration, parameters) => {
        const url = new URL(
          'https://idp.example.com/authorize',
        );

        if (parameters instanceof URLSearchParams) {
          url.search = parameters.toString();
        } else {
          for (const [key, value] of Object.entries(
            parameters ?? {},
          )) {
            url.searchParams.set(key, value);
          }
        }

        return url;
      },
    );

    const tokenResponse = {
      access_token: 'test-access-token',
      refresh_token: 'test-refresh-token',
      id_token: 'test-id-token',
      token_type: 'Bearer',
      expires_in: 3600,
      scope: 'openid profile email',
      claims: jest.fn().mockReturnValue({
        sub: 'external-user-id',
        email: 'user@example.com',
        given_name: 'Test',
        family_name: 'User',
        name: 'Test User',
      }),
      expiresIn: jest.fn().mockReturnValue(3600),
    };

    mockedOidc.authorizationCodeGrant.mockResolvedValue(
      tokenResponse as unknown as Awaited<
        ReturnType<typeof oidc.authorizationCodeGrant>
      >,
    );

    transactionStore = new InMemoryTransactionStore();

    moduleRef = await Test.createTestingModule({
      imports: [
        SsoModule.register({
          providers: [firstProvider, secondProvider],
          transactionStore,
        }),
      ],
    }).compile();

    await moduleRef.init();

    service = moduleRef.get(SsoService);
  });

  afterEach(async () => {
    jest.useRealTimers();
    await moduleRef?.close();
  });

  async function initiateAuthentication(
    provider: string = firstProvider.name,
    binding: string = sessionBinding,
  ): Promise<string> {
    const authorizationRequest =
      await service.getAuthorizationRequest(
        provider,
        binding,
      );

    const authorizationUrl = new URL(
      authorizationRequest.url,
    );

    const state = authorizationUrl.searchParams.get('state');

    if (!state) {
      throw new Error(
        'Authorization request does not contain a state',
      );
    }

    return state;
  }

  describe('authorization request', () => {
    it('should generate an OIDC authorization request', async () => {
      const result = await service.getAuthorizationRequest(
        firstProvider.name,
        sessionBinding,
      );

      const url = new URL(result.url);

      expect(result.method).toBe('GET');

      expect(url.searchParams.get('client_id')).toBeNull();

      expect(url.searchParams.get('redirect_uri')).toBe(
        firstProvider.redirectUri,
      );

      expect(url.searchParams.get('response_type')).toBe(
        'code',
      );

      expect(url.searchParams.get('scope')).toBe(
        'openid profile email',
      );

      expect(url.searchParams.get('state')).toBe(
        'test-state-1',
      );

      expect(url.searchParams.get('nonce')).toBe(
        'test-nonce',
      );

      expect(url.searchParams.get('code_challenge')).toBe(
        'test-code-challenge',
      );

      expect(
        url.searchParams.get('code_challenge_method'),
      ).toBe('S256');
    });

    it('should discover the configured identity provider', async () => {
      await initiateAuthentication();

      expect(mockedOidc.discovery).toHaveBeenCalledWith(
        new URL(firstProvider.issuer),
        firstProvider.clientId,
        firstProvider.clientSecret,
        undefined,
        {
          execute: [
            mockedOidc.enableNonRepudiationChecks,
          ],
        },
      );
    });

    it('should generate independent authentication transactions', async () => {
      const firstState = await initiateAuthentication();
      const secondState = await initiateAuthentication();

      expect(firstState).not.toBe(secondState);
    });
  });

  describe('authentication callback', () => {
    it('should complete the OIDC authentication flow', async () => {
      const state = await initiateAuthentication();

      const result = await service.handleCallback(
        firstProvider.name,
        {
          query: {
            code: 'test-authorization-code',
            state,
          },
        },
        sessionBinding,
      );

      expect(result).toMatchObject({
        provider: firstProvider.name,
        protocol: SsoProtocol.OPENID_CONNECT,
        user: {
          id: 'external-user-id',
          email: 'user@example.com',
          firstName: 'Test',
          lastName: 'User',
          fullName: 'Test User',
        },
        tokens: {
          accessToken: 'test-access-token',
          refreshToken: 'test-refresh-token',
          idToken: 'test-id-token',
          tokenType: 'Bearer',
          scopes: ['openid', 'profile', 'email'],
        },
      });

      expect(result.tokens?.expiresAt).toBeInstanceOf(Date);
    });

    it('should use the original transaction during callback validation', async () => {
      const state = await initiateAuthentication();

      await service.handleCallback(
        firstProvider.name,
        {
          query: {
            code: 'test-authorization-code',
            state,
          },
        },
        sessionBinding,
      );

      const expectedCallbackUrl = new URL(
        firstProvider.redirectUri,
      );

      expectedCallbackUrl.searchParams.set(
        'code',
        'test-authorization-code',
      );

      expectedCallbackUrl.searchParams.set('state', state);

      expect(
        mockedOidc.authorizationCodeGrant,
      ).toHaveBeenCalledWith(
        expect.anything(),
        expectedCallbackUrl,
        {
          pkceCodeVerifier: 'test-code-verifier',
          expectedState: state,
          expectedNonce: 'test-nonce',
          idTokenExpected: true,
        },
      );
    });

    it('should reuse the discovered provider configuration', async () => {
      const state = await initiateAuthentication();

      await service.handleCallback(
        firstProvider.name,
        {
          query: {
            code: 'test-authorization-code',
            state,
          },
        },
        sessionBinding,
      );

      expect(mockedOidc.discovery).toHaveBeenCalledTimes(1);
    });
  });

  describe('authentication security', () => {
    it('should reject an unknown state', async () => {
      await expect(
        service.handleCallback(
          firstProvider.name,
          {
            query: {
              code: 'test-authorization-code',
              state: 'unknown-state',
            },
          },
          sessionBinding,
        ),
      ).rejects.toThrow(
        'Invalid or expired OIDC transaction',
      );

      expect(
        mockedOidc.authorizationCodeGrant,
      ).not.toHaveBeenCalled();
    });

    it('should reject a callback from a different session', async () => {
      const state = await initiateAuthentication();

      await expect(
        service.handleCallback(
          firstProvider.name,
          {
            query: {
              code: 'test-authorization-code',
              state,
            },
          },
          'different-session-binding',
        ),
      ).rejects.toThrow(
        'Invalid or expired OIDC transaction',
      );

      expect(
        mockedOidc.authorizationCodeGrant,
      ).not.toHaveBeenCalled();

      // The original session should still be able to authenticate.
      await expect(
        service.handleCallback(
          firstProvider.name,
          {
            query: {
              code: 'test-authorization-code',
              state,
            },
          },
          sessionBinding,
        ),
      ).resolves.toMatchObject({
        provider: firstProvider.name,
      });
    });

    it('should reject expired authentication transactions', async () => {
      jest.useFakeTimers();

      const state = await initiateAuthentication();

      jest.advanceTimersByTime(
        SSO_DEFAULT_TRANSACTION_TTL * 1000,
      );

      await expect(
        service.handleCallback(
          firstProvider.name,
          {
            query: {
              code: 'test-authorization-code',
              state,
            },
          },
          sessionBinding,
        ),
      ).rejects.toThrow(
        'Invalid or expired OIDC transaction',
      );

      expect(
        mockedOidc.authorizationCodeGrant,
      ).not.toHaveBeenCalled();
    });

    it('should reject reused authentication transactions', async () => {
      const state = await initiateAuthentication();

      const callbackRequest = {
        query: {
          code: 'test-authorization-code',
          state,
        },
      };

      await service.handleCallback(
        firstProvider.name,
        callbackRequest,
        sessionBinding,
      );

      await expect(
        service.handleCallback(
          firstProvider.name,
          callbackRequest,
          sessionBinding,
        ),
      ).rejects.toThrow(
        'Invalid or expired OIDC transaction',
      );

      expect(
        mockedOidc.authorizationCodeGrant,
      ).toHaveBeenCalledTimes(1);
    });

    it('should prevent concurrent callback replay', async () => {
      const state = await initiateAuthentication();

      const callbackRequest = {
        query: {
          code: 'test-authorization-code',
          state,
        },
      };

      const results = await Promise.allSettled([
        service.handleCallback(
          firstProvider.name,
          callbackRequest,
          sessionBinding,
        ),
        service.handleCallback(
          firstProvider.name,
          callbackRequest,
          sessionBinding,
        ),
      ]);

      const fulfilled = results.filter(
        ({ status }) => status === 'fulfilled',
      );

      const rejected = results.filter(
        ({ status }) => status === 'rejected',
      );

      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(1);

      expect(
        mockedOidc.authorizationCodeGrant,
      ).toHaveBeenCalledTimes(1);
    });
  });

  describe('multiple identity providers', () => {
    it('should initialize each provider independently', async () => {
      await initiateAuthentication(firstProvider.name);
      await initiateAuthentication(secondProvider.name);

      expect(mockedOidc.discovery).toHaveBeenCalledTimes(2);

      expect(mockedOidc.discovery).toHaveBeenCalledWith(
        new URL(firstProvider.issuer),
        firstProvider.clientId,
        firstProvider.clientSecret,
        undefined,
        expect.anything(),
      );

      expect(mockedOidc.discovery).toHaveBeenCalledWith(
        new URL(secondProvider.issuer),
        secondProvider.clientId,
        secondProvider.clientSecret,
        undefined,
        expect.anything(),
      );
    });

    it('should reject transactions belonging to another provider', async () => {
      const state = await initiateAuthentication(
        firstProvider.name,
      );

      await expect(
        service.handleCallback(
          secondProvider.name,
          {
            query: {
              code: 'test-authorization-code',
              state,
            },
          },
          sessionBinding,
        ),
      ).rejects.toThrow(
        'Invalid or expired OIDC transaction',
      );

      expect(
        mockedOidc.authorizationCodeGrant,
      ).not.toHaveBeenCalled();

      await expect(
        service.handleCallback(
          firstProvider.name,
          {
            query: {
              code: 'test-authorization-code',
              state,
            },
          },
          sessionBinding,
        ),
      ).resolves.toMatchObject({
        provider: firstProvider.name,
      });
    });

    it('should authenticate users through multiple providers', async () => {
      const firstState = await initiateAuthentication(
        firstProvider.name,
      );

      const secondState = await initiateAuthentication(
        secondProvider.name,
      );

      const firstResult = await service.handleCallback(
        firstProvider.name,
        {
          query: {
            code: 'first-authorization-code',
            state: firstState,
          },
        },
        sessionBinding,
      );

      const secondResult = await service.handleCallback(
        secondProvider.name,
        {
          query: {
            code: 'second-authorization-code',
            state: secondState,
          },
        },
        sessionBinding,
      );

      expect(firstResult.provider).toBe(firstProvider.name);

      expect(secondResult.provider).toBe(secondProvider.name);

      expect(
        mockedOidc.authorizationCodeGrant,
      ).toHaveBeenCalledTimes(2);
    });
  });

  describe('custom transaction store', () => {
    it('should use the configured transaction store', async () => {
      const saveSpy = jest.spyOn(
        transactionStore,
        'save',
      );

      const consumeSpy = jest.spyOn(
        transactionStore,
        'consume',
      );

      const state = await initiateAuthentication();

      expect(saveSpy).toHaveBeenCalledWith(
        expect.any(String),
        {
          state,
          nonce: 'test-nonce',
          codeVerifier: 'test-code-verifier',
        },
        SSO_DEFAULT_TRANSACTION_TTL,
      );

      const transactionKey = saveSpy.mock.calls[0][0];

      await service.handleCallback(
        firstProvider.name,
        {
          query: {
            code: 'test-authorization-code',
            state,
          },
        },
        sessionBinding,
      );

      expect(consumeSpy).toHaveBeenCalledWith(
        transactionKey,
      );

      expect(
        await transactionStore.get(transactionKey),
      ).toBeNull();
    });
  });
});