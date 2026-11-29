/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export class MockLocalStorage {
  private store = new Map<string, string>();
  public quotaLimitBytes: number | null = null;
  public failNextSetItemError: string | null = null;
  public setItemCalls = 0;
  public rejectedKey: string | null = null;

  getItem(key: string): string | null {
    return this.store.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.setItemCalls += 1;
    if (key === this.rejectedKey) throw new Error('Mock storage key write failed');
    if (this.failNextSetItemError) {
      const msg = this.failNextSetItemError;
      this.failNextSetItemError = null;
      throw new Error(msg);
    }
    if (this.quotaLimitBytes !== null) {
      let currentTotal = 0;
      for (const [k, v] of this.store.entries()) {
        if (k !== key) currentTotal += v.length;
      }
      if (
        value.length > this.quotaLimitBytes ||
        currentTotal + value.length > this.quotaLimitBytes
      ) {
        const err = new Error('QuotaExceededError: Mock localStorage quota exceeded');
        err.name = 'QuotaExceededError';
        throw err;
      }
    }
    this.store.set(key, value);
  }

  removeItem(key: string): void {
    this.store.delete(key);
  }

  clear(): void {
    this.store.clear();
    this.quotaLimitBytes = null;
    this.failNextSetItemError = null;
    this.setItemCalls = 0;
    this.rejectedKey = null;
  }
}

export interface FakeIDBRequest<T = unknown> {
  result: T;
  error: Error | null;
  onsuccess: (() => void) | null;
  onerror: (() => void) | null;
  onupgradeneeded?: (() => void) | null;
}

interface FakeIDBTx {
  error: Error | null;
  oncomplete: (() => void) | null;
  onerror: (() => void) | null;
  onabort: (() => void) | null;
  aborted: boolean;
  pendingOps: number;
  hasScheduledCompletion: boolean;
  abort: () => void;
  objectStore: (name?: string) => {
    get: (key: string) => FakeIDBRequest;
    getAll: () => FakeIDBRequest;
    put: (val: { id?: string; projectId?: string }) => FakeIDBRequest;
    delete: (key: string) => FakeIDBRequest;
    openCursor: () => FakeIDBRequest;
  };
}

export class FakeIndexedDB {
  public records = new Map<string, unknown>();
  public auxiliaryStores = new Map<string, Map<string, unknown>>();
  public failNextDelete: string | null = null;
  public failNextPut: string | null = null;
  public failNextGetAll: string | null = null;
  public abortNextPutWithQuota = false;
  public afterReadAll?: () => void;
  public afterPut?: () => void;
  public putCalls = 0;
  public openDelayMs = 0;
  public getDelayMs = 0;

  reset(): void {
    this.records.clear();
    this.auxiliaryStores.clear();
    this.failNextDelete = null;
    this.failNextPut = null;
    this.failNextGetAll = null;
    this.abortNextPutWithQuota = false;
    this.afterReadAll = undefined;
    this.afterPut = undefined;
    this.putCalls = 0;
    this.openDelayMs = 0;
    this.getDelayMs = 0;
  }

  private getStoreMap(storeName?: string): Map<string, unknown> {
    if (!storeName || storeName === 'projects') {
      return this.records;
    }
    let map = this.auxiliaryStores.get(storeName);
    if (!map) {
      map = new Map<string, unknown>();
      this.auxiliaryStores.set(storeName, map);
    }
    return map;
  }

  private createObjectStore(
    tx: FakeIDBTx,
    scheduleCompleteIfIdle: () => void,
    storeName?: string
  ) {
    const storeMap = this.getStoreMap(storeName);
    const isPrimary = !storeName || storeName === 'projects';
    return {
      get: (key: string) => {
        tx.pendingOps += 1;
        const r: FakeIDBRequest = { result: undefined, error: null, onsuccess: null, onerror: null };
        setTimeout(() => {
          if (tx.aborted) return;
          const found = storeMap.get(key);
          r.result = found ? structuredClone(found) : undefined;
          r.onsuccess?.();
          tx.pendingOps -= 1;
          scheduleCompleteIfIdle();
        }, this.getDelayMs);
        return r;
      },
      getAll: () => {
        tx.pendingOps += 1;
        const r: FakeIDBRequest = { result: [], error: null, onsuccess: null, onerror: null };
        setTimeout(() => {
          tx.pendingOps -= 1;
          if (tx.aborted) return;
          if (isPrimary && this.failNextGetAll) {
            const msg = this.failNextGetAll;
            this.failNextGetAll = null;
            const err = new Error(msg);
            r.error = err;
            tx.error = err;
            r.onerror?.();
            tx.onerror?.();
            return;
          }
          r.result = Array.from(storeMap.values()).map((v) => structuredClone(v));
          r.onsuccess?.();
          if (isPrimary) this.afterReadAll?.();
          scheduleCompleteIfIdle();
        }, 0);
        return r;
      },
      put: (val: { id?: string; projectId?: string }) => {
        if (isPrimary) this.putCalls += 1;
        tx.pendingOps += 1;
        const recordKey = val.id ?? val.projectId ?? '';
        const r: FakeIDBRequest = { result: recordKey, error: null, onsuccess: null, onerror: null };
        setTimeout(() => {
          tx.pendingOps -= 1;
          if (tx.aborted) return;
          if (isPrimary && this.abortNextPutWithQuota) {
            this.abortNextPutWithQuota = false;
            const qErr = new Error('QuotaExceededError: IndexedDB disk quota reached');
            qErr.name = 'QuotaExceededError';
            tx.error = qErr;
            tx.aborted = true;
            tx.onabort?.();
            return;
          }
          if (isPrimary && this.failNextPut) {
            const msg = this.failNextPut;
            this.failNextPut = null;
            const err = new Error(msg);
            r.error = err;
            tx.error = err;
            r.onerror?.();
            tx.onerror?.();
            return;
          }
          storeMap.set(recordKey, structuredClone(val));
          if (isPrimary) this.afterPut?.();
          r.onsuccess?.();
          scheduleCompleteIfIdle();
        }, 0);
        return r;
      },
      delete: (key: string) => {
        tx.pendingOps += 1;
        const r: FakeIDBRequest = { result: undefined, error: null, onsuccess: null, onerror: null };
        setTimeout(() => {
          tx.pendingOps -= 1;
          if (tx.aborted) return;
          if (isPrimary && this.failNextDelete) {
            const msg = this.failNextDelete;
            this.failNextDelete = null;
            const err = new Error(msg);
            r.error = err;
            tx.error = err;
            r.onerror?.();
            tx.onerror?.();
            return;
          }
          storeMap.delete(key);
          r.onsuccess?.();
          scheduleCompleteIfIdle();
        }, 0);
        return r;
      },
      openCursor: () => {
        tx.pendingOps += 1;
        const r: FakeIDBRequest = { result: null, error: null, onsuccess: null, onerror: null };
        const entries = Array.from(storeMap.entries());
        let idx = 0;
        const advance = () => {
          setTimeout(() => {
            if (tx.aborted) return;
            if (idx < entries.length) {
              const [k, v] = entries[idx++];
              r.result = {
                key: k,
                value: structuredClone(v),
                delete: () => {
                  storeMap.delete(k);
                },
                continue: () => {
                  advance();
                },
              };
              r.onsuccess?.();
            } else {
              r.result = null;
              r.onsuccess?.();
              tx.pendingOps -= 1;
              scheduleCompleteIfIdle();
            }
          }, 0);
        };
        advance();
        return r;
      },
    };
  }

  private createTx = (): FakeIDBTx => {
    const storeCache = new Map<string, ReturnType<FakeIndexedDB['createObjectStore']>>();
    const tx: FakeIDBTx = {
      error: null,
      oncomplete: null,
      onerror: null,
      onabort: null,
      aborted: false,
      pendingOps: 0,
      hasScheduledCompletion: false,
      abort() {
        if (tx.aborted) return;
        tx.aborted = true;
        tx.error = tx.error ?? new Error('Transaction aborted');
        setTimeout(() => tx.onabort?.(), 0);
      },
      objectStore: (name?: string) => {
        const key = name ?? 'projects';
        let api = storeCache.get(key);
        if (!api) {
          api = this.createObjectStore(tx, scheduleCompleteIfIdle, key);
          storeCache.set(key, api);
        }
        return api;
      },
    };

    const scheduleCompleteIfIdle = () => {
      if (tx.aborted || tx.pendingOps > 0 || tx.hasScheduledCompletion) return;
      tx.hasScheduledCompletion = true;
      setTimeout(() => {
        tx.hasScheduledCompletion = false;
        if (!tx.aborted && tx.pendingOps === 0) {
          tx.oncomplete?.();
        }
      }, 0);
    };

    return tx;
  };

  open(_name: string, _version?: number): FakeIDBRequest {
    const db = {
      objectStoreNames: { contains: () => true },
      createObjectStore: () => ({}),
      transaction: this.createTx,
      close: () => {},
    };

    const req: FakeIDBRequest = {
      result: db,
      error: null,
      onsuccess: null,
      onerror: null,
      onupgradeneeded: null,
    };

    setTimeout(() => {
      req.onupgradeneeded?.();
      req.onsuccess?.();
    }, this.openDelayMs);

    return req;
  }
}

export function installMockBrowserStorage(mockLocal: MockLocalStorage, mockSession: MockLocalStorage, fakeIdb: FakeIndexedDB): void {
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      localStorage: mockLocal,
      sessionStorage: mockSession,
      indexedDB: fakeIdb,
    },
  });
}
