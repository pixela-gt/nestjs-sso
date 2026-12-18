/**
 * Defines the contract for a store used to manage transaction data in SSO operations.
 */

export interface ISsoTransactionStore {
  /**
   * Saves a transaction in the store with a specified time-to-live (TTL).
   * @param key The unique key identifying the transaction.
   * @param value The transaction data to be stored.
   * @param ttlSeconds The time-to-live for the transaction in seconds.
   */
  save(
    key: string,
    value: unknown,
    ttlSeconds: number,
  ): Promise<void>;

  /**
   * Retrieves a transaction from the store by its key.
   * @param key The unique key identifying the transaction.
   * @returns The transaction data if found, otherwise null.
   */
  get<T>(key: string): Promise<T | null>;

  /**
   * Retrieves and removes a transaction from the store by its key.
   * @param key The unique key identifying the transaction.
   * @returns The transaction data if found, otherwise null.
   */
  consume<T>(key: string): Promise<T | null>;

  /**
   * Deletes a transaction from the store by its key.
   * @param key The unique key identifying the transaction.
   */
  delete(key: string): Promise<void>;
}