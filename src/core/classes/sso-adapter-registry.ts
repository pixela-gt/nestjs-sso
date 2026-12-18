import { Inject, Injectable, OnModuleInit } from '@nestjs/common';

import { ISsoAdapter } from '../../interfaces/behavior/sso-adapter.interface';
import { SSO_MODULE_OPTIONS } from '../sso.constants';
import { ISsoOptions } from '../../interfaces/config/sso-options.interface';
import { SsoAdapterFactoryRegistry } from './sso-adapter-factory-registry';

/**
 * Registry for SSO adapters, allowing registration, retrieval, and management of adapters based on their unique names.
 */
@Injectable()
export class SsoAdapterRegistry implements OnModuleInit {
  private readonly adapters = new Map<string, ISsoAdapter>();

  constructor(
    @Inject(SSO_MODULE_OPTIONS)
    private readonly options: ISsoOptions,
    private readonly factoryRegistry: SsoAdapterFactoryRegistry,
  ) {}

  onModuleInit(): void {
    for (const config of this.options.providers) {
      const factory = this.factoryRegistry.get(config.protocol);

      const adapter = factory.create(config);

      this.register(config.name, adapter);
    }
  }

  /**
   * Registers a new SSO adapter with the specified name.
   * @param name The unique name identifying the SSO adapter.
   * @param adapter The SSO adapter instance to register.
   * @throws Error if an adapter with the same name is already registered.
   */
  register(name: string, adapter: ISsoAdapter): void {
    if (this.adapters.has(name)) {
      throw new Error(
        `An SSO adapter is already registered for provider "${name}"`,
      );
    }

    this.adapters.set(name, adapter);
  }

  /**
   * Retrieves the SSO adapter registered with the specified name.
   * @param name The unique name identifying the SSO adapter.
   * @returns The corresponding SSO adapter instance.
   * @throws Error if no adapter is registered with the specified name.
   */
  get(name: string): ISsoAdapter {
    const adapter = this.adapters.get(name);

    if (!adapter) {
      throw new Error(
        `No SSO adapter registered for provider "${name}"`,
      );
    }

    return adapter;
  }

  /**
   * Checks if an SSO adapter is registered with the specified name.
   * @param name The unique name identifying the SSO adapter.
   * @returns True if an adapter is registered with the name, false otherwise.
   */
  has(name: string): boolean {
    return this.adapters.has(name);
  }
}