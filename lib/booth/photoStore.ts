/**
 * Shots kept on this device (IndexedDB) so a refresh in Capture or Keep doesn't
 * lose them. Nothing here leaves the browser; only the finished strip is
 * uploaded, from Keep. Entries belong to one session: anything from another
 * session is deleted when the booth loads.
 */

const DB_NAME = "photobooth";
const STORE = "shots";

interface Row {
  key: string;
  sessionId: string;
  pose: number;
  /** JPEG data URL, as captured (mirrored, unfiltered). */
  url: string;
  /** Small JPEG frames around the shot, for the "live" GIF. */
  clip?: string[];
}

export interface StoredShot {
  url: string;
  clip?: string[];
}

let dbPromise: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") return Promise.reject(new Error("IndexedDB unavailable"));
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "key" });
    req.onsuccess = () => {
      const db = req.result;
      // Another tab upgrading or deleting the database: let it, reopen next time.
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => {
      dbPromise = null;
      reject(req.error);
    };
  });
  return dbPromise;
}

function tx<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore, done: (value: T) => void) => void): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(STORE, mode);
        let result: T;
        run(t.objectStore(STORE), (v) => (result = v));
        t.oncomplete = () => resolve(result);
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error);
      }),
  );
}

const key = (sessionId: string, pose: number) => `${sessionId}#${pose}`;

export function putShot(sessionId: string, pose: number, url: string, clip?: string[]): Promise<void> {
  return tx<void>("readwrite", (s) => void s.put({ key: key(sessionId, pose), sessionId, pose, url, clip } satisfies Row));
}

export function deleteShot(sessionId: string, pose: number): Promise<void> {
  return tx<void>("readwrite", (s) => void s.delete(key(sessionId, pose)));
}

/**
 * Shots of `sessionId` by pose. Deletes every other session's shots (or all of
 * them when `sessionId` is null).
 */
export function loadShots(sessionId: string | null): Promise<(StoredShot | null)[]> {
  return tx<(StoredShot | null)[]>("readwrite", (s, done) => {
    const shots: (StoredShot | null)[] = [];
    done(shots);
    const req = s.openCursor();
    req.onsuccess = () => {
      const cursor = req.result;
      if (!cursor) return;
      const row = cursor.value as Row;
      if (row.sessionId === sessionId) shots[row.pose] = { url: row.url, clip: row.clip };
      else cursor.delete();
      cursor.continue();
    };
  });
}

export function clearSessionShots(sessionId: string): Promise<void> {
  return tx<void>("readwrite", (s) => {
    const req = s.openCursor();
    req.onsuccess = () => {
      const cursor = req.result;
      if (!cursor) return;
      if ((cursor.value as Row).sessionId === sessionId) cursor.delete();
      cursor.continue();
    };
  });
}
