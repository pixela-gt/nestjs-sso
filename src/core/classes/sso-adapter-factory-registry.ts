import { Inject, Injectable } from '@nestjs/common';
import { ISsoProviderConfig } from '../../interfaces/config/sso-provider-config.interface';
import { ISsoAdapterFactory } from '../../interfaces/behavior/sso-adapter-factory.interface';
import { SSO_ADAPTER_FACTORIES } from '../sso.constants';

/**
 * Registry for SSO adapter factories, allowing retrieval and management of factories based on the SSO protocol they support.
*/
@Injectable()
export class SsoAdapterFactoryRegistry {
  private readonly factories = new Map<
    ISsoProviderConfig['protocol'],
    ISsoAdapterFactory
  >();

  constructor(
    @Inject(SSO_ADAPTER_FACTORIES)
    factories: ISsoAdapterFactory[],
  ) {
    for (const factory of factories) {
      if (this.factories.has(factory.protocol)) {
        throw new Error(
          `An SSO adapter factory is already registered for protocol "${factory.protocol}"`,
        );
      }

      this.factories.set(factory.protocol, factory);
    }
  }

  /**
   * Retrieves the SSO adapter factory for the specified protocol.
   * @param protocol The SSO protocol for which to retrieve the factory.
   * @returns The corresponding SSO adapter factory.
   * @throws Error if no factory is registered for the specified protocol.
   */
  get(
    protocol: ISsoProviderConfig['protocol'],
  ): ISsoAdapterFactory {
    const factory = this.factories.get(protocol);

    if (!factory) {
      throw new Error(
        `No SSO adapter factory registered for protocol "${protocol}"`,
      );
    }

    return factory;
  }

  /**
   * Checks if an SSO adapter factory is registered for the specified protocol.
   * @param protocol The SSO protocol to check.
   * @returns True if a factory is registered for the protocol, false otherwise.
   */
  has(protocol: ISsoProviderConfig['protocol']): boolean {
    return this.factories.has(protocol);
  }
}