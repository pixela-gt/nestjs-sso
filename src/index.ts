// Core types used across the SSO module.
export * from './core/types/sso.enums';
export * from './core/sso.constants';
export * from './core/classes/sso-adapter-registry';
export * from './core/classes/sso.service';

// Configuration interfaces for setting up SSO providers and options.
export * from './interfaces/config/sso-options.interface';
export * from './interfaces/config/sso-provider-config.interface';

// Interfaces related to SSO operations and data structures.
export * from './interfaces/data/sso-user.interface';
export * from './interfaces/data/sso-tokens.interface';
export * from './interfaces/data/sso-auth-result.interface';
export * from './interfaces/behavior/sso-transaction-store.interface';
export * from './interfaces/data/sso-auth-request.interface';
export * from './interfaces/data/sso-callback-request.interface';
export * from './interfaces/behavior/sso-adapter.interface';
export * from './interfaces/config/sso-module-async-options.interface';
export * from './interfaces/behavior/sso-adapter-factory.interface';

// Transaction store implementations for managing SSO transactions.
export * from './stores/in-memory-transaction.store';

// The main SSO module that can be registered synchronously or asynchronously.
export * from './sso.module';