
import { Module } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { SsoService } from './core/classes/sso.service';
import { SSO_MODULE_OPTIONS, SSO_TRANSACTION_STORE } from './core/sso.constants';
import { SsoProtocol } from './core/types/sso.enums';
import { ISsoOptions } from './interfaces/config/sso-options.interface';
import { ISsoOidcConfig, ISsoSamlConfig } from './interfaces/config/sso-provider-config.interface';
import { SsoModule } from './sso.module';
import { InMemoryTransactionStore } from './stores/in-memory-transaction.store';

jest.mock('openid-client', () => ({}));

describe('SsoModule Integration', () => {
  let moduleRef: TestingModule | undefined;

  const providerConfig: ISsoOidcConfig = {
    name: 'test-provider',
    protocol: SsoProtocol.OPENID_CONNECT,
    issuer: 'https://idp.example.com',
    clientId: 'test-client-id',
    clientSecret: 'test-client-secret',
    redirectUri: 'https://app.example.com/auth/callback',
  };

  afterEach(async () => {
    await moduleRef?.close();
    moduleRef = undefined;
  });

  describe('register', () => {
    it('should initialize the SSO module', async () => {
      moduleRef = await Test.createTestingModule({
        imports: [
          SsoModule.register({
            providers: [providerConfig],
          }),
        ],
      }).compile();

      await moduleRef.init();

      const service = moduleRef.get(SsoService);

      expect(service).toBeInstanceOf(SsoService);
    });

    it('should provide the registered module options', async () => {
      const options: ISsoOptions = {
        providers: [providerConfig],
      };

      moduleRef = await Test.createTestingModule({
        imports: [SsoModule.register(options)],
      }).compile();

      await moduleRef.init();

      expect(
        moduleRef.get<ISsoOptions>(SSO_MODULE_OPTIONS),
      ).toEqual(options);
    });

    it('should use the default transaction store', async () => {
      moduleRef = await Test.createTestingModule({
        imports: [
          SsoModule.register({
            providers: [providerConfig],
          }),
        ],
      }).compile();

      await moduleRef.init();

      const transactionStore = moduleRef.get(
        SSO_TRANSACTION_STORE,
      );

      expect(transactionStore).toBeInstanceOf(
        InMemoryTransactionStore,
      );
    });

    it('should use a custom transaction store', async () => {
      const customStore = new InMemoryTransactionStore();

      moduleRef = await Test.createTestingModule({
        imports: [
          SsoModule.register({
            providers: [providerConfig],
            transactionStore: customStore,
          }),
        ],
      }).compile();

      await moduleRef.init();

      expect(
        moduleRef.get(SSO_TRANSACTION_STORE),
      ).toBe(customStore);
    });

    it('should initialize without configured providers', async () => {
      moduleRef = await Test.createTestingModule({
        imports: [
          SsoModule.register({
            providers: [],
          }),
        ],
      }).compile();

      await moduleRef.init();

      expect(
        moduleRef.get(SsoService),
      ).toBeInstanceOf(SsoService);
    });
  });

  describe('registerAsync', () => {
    it('should initialize using a synchronous factory', async () => {
      moduleRef = await Test.createTestingModule({
        imports: [
          SsoModule.registerAsync({
            useFactory: () => ({
              providers: [providerConfig],
            }),
          }),
        ],
      }).compile();

      await moduleRef.init();

      expect(
        moduleRef.get(SsoService),
      ).toBeInstanceOf(SsoService);
    });

    it('should initialize using an asynchronous factory', async () => {
      moduleRef = await Test.createTestingModule({
        imports: [
          SsoModule.registerAsync({
            useFactory: async () => ({
              providers: [providerConfig],
            }),
          }),
        ],
      }).compile();

      await moduleRef.init();

      expect(
        moduleRef.get<ISsoOptions>(SSO_MODULE_OPTIONS),
      ).toEqual({
        providers: [providerConfig],
      });
    });

    it('should resolve injected dependencies', async () => {
      const CONFIG_TOKEN = Symbol('CONFIG_TOKEN');

      @Module({
        providers: [
          {
            provide: CONFIG_TOKEN,
            useValue: providerConfig,
          },
        ],
        exports: [CONFIG_TOKEN],
      })
      class TestConfigModule {}

      moduleRef = await Test.createTestingModule({
        imports: [
          SsoModule.registerAsync({
            imports: [TestConfigModule],
            inject: [CONFIG_TOKEN],
            useFactory: (config: ISsoOidcConfig) => ({
              providers: [config],
            }),
          }),
        ],
      }).compile();

      await moduleRef.init();

      expect(
        moduleRef.get<ISsoOptions>(SSO_MODULE_OPTIONS),
      ).toEqual({
        providers: [providerConfig],
      });
    });

    it('should use a custom transaction store', async () => {
      const customStore = new InMemoryTransactionStore();

      moduleRef = await Test.createTestingModule({
        imports: [
          SsoModule.registerAsync({
            useFactory: async () => ({
              providers: [providerConfig],
              transactionStore: customStore,
            }),
          }),
        ],
      }).compile();

      await moduleRef.init();

      expect(
        moduleRef.get(SSO_TRANSACTION_STORE),
      ).toBe(customStore);
    });
  });

  // **
  describe('provider initialization', () => {
    it('should reject duplicated provider names', async () => {
      moduleRef = await Test.createTestingModule({
        imports: [
          SsoModule.register({
            providers: [
              providerConfig,
              {
                ...providerConfig,
                clientId: 'another-client-id',
              },
            ],
          }),
        ],
      }).compile();

      await expect(moduleRef.init()).rejects.toThrow(
        `An SSO adapter is already registered for provider "${providerConfig.name}"`,
      );
    });

    it('should reject unsupported protocols', async () => {
      const samlConfig: ISsoSamlConfig = {
        name: 'saml-provider',
        protocol: SsoProtocol.SAML,
        entryPoint: 'https://idp.example.com/saml',
        issuer: 'test-service-provider',
        callbackUrl: 'https://app.example.com/saml/callback',
        cert: 'test-certificate',
      };

      moduleRef = await Test.createTestingModule({
        imports: [
          SsoModule.register({
            providers: [samlConfig],
          }),
        ],
      }).compile();

      await expect(moduleRef.init()).rejects.toThrow();
    });

    it('should reject requests for unknown providers', async () => {
      moduleRef = await Test.createTestingModule({
        imports: [
          SsoModule.register({
            providers: [providerConfig],
          }),
        ],
      }).compile();

      await moduleRef.init();

      const service = moduleRef.get(SsoService);

      await expect(
        service.getAuthorizationRequest(
          'unknown-provider',
          'test-session-binding',
        ),
      ).rejects.toThrow(
        'No SSO adapter registered for provider "unknown-provider"',
      );
    });
  });
});