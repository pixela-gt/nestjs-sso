import { ISsoProviderConfig } from '../config/sso-provider-config.interface';
import { ISsoAdapter } from './sso-adapter.interface';

/**
 * Defines the contract for a factory that creates SSO adapters based on the provider configuration.
*/
export interface ISsoAdapterFactory {
  /**
   * The protocol supported by this factory.
   */
  readonly protocol: ISsoProviderConfig['protocol'];

  /**
   * Creates an SSO adapter instance based on the provided configuration.
   * @param config The configuration for the SSO provider.
   * @returns An instance of the SSO adapter.
   */
  create(config: ISsoProviderConfig): ISsoAdapter;
}