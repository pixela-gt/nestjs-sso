import { SsoProtocol } from "../../core/types/sso.enums";
import { ISsoOidcConfig, ISsoSamlConfig } from "../../interfaces/config/sso-provider-config.interface";
import { InMemoryTransactionStore } from "../../stores/in-memory-transaction.store";
import { OidcAdapterFactory } from "./oidc-adapter.factory";
import { OidcAdapter } from "./oidc.adapter";

jest.mock('openid-client', () => ({}));

describe('OidcAdapterFactory', () => {
  let factory: OidcAdapterFactory;
  let transactionStore: InMemoryTransactionStore;

  const oidcConfig: ISsoOidcConfig = {
    name: 'test-oidc-provider',
    protocol: SsoProtocol.OPENID_CONNECT,
    issuer: 'https://idp.example.com',
    clientId: 'test-client-id',
    clientSecret: 'test-client-secret',
    redirectUri: 'https://app.example.com/auth/callback',
  };

  const samlConfig: ISsoSamlConfig = {
    name: 'test-saml-provider',
    protocol: SsoProtocol.SAML,
    entryPoint: 'https://idp.example.com/saml',
    issuer: 'test-service-provider',
    callbackUrl: 'https://app.example.com/saml/callback',
    cert: 'test-certificate',
  };

  beforeEach(() => {
    transactionStore = new InMemoryTransactionStore();

    factory = new OidcAdapterFactory(transactionStore);
  });

  describe('protocol', () => {
    it('should support the OpenID Connect protocol', () => {
      expect(factory.protocol).toBe(
        SsoProtocol.OPENID_CONNECT,
      );
    });
  });

  describe('create', () => {
    it('should create an OIDC adapter', () => {
      const adapter = factory.create(oidcConfig);

      expect(adapter).toBeInstanceOf(OidcAdapter);
    });

    it('should create a new adapter for each provider', () => {
      const firstAdapter = factory.create(oidcConfig);

      const secondAdapter = factory.create({
        ...oidcConfig,
        name: 'second-oidc-provider',
      });

      expect(firstAdapter).toBeInstanceOf(OidcAdapter);
      expect(secondAdapter).toBeInstanceOf(OidcAdapter);

      expect(firstAdapter).not.toBe(secondAdapter);
    });

    it('should reject unsupported protocols', () => {
      expect(() => factory.create(samlConfig)).toThrow();
    });
  });
});