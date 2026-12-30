import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  clearRecords,
  deleteRecord as deleteRecordFromDb,
  getRecord,
  listRecords,
  putRecord,
} from '../../infrastructure/storage/historyRepository';
import type { TranscriptionRecord } from '../../types/transcription';

interface HistoryContextValue {
  records: TranscriptionRecord[];
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  addRecord: (record: TranscriptionRecord) => Promise<void>;
  updateRecord: (
    id: string,
    patch: Partial<Pick<TranscriptionRecord, 'editedText'>>,
  ) => Promise<TranscriptionRecord | null>;
  deleteRecord: (id: string) => Promise<void>;
  clearHistory: () => Promise<void>;
}

const HistoryContext = createContext<HistoryContextValue | null>(null);

function toMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function HistoryProvider({ children }: { children: ReactNode }) {
  const [records, setRecords] = useState<TranscriptionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const sortRecords = (items: TranscriptionRecord[]): TranscriptionRecord[] =>
    [...items].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const refresh = useCallback(async (): Promise<void> => {
    setLoading(true);
    try {
      const items = await listRecords();
      setRecords(items);
      setError(null);
    } catch (caught) {
      setError(toMessage(caught));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const addRecord = useCallback(async (record: TranscriptionRecord): Promise<void> => {
    try {
      await putRecord(record);
      setRecords((current) => sortRecords([record, ...current.filter((item) => item.id !== record.id)]));
      setError(null);
    } catch (caught) {
      const message = `No se pudo guardar el registro en IndexedDB: ${toMessage(caught)}`;
      setError(message);
      throw new Error(message);
    }
  }, []);

  const updateRecord = useCallback(
    async (
      id: string,
      patch: Partial<Pick<TranscriptionRecord, 'editedText'>>,
    ): Promise<TranscriptionRecord | null> => {
      try {
        const existing = await getRecord(id);
        if (!existing) return null;
        const updated: TranscriptionRecord = {
          ...existing,
          ...patch,
          updatedAt: new Date().toISOString(),
        };
        await putRecord(updated);
        setRecords((current) =>
          sortRecords(current.map((item) => (item.id === id ? updated : item))),
        );
        setError(null);
        return updated;
      } catch (caught) {
        const message = `No se pudo actualizar el registro: ${toMessage(caught)}`;
        setError(message);
        throw new Error(message);
      }
    },
    [],
  );

  const deleteRecord = useCallback(async (id: string): Promise<void> => {
    try {
      await deleteRecordFromDb(id);
      setRecords((current) => current.filter((item) => item.id !== id));
      setError(null);
    } catch (caught) {
      const message = `No se pudo eliminar el registro: ${toMessage(caught)}`;
      setError(message);
      throw new Error(message);
    }
  }, []);

  const clearHistory = useCallback(async (): Promise<void> => {
    try {
      await clearRecords();
      setRecords([]);
      setError(null);
    } catch (caught) {
      const message = `No se pudo vaciar el historial: ${toMessage(caught)}`;
      setError(message);
      throw new Error(message);
    }
  }, []);

  const value = useMemo<HistoryContextValue>(
    () => ({
      records,
      loading,
      error,
      refresh,
      addRecord,
      updateRecord,
      deleteRecord,
      clearHistory,
    }),
    [records, loading, error, refresh, addRecord, updateRecord, deleteRecord, clearHistory],
  );

  return <HistoryContext.Provider value={value}>{children}</HistoryContext.Provider>;
}

export function useHistory(): HistoryContextValue {
  const context = useContext(HistoryContext);
  if (!context) {
    throw new Error('useHistory debe usarse dentro de <HistoryProvider>.');
  }
  return context;
}
