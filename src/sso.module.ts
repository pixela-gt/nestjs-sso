import {
  DynamicModule,
  Module,
  Provider,
} from '@nestjs/common';
import { SsoService } from './core/classes/sso.service';

import { ISsoOptions } from './interfaces/config/sso-options.interface';
import { SSO_MODULE_OPTIONS, SSO_TRANSACTION_STORE, SSO_ADAPTER_FACTORIES } from './core/sso.constants';
import { ISsoModuleAsyncOptions } from './interfaces/config/sso-module-async-options.interface';
import { SsoAdapterRegistry } from './core/classes/sso-adapter-registry';
import { SsoAdapterFactoryRegistry } from './core/classes/sso-adapter-factory-registry';
import { OidcAdapterFactory } from './adapters/oidc/oidc-adapter.factory';
import { ISsoTransactionStore } from './interfaces/behavior/sso-transaction-store.interface';
import { InMemoryTransactionStore } from './stores/in-memory-transaction.store';

const transactionStoreProvider: Provider = {
  provide: SSO_TRANSACTION_STORE,
  useFactory: (options: ISsoOptions): ISsoTransactionStore => options.transactionStore ?? new InMemoryTransactionStore(),
  inject: [SSO_MODULE_OPTIONS],
};

const adapterFactoriesProvider: Provider = {
  provide: SSO_ADAPTER_FACTORIES,
  useFactory: (oidcFactory: OidcAdapterFactory) => [oidcFactory],
  inject: [OidcAdapterFactory]
};

@Module({})
export class SsoModule {
  static register(options: ISsoOptions): DynamicModule {
    const optionsProvider: Provider = {
      provide: SSO_MODULE_OPTIONS,
      useValue: options,
    };

    return {
      module: SsoModule,
      providers: [
        optionsProvider,
        transactionStoreProvider,
        OidcAdapterFactory,
        adapterFactoriesProvider,
        SsoAdapterFactoryRegistry,
        SsoAdapterRegistry,
        SsoService,
      ],
      exports: [SSO_MODULE_OPTIONS, SSO_TRANSACTION_STORE, SSO_ADAPTER_FACTORIES, SsoService],
    };
  }

  static registerAsync(
    options: ISsoModuleAsyncOptions,
  ): DynamicModule {
    const optionsProvider: Provider = {
      provide: SSO_MODULE_OPTIONS,
      useFactory: options.useFactory,
      inject: options.inject ?? [],
    };

    return {
      module: SsoModule,
      imports: options.imports ?? [],
      providers: [
        optionsProvider,
        transactionStoreProvider,
        OidcAdapterFactory,
        adapterFactoriesProvider,
        SsoAdapterFactoryRegistry,
        SsoAdapterRegistry,
        SsoService
      ],
      exports: [SSO_MODULE_OPTIONS, SSO_TRANSACTION_STORE, SSO_ADAPTER_FACTORIES, SsoService],
    };
  }
}