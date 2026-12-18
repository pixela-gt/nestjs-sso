const https = require('node:https');
const fs = require('node:fs');
const path = require('node:path');

const {
  generateKeyPairSync,
  randomUUID,
  createHash,
  sign,
} = require('node:crypto');

const CLIENT_ID = 'integration-client';
const CLIENT_SECRET = 'integration-secret';

const KEY_ID = 'integration-signing-key';

const { publicKey, privateKey } = generateKeyPairSync(
  'rsa',
  {
    modulusLength: 2048,
  },
);

const { privateKey: invalidPrivateKey } =
  generateKeyPairSync('rsa', {
    modulusLength: 2048,
  });

const publicJwk = {
  ...publicKey.export({ format: 'jwk' }),
  kid: KEY_ID,
  use: 'sig',
  alg: 'RS256',
};

function createIdToken(claims, signingKey = privateKey) {
  const header = {
    alg: 'RS256',
    typ: 'JWT',
    kid: KEY_ID,
  };

  const encodedHeader = Buffer.from(
    JSON.stringify(header),
  ).toString('base64url');

  const encodedPayload = Buffer.from(
    JSON.stringify(claims),
  ).toString('base64url');

  const signingInput =
    `${encodedHeader}.${encodedPayload}`;

  const signature = sign(
    'RSA-SHA256',
    Buffer.from(signingInput),
    signingKey,
  ).toString('base64url');

  return `${signingInput}.${signature}`;
}

function sendJson(response, statusCode, data) {
  response.writeHead(statusCode, {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
  });

  response.end(JSON.stringify(data));
}

async function readBody(request) {
  const chunks = [];

  for await (const chunk of request) {
    chunks.push(chunk);
  }

  return Buffer.concat(chunks).toString('utf8');
}

async function startOidcProvider(options = {}) {
  const authorizationCodes = new Map();

  let issuer;

  const certificateDirectory = path.join(
    __dirname,
    'certificates',
  );

  const server = https.createServer(
    {
      key: fs.readFileSync(
        path.join(certificateDirectory, 'localhost.key'),
      ),
      cert: fs.readFileSync(
        path.join(certificateDirectory, 'localhost.crt'),
      ),
    },
    async (request, response) => {
      try {
        const url = new URL(request.url, issuer);

        if (
          request.method === 'GET' &&
          url.pathname === '/.well-known/openid-configuration'
        ) {
          return sendJson(response, 200, {
            issuer,

            authorization_endpoint: `${issuer}/authorize`,
            token_endpoint: `${issuer}/token`,
            jwks_uri: `${issuer}/jwks`,

            response_types_supported: ['code'],
            response_modes_supported: ['query'],
            grant_types_supported: ['authorization_code'],

            subject_types_supported: ['public'],

            id_token_signing_alg_values_supported: ['RS256'],

            token_endpoint_auth_methods_supported: [
              'client_secret_basic',
              'client_secret_post',
            ],

            code_challenge_methods_supported: ['S256'],

            scopes_supported: [
              'openid',
              'profile',
              'email',
            ],
          });
        }

        if (
          request.method === 'GET' &&
          url.pathname === '/jwks'
        ) {
          return sendJson(response, 200, {
            keys: [publicJwk],
          });
        }

        if (
          request.method === 'GET' &&
          url.pathname === '/authorize'
        ) {
          const params = url.searchParams;

          const clientId = params.get('client_id');
          const redirectUri = params.get('redirect_uri');
          const responseType = params.get('response_type');
          const state = params.get('state');
          const nonce = params.get('nonce');
          const codeChallenge = params.get('code_challenge');
          const codeChallengeMethod = params.get(
            'code_challenge_method',
          );

          if (
            clientId !== CLIENT_ID ||
            redirectUri !==
              'https://app.example.com/auth/callback' ||
            responseType !== 'code' ||
            !state ||
            !nonce ||
            !codeChallenge ||
            codeChallengeMethod !== 'S256'
          ) {
            return sendJson(response, 400, {
              error: 'invalid_request',
            });
          }

          const code = randomUUID();

          authorizationCodes.set(code, {
            clientId,
            redirectUri,
            nonce,
            codeChallenge,
            expiresAt: Date.now() + 60_000,
          });

          const callbackUrl = new URL(redirectUri);

          callbackUrl.searchParams.set('code', code);
          callbackUrl.searchParams.set('state', state);

          response.writeHead(302, {
            Location: callbackUrl.toString(),
          });

          return response.end();
        }

        if (
          request.method === 'POST' &&
          url.pathname === '/token'
        ) {
          const body = await readBody(request);
          const params = new URLSearchParams(body);

          const code = params.get('code');
          const codeVerifier = params.get('code_verifier');
          const redirectUri = params.get('redirect_uri');
          const grantType = params.get('grant_type');

          let clientId = params.get('client_id');
          let clientSecret = params.get('client_secret');

          const authorization = request.headers.authorization;

          if (authorization?.startsWith('Basic ')) {
            const credentials = Buffer.from(
              authorization.slice(6),
              'base64',
            ).toString('utf8');

            [clientId, clientSecret] = credentials.split(':');
          }

          if (
            clientId !== CLIENT_ID ||
            clientSecret !== CLIENT_SECRET
          ) {
            return sendJson(response, 401, {
              error: 'invalid_client',
            });
          }

          if (grantType !== 'authorization_code') {
            return sendJson(response, 400, {
              error: 'unsupported_grant_type',
            });
          }

          const transaction = authorizationCodes.get(code);

          if (
            !transaction ||
            transaction.expiresAt <= Date.now() ||
            transaction.redirectUri !== redirectUri ||
            transaction.clientId !== clientId ||
            !codeVerifier
          ) {
            return sendJson(response, 400, {
              error: 'invalid_grant',
            });
          }

          const calculatedChallenge = createHash('sha256')
            .update(codeVerifier)
            .digest('base64url');

          if (
            calculatedChallenge !== transaction.codeChallenge
          ) {
            return sendJson(response, 400, {
              error: 'invalid_grant',
            });
          }

          authorizationCodes.delete(code);

          const now = Math.floor(Date.now() / 1000);

          const claims = {
            iss: issuer,
            sub: 'integration-user-id',
            aud: CLIENT_ID,
            iat: now,
            exp: now + 3600,
            nonce: transaction.nonce,

            email: 'user@example.com',
            email_verified: true,
            given_name: 'Integration',
            family_name: 'User',
            name: 'Integration User',

            ...options.claimsOverrides,
          };

          const idToken = createIdToken(
            claims,
            options.invalidSignature
              ? invalidPrivateKey
              : privateKey,
          );

          return sendJson(response, 200, {
            access_token: randomUUID(),
            refresh_token: randomUUID(),

            ...(options.omitIdToken
              ? {}
              : { id_token: idToken }),

            token_type: 'Bearer',
            expires_in: 3600,
            scope: 'openid profile email',
          });
        }

        sendJson(response, 404, {
          error: 'not_found',
        });
      } catch {
        sendJson(response, 500, {
          error: 'server_error',
        });
      }
    },
  );

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  const address = server.address();

  issuer = `https://127.0.0.1:${address.port}`;

  return {
    issuer,
    clientId: CLIENT_ID,
    clientSecret: CLIENT_SECRET,

    async close() {
      await new Promise((resolve, reject) => {
        server.close((error) => {
          if (error) {
            reject(error);
          } else {
            resolve();
          }
        });
      });
    },
  };
}

module.exports = {
  startOidcProvider,
};