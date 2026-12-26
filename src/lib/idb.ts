/** Decks and pictures in the browser's IndexedDB. */

export type LocalDeck = {
  id: string;
  text: string;
  title: string;
  folder: string;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
  /** Account the deck belongs to; null until it is saved to one. */
  owner: string | null;
  /** Server revision this copy is based on; 0 when never saved there. */
  rev: number;
  /** Changed here since the last save to the account. */
  dirty: boolean;
  /** Names a version kept after 2 devices changed the same deck. */
  label: string;
  /** Seconds each slide took in the last rehearsal. */
  rehearsal: number[] | null;
};

export type LocalPicture = {
  hash: string;
  blob: Blob;
  type: string;
  w: number;
  h: number;
  lum: string;
  addedAt: number;
};

let opened: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  opened ??= new Promise((resolve, reject) => {
    const r = indexedDB.open('lectern', 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('decks', { keyPath: 'id' });
      r.result.createObjectStore('pictures', { keyPath: 'hash' });
      r.result.createObjectStore('settings');
    };
    r.onsuccess = () => {
      // Another tab may need to upgrade; let go so it can.
      r.result.onversionchange = () => {
        r.result.close();
        opened = null;
      };
      resolve(r.result);
    };
    r.onerror = () => {
      opened = null;
      reject(r.error ?? new Error('This browser blocked its storage.'));
    };
  });
  return opened;
}

type StoreName = 'decks' | 'pictures' | 'settings';

async function run<T>(store: StoreName, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const req = fn(tx.objectStore(store));
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = tx.onabort = () => reject(tx.error ?? new Error('Saving to this browser failed.'));
  });
}

export const idb = {
  decks: () => run<LocalDeck[]>('decks', 'readonly', (s) => s.getAll()),
  deck: (id: string) => run<LocalDeck | undefined>('decks', 'readonly', (s) => s.get(id)),
  putDeck: (d: LocalDeck) => run('decks', 'readwrite', (s) => s.put(d)),
  deleteDeck: (id: string) => run('decks', 'readwrite', (s) => s.delete(id)),
  picture: (hash: string) => run<LocalPicture | undefined>('pictures', 'readonly', (s) => s.get(hash)),
  pictureKeys: () => run<IDBValidKey[]>('pictures', 'readonly', (s) => s.getAllKeys()),
  putPicture: (p: LocalPicture) => run('pictures', 'readwrite', (s) => s.put(p)),
  deletePicture: (hash: string) => run('pictures', 'readwrite', (s) => s.delete(hash)),
  setting: <T>(key: string) => run<T | undefined>('settings', 'readonly', (s) => s.get(key)),
  putSetting: (key: string, value: unknown) => run('settings', 'readwrite', (s) => s.put(value, key)),
  /**
   * Changes a deck in 1 transaction, so 2 tabs or a save that arrives late
   * can never overwrite each other's newer words.
   */
  async changeDeck(id: string, fn: (d: LocalDeck | undefined) => LocalDeck | null | undefined): Promise<LocalDeck | undefined> {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('decks', 'readwrite');
      const s = tx.objectStore('decks');
      let out: LocalDeck | undefined;
      const r = s.get(id) as IDBRequest<LocalDeck | undefined>;
      r.onsuccess = () => {
        const next = fn(r.result);
        out = next ?? undefined;
        if (next) s.put(next);
        else if (next === null) s.delete(id);
        else out = r.result;
      };
      tx.oncomplete = () => resolve(out);
      tx.onerror = tx.onabort = () => reject(tx.error ?? new Error('Saving to this browser failed.'));
    });
  }
};
