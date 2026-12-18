import { InMemoryTransactionStore } from './in-memory-transaction.store';

describe('InMemoryTransactionStore', () => {
  let store: InMemoryTransactionStore;

  const key = 'sso:oidc:test-provider:test-state';

  const transaction = {
    state: 'test-state',
    nonce: 'test-nonce',
    codeVerifier: 'test-code-verifier',
  };

  const ttlSeconds = 300;

  beforeEach(() => {
    jest.useFakeTimers();

    store = new InMemoryTransactionStore();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('save', () => {
    it('should save a transaction', async () => {
      await store.save(key, transaction, ttlSeconds);

      const result = await store.get(key);

      expect(result).toEqual(transaction);
    });

    it.each([0, -1, NaN, Infinity, -Infinity])(
      'should reject an invalid TTL: %s',
      async (invalidTtl) => {
        await expect(
          store.save(key, transaction, invalidTtl),
        ).rejects.toThrow(
          'Transaction TTL must be a positive number',
        );
      },
    );
  });

  describe('get', () => {
    it('should return an existing transaction', async () => {
      await store.save(key, transaction, ttlSeconds);

      const result = await store.get(key);

      expect(result).toEqual(transaction);
    });

    it('should return null for a nonexistent transaction', async () => {
      const result = await store.get('nonexistent-key');

      expect(result).toBeNull();
    });

    it('should not remove the transaction after reading it', async () => {
      await store.save(key, transaction, ttlSeconds);

      expect(await store.get(key)).toEqual(transaction);
      expect(await store.get(key)).toEqual(transaction);
    });

    it('should return a transaction before its expiration', async () => {
      await store.save(key, transaction, ttlSeconds);

      jest.advanceTimersByTime(299_999);

      expect(await store.get(key)).toEqual(transaction);
    });

    it('should return null when the transaction expires', async () => {
      await store.save(key, transaction, ttlSeconds);

      jest.advanceTimersByTime(300_000);

      expect(await store.get(key)).toBeNull();
    });
  });

  describe('delete', () => {
    it('should delete an existing transaction', async () => {
      await store.save(key, transaction, ttlSeconds);

      await store.delete(key);

      expect(await store.get(key)).toBeNull();
    });

    it('should not throw when deleting a nonexistent transaction', async () => {
      await expect(
        store.delete('nonexistent-key'),
      ).resolves.toBeUndefined();
    });
  });

  describe('consume', () => {
    it('should return and remove an existing transaction', async () => {
      await store.save(key, transaction, ttlSeconds);

      const result = await store.consume(key);

      expect(result).toEqual(transaction);
      expect(await store.get(key)).toBeNull();
    });

    it('should return null for a nonexistent transaction', async () => {
      const result = await store.consume('nonexistent-key');

      expect(result).toBeNull();
    });

    it('should not allow consuming a transaction twice', async () => {
      await store.save(key, transaction, ttlSeconds);

      const firstResult = await store.consume(key);
      const secondResult = await store.consume(key);

      expect(firstResult).toEqual(transaction);
      expect(secondResult).toBeNull();
    });

    it('should return null for an expired transaction', async () => {
      await store.save(key, transaction, ttlSeconds);

      jest.advanceTimersByTime(300_000);

      expect(await store.consume(key)).toBeNull();
    });

    it('should allow only one concurrent consumption', async () => {
      await store.save(key, transaction, ttlSeconds);

      const results = await Promise.all(
        Array.from({ length: 10 }, () =>
          store.consume(key),
        ),
      );

      const successfulResults = results.filter(
        (result) => result !== null,
      );

      const unsuccessfulResults = results.filter(
        (result) => result === null,
      );

      expect(successfulResults).toHaveLength(1);
      expect(successfulResults[0]).toEqual(transaction);
      expect(unsuccessfulResults).toHaveLength(9);
    });
  });
});