require('reflect-metadata');

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
  NestFactory,
} = require('@nestjs/core');

const {
  SsoModule,
  SsoService,
  SsoProtocol,
  InMemoryTransactionStore,
} = require('../../dist/index.js');

const {
  startOidcProvider,
} = require('./fixtures/oidc-provider.cjs');

const PROVIDER_NAME = 'integration-oidc';

const REDIRECT_URI =
  'https://app.example.com/auth/callback';

const SESSION_BINDING =
  'integration-session-binding';

async function createAuthenticationContext(
  t,
  providerOptions = {},
) {
  const provider = await startOidcProvider(
    providerOptions,
  );

  t.after(async () => {
    await provider.close();
  });

  const transactionStore =
    new InMemoryTransactionStore();

  const app =
    await NestFactory.createApplicationContext(
      SsoModule.register({
        providers: [
          {
            name: PROVIDER_NAME,
            protocol: SsoProtocol.OPENID_CONNECT,
            issuer: provider.issuer,
            clientId: provider.clientId,
            clientSecret: provider.clientSecret,
            redirectUri: REDIRECT_URI,
          },
        ],
        transactionStore,
      }),
      {
        logger: false,
        abortOnError: false,
      },
    );

  t.after(async () => {
    await app.close();
  });

  return {
    provider,
    transactionStore,
    service: app.get(SsoService),
  };
}

async function initiateAuthentication(
  service,
  sessionBinding = SESSION_BINDING,
) {
  const authorizationRequest =
    await service.getAuthorizationRequest(
      PROVIDER_NAME,
      sessionBinding,
    );

  assert.equal(
    authorizationRequest.method,
    'GET',
  );

  const response = await fetch(
    authorizationRequest.url,
    {
      redirect: 'manual',
    },
  );

  assert.equal(response.status, 302);

  const location = response.headers.get('location');

  assert.ok(location);

  const callbackUrl = new URL(location);

  const query = Object.fromEntries(
    callbackUrl.searchParams.entries(),
  );

  assert.ok(query.code);
  assert.ok(query.state);

  return {
    query,
  };
}

describe('Real OIDC authentication', () => {
  it('should complete the OIDC authentication flow', async (t) => {
    const { service, provider } =
      await createAuthenticationContext(t);

    const callbackRequest =
      await initiateAuthentication(service);

    const result = await service.handleCallback(
      PROVIDER_NAME,
      callbackRequest,
      SESSION_BINDING,
    );

    assert.equal(
      result.provider,
      PROVIDER_NAME,
    );

    assert.equal(
      result.protocol,
      SsoProtocol.OPENID_CONNECT,
    );

    assert.equal(
      result.user.id,
      'integration-user-id',
    );

    assert.equal(
      result.user.email,
      'user@example.com',
    );

    assert.equal(
      result.user.firstName,
      'Integration',
    );

    assert.equal(
      result.user.lastName,
      'User',
    );

    assert.equal(
      result.user.fullName,
      'Integration User',
    );

    assert.equal(
      result.user.attributes.iss,
      provider.issuer,
    );

    assert.equal(
      result.user.attributes.email_verified,
      true,
    );

    assert.ok(result.tokens.accessToken);
    assert.ok(result.tokens.refreshToken);
    assert.ok(result.tokens.idToken);

    assert.deepEqual(
      result.tokens.scopes,
      ['openid', 'profile', 'email'],
    );

    assert.ok(
      result.tokens.expiresAt instanceof Date,
    );

    assert.ok(
      result.tokens.expiresAt.getTime() >
        Date.now(),
    );
  });
});

describe('OIDC cryptographic validation', () => {
  const invalidTokenScenarios = [
    {
      name: 'invalid signature',
      options: {
        invalidSignature: true,
      },
    },
    {
      name: 'invalid issuer',
      options: {
        claimsOverrides: {
          iss: 'https://invalid-issuer.example.com',
        },
      },
    },
    {
      name: 'invalid audience',
      options: {
        claimsOverrides: {
          aud: 'another-client-id',
        },
      },
    },
    {
      name: 'invalid nonce',
      options: {
        claimsOverrides: {
          nonce: 'invalid-nonce',
        },
      },
    },
    {
      name: 'expired ID token',
      options: {
        claimsOverrides: {
          exp: Math.floor(Date.now() / 1000) - 600,
        },
      },
    },
    {
      name: 'missing subject',
      options: {
        claimsOverrides: {
          sub: undefined,
        },
      },
    },
    {
      name: 'missing ID token',
      options: {
        omitIdToken: true,
      },
    },
  ];

  for (const scenario of invalidTokenScenarios) {
    it(`should reject an ID token with ${scenario.name}`, async (t) => {
      const { service } =
        await createAuthenticationContext(
          t,
          scenario.options,
        );

      const callbackRequest =
        await initiateAuthentication(service);

      await assert.rejects(
        () =>
          service.handleCallback(
            PROVIDER_NAME,
            callbackRequest,
            SESSION_BINDING,
          ),
      );
    });
  }
});

describe('Real OIDC transaction security', () => {
  it('should reject an invalid session binding', async (t) => {
    const { service } =
      await createAuthenticationContext(t);

    const callbackRequest =
      await initiateAuthentication(service);

    await assert.rejects(
      () =>
        service.handleCallback(
          PROVIDER_NAME,
          callbackRequest,
          'another-session-binding',
        ),
      /Invalid or expired OIDC transaction/,
    );

    const result = await service.handleCallback(
      PROVIDER_NAME,
      callbackRequest,
      SESSION_BINDING,
    );

    assert.equal(
      result.user.id,
      'integration-user-id',
    );
  });

  it('should reject a reused callback', async (t) => {
    const { service } =
      await createAuthenticationContext(t);

    const callbackRequest =
      await initiateAuthentication(service);

    await service.handleCallback(
      PROVIDER_NAME,
      callbackRequest,
      SESSION_BINDING,
    );

    await assert.rejects(
      () =>
        service.handleCallback(
          PROVIDER_NAME,
          callbackRequest,
          SESSION_BINDING,
        ),
      /Invalid or expired OIDC transaction/,
    );
  });

  it('should reject concurrent callback replay', async (t) => {
    const { service } =
      await createAuthenticationContext(t);

    const callbackRequest =
      await initiateAuthentication(service);

    const results = await Promise.allSettled([
      service.handleCallback(
        PROVIDER_NAME,
        callbackRequest,
        SESSION_BINDING,
      ),
      service.handleCallback(
        PROVIDER_NAME,
        callbackRequest,
        SESSION_BINDING,
      ),
    ]);

    const fulfilled = results.filter(
      ({ status }) => status === 'fulfilled',
    );

    const rejected = results.filter(
      ({ status }) => status === 'rejected',
    );

    assert.equal(fulfilled.length, 1);
    assert.equal(rejected.length, 1);

    assert.match(
      rejected[0].reason.message,
      /Invalid or expired OIDC transaction/,
    );
  });

  it('should reject an invalid PKCE code verifier', async (t) => {
    const { service, transactionStore } =
      await createAuthenticationContext(t);

    const originalSave =
      transactionStore.save.bind(transactionStore);

    transactionStore.save = async (
      key,
      value,
      ttlSeconds,
    ) => {
      return originalSave(
        key,
        {
          ...value,
          codeVerifier: 'A'.repeat(43),
        },
        ttlSeconds,
      );
    };

    const callbackRequest =
      await initiateAuthentication(service);

    await assert.rejects(
      () =>
        service.handleCallback(
          PROVIDER_NAME,
          callbackRequest,
          SESSION_BINDING,
        ),
    );
  });
});