import type { TranscriptionRecord } from '../../types/transcription';

const DB_NAME = 'local-voice-ai-lab';
const DB_VERSION = 1;
const STORE_NAME = 'records';

function openDatabase(): Promise<IDBDatabase> {
  return new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB no está disponible en este navegador.'));
      return;
    }

    let request: IDBOpenDBRequest;
    try {
      request = indexedDB.open(DB_NAME, DB_VERSION);
    } catch (error) {
      reject(
        new Error(
          `No se pudo abrir IndexedDB: ${error instanceof Error ? error.message : String(error)}`,
        ),
      );
      return;
    }

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('createdAt', 'createdAt', { unique: false });
        store.createIndex('kind', 'kind', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('No se pudo abrir la base de datos local.'));
    request.onblocked = () => reject(new Error('IndexedDB está bloqueada por otra pestaña.'));
  });
}

async function runTransaction<T>(
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openDatabase();
  return new Promise<T>((resolve, reject) => {
    let result: T;
    let settled = false;
    const fail = (error: unknown): void => {
      if (settled) return;
      settled = true;
      db.close();
      reject(error instanceof Error ? error : new Error(String(error)));
    };

    try {
      const transaction = db.transaction(STORE_NAME, mode);
      const store = transaction.objectStore(STORE_NAME);
      const request = operation(store);

      request.onsuccess = () => {
        result = request.result;
      };
      transaction.oncomplete = () => {
        if (settled) return;
        settled = true;
        db.close();
        resolve(result);
      };
      transaction.onerror = () => fail(transaction.error ?? new Error('La transacción de IndexedDB falló.'));
      transaction.onabort = () => fail(transaction.error ?? new Error('La transacción de IndexedDB fue abortada.'));
    } catch (error) {
      fail(error);
    }
  });
}

/** Devuelve todos los registros ordenados del más reciente al más antiguo. */
export async function listRecords(): Promise<TranscriptionRecord[]> {
  const records = await runTransaction<TranscriptionRecord[]>('readonly', (store) =>
    store.getAll() as IDBRequest<TranscriptionRecord[]>,
  );
  return records.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function getRecord(id: string): Promise<TranscriptionRecord | undefined> {
  return runTransaction<TranscriptionRecord | undefined>('readonly', (store) =>
    store.get(id) as IDBRequest<TranscriptionRecord | undefined>,
  );
}

export async function putRecord(record: TranscriptionRecord): Promise<void> {
  await runTransaction<IDBValidKey>('readwrite', (store) => store.put(record));
}

export async function deleteRecord(id: string): Promise<void> {
  await runTransaction<undefined>('readwrite', (store) => store.delete(id) as IDBRequest<undefined>);
}

export async function clearRecords(): Promise<void> {
  await runTransaction<undefined>('readwrite', (store) => store.clear() as IDBRequest<undefined>);
}

export async function countRecords(): Promise<number> {
  return runTransaction<number>('readonly', (store) => store.count());
}
