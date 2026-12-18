import { Inject, Injectable } from '@nestjs/common';
import { SSO_TRANSACTION_STORE } from '../../core/sso.constants';
import { SsoProtocol } from '../../core/types/sso.enums';
import { ISsoAdapterFactory } from '../../interfaces/behavior/sso-adapter-factory.interface';
import { ISsoAdapter } from '../../interfaces/behavior/sso-adapter.interface';
import { ISsoTransactionStore } from '../../interfaces/behavior/sso-transaction-store.interface';
import { ISsoProviderConfig } from '../../interfaces/config/sso-provider-config.interface';
import { OidcAdapter } from './oidc.adapter';

@Injectable()
export class OidcAdapterFactory implements ISsoAdapterFactory {
  readonly protocol = SsoProtocol.OPENID_CONNECT;

  constructor(
    @Inject(SSO_TRANSACTION_STORE)
    private readonly transactionStore: ISsoTransactionStore,
  ) {}

  create(config: ISsoProviderConfig): ISsoAdapter {
    if (config.protocol !== this.protocol) {
      throw new Error(
        `Unsupported protocol "${config.protocol}" for OIDC adapter`,
      );
    }

    return new OidcAdapter(config, this.transactionStore);
  }
}