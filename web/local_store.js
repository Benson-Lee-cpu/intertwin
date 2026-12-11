/**
 * 100% Local Browser Persistence (IndexedDB with automatic localStorage fallback)
 * for Halftone Sculpt Studio — Project Library & Print Notes (Zero Backend / Zero Cloud).
 */

const DB_NAME = "halftone_sculpt_studio_db_v1";
const DB_VERSION = 1;
const STORE_PROJECTS = "projects";
const STORE_NOTES = "notes";

const FALLBACK_PROJECTS_KEY = "halftone_sculpt_projects_fallback_v1";
const FALLBACK_NOTES_KEY = "halftone_sculpt_notes_fallback_v1";

let dbPromise = null;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    if (typeof indexedDB === "undefined") {
      resolve(null);
      return;
    }
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
          db.createObjectStore(STORE_PROJECTS, { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains(STORE_NOTES)) {
          db.createObjectStore(STORE_NOTES, { keyPath: "id" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch (_err) {
      resolve(null);
    }
  });
  return dbPromise;
}

function readFallback(key) {
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch (_err) {
    return [];
  }
}

function writeFallback(key, list) {
  try {
    localStorage.setItem(key, JSON.stringify(list));
  } catch (_err) {
    // Ignore storage quota errors
  }
}

export function generateLocalId(prefix = "item") {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

async function getAllRecords(storeName, fallbackKey) {
  const db = await openDb();
  if (!db) return readFallback(fallbackKey);
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, "readonly");
      const req = tx.objectStore(storeName).getAll();
      req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
      req.onerror = () => resolve(readFallback(fallbackKey));
    } catch (_err) {
      resolve(readFallback(fallbackKey));
    }
  });
}

async function putRecord(storeName, fallbackKey, record) {
  const db = await openDb();
  if (!db) {
    const list = readFallback(fallbackKey).filter((item) => item.id !== record.id);
    list.push(record);
    writeFallback(fallbackKey, list);
    return record;
  }
  return new Promise((resolve, reject) => {
    try {
      const tx = db.transaction(storeName, "readwrite");
      tx.objectStore(storeName).put(record);
      tx.oncomplete = () => resolve(record);
      tx.onerror = () => reject(tx.error || new Error("IndexedDB write failed"));
    } catch (err) {
      reject(err);
    }
  });
}

async function removeRecord(storeName, fallbackKey, id) {
  const db = await openDb();
  if (!db) {
    const list = readFallback(fallbackKey).filter((item) => item.id !== id);
    writeFallback(fallbackKey, list);
    return;
  }
  return new Promise((resolve, reject) => {
    try {
      const tx = db.transaction(storeName, "readwrite");
      tx.objectStore(storeName).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error("IndexedDB delete failed"));
    } catch (err) {
      reject(err);
    }
  });
}

export async function listProjects() {
  const rows = await getAllRecords(STORE_PROJECTS, FALLBACK_PROJECTS_KEY);
  return rows.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

export async function saveProject(project) {
  const now = Date.now();
  const record = {
    ...project,
    id: project.id || generateLocalId("proj"),
    createdAt: project.createdAt || now,
    updatedAt: now,
  };
  return putRecord(STORE_PROJECTS, FALLBACK_PROJECTS_KEY, record);
}

export async function duplicateProject(id, copySuffix = "Copy") {
  const all = await listProjects();
  const src = all.find((p) => p.id === id);
  if (!src) return null;
  const now = Date.now();
  const clone = {
    ...JSON.parse(JSON.stringify(src)),
    id: generateLocalId("proj"),
    name: `${src.name || "Untitled"} (${copySuffix})`,
    createdAt: now,
    updatedAt: now,
  };
  return putRecord(STORE_PROJECTS, FALLBACK_PROJECTS_KEY, clone);
}

export async function deleteProject(id) {
  return removeRecord(STORE_PROJECTS, FALLBACK_PROJECTS_KEY, id);
}

export async function importProjectsFromJson(jsonText) {
  const parsed = JSON.parse(jsonText);
  const items = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.projects)
      ? parsed.projects
      : parsed && typeof parsed === "object"
        ? [parsed]
        : [];
  const imported = [];
  for (const raw of items) {
    if (!raw || typeof raw !== "object" || !raw.state) continue;
    const now = Date.now();
    const rec = {
      ...raw,
      id: generateLocalId("proj"),
      name: String(raw.name || "Imported Project").slice(0, 80),
      createdAt: raw.createdAt || now,
      updatedAt: now,
    };
    await putRecord(STORE_PROJECTS, FALLBACK_PROJECTS_KEY, rec);
    imported.push(rec);
  }
  return imported;
}

export async function listNotes() {
  const rows = await getAllRecords(STORE_NOTES, FALLBACK_NOTES_KEY);
  return rows.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}

export async function saveNote(note) {
  const now = Date.now();
  const record = {
    ...note,
    id: note.id || generateLocalId("note"),
    createdAt: note.createdAt || now,
  };
  return putRecord(STORE_NOTES, FALLBACK_NOTES_KEY, record);
}

export async function deleteNote(id) {
  return removeRecord(STORE_NOTES, FALLBACK_NOTES_KEY, id);
}
