import { ISsoTransactionStore } from '../interfaces/behavior/sso-transaction-store.interface';

interface ITransactionEntry {
  value: unknown;
  expiresAt: number;
}

export class InMemoryTransactionStore
  implements ISsoTransactionStore
{
  private readonly transactions = new Map<
    string,
    ITransactionEntry
  >();

  async save(
    key: string,
    value: unknown,
    ttlSeconds: number,
  ): Promise<void> {
    if (!Number.isFinite(ttlSeconds) || ttlSeconds <= 0) {
      throw new Error('Transaction TTL must be a positive number');
    }

    this.removeExpiredTransactions();

    this.transactions.set(key, {
      value,
      expiresAt: Date.now() + ttlSeconds * 1000,
    });
  }

  async get<T>(key: string): Promise<T | null> {
    const entry = this.getValidEntry(key);

    return entry ? (entry.value as T) : null;
  }

  async delete(key: string): Promise<void> {
    this.transactions.delete(key);
  }

  async consume<T>(key: string): Promise<T | null> {
    const entry = this.getValidEntry(key);

    if (!entry) {
      return null;
    }

    this.transactions.delete(key);

    return entry.value as T;
  }

  private getValidEntry(
    key: string,
  ): ITransactionEntry | null {
    const entry = this.transactions.get(key);

    if (!entry) {
      return null;
    }

    if (entry.expiresAt <= Date.now()) {
      this.transactions.delete(key);

      return null;
    }

    return entry;
  }

  private removeExpiredTransactions(): void {
    const now = Date.now();

    for (const [key, entry] of this.transactions) {
      if (entry.expiresAt <= now) {
        this.transactions.delete(key);
      }
    }
  }
}