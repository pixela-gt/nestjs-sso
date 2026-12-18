import { ISsoTransactionStore } from '../behavior/sso-transaction-store.interface';
import { ISsoProviderConfig } from './sso-provider-config.interface';

/**
 * Represents the options for configuring SSO, including the base SSO configuration and the transaction store.
 */
export interface ISsoOptions {
  providers: ISsoProviderConfig[];
  transactionStore?: ISsoTransactionStore;
}