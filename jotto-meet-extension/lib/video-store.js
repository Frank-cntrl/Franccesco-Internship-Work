// ══════════════════════════════════════════════════════════
// IndexedDB wrapper for video blob storage
// Shared between popup, editor, and content scripts
// ══════════════════════════════════════════════════════════

const DB_NAME = "jotto-videos";
const DB_VERSION = 1;
const STORE_NAME = "videos";

class VideoStoreClass {
  constructor() {
    this._db = null;
  }

  async init() {
    if (this._db) return this._db;
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: "id" });
        }
      };
      req.onsuccess = (e) => {
        this._db = e.target.result;
        resolve(this._db);
      };
      req.onerror = (e) => reject(e.target.error);
    });
  }

  async saveVideo(id, blob, metadata = {}) {
    const db = await this.init();
    const thumbnail = metadata.thumbnail || null;
    const record = {
      id,
      blob,
      thumbnail,
      title: metadata.title || id,
      duration: metadata.duration || 0,
      width: metadata.width || 0,
      height: metadata.height || 0,
      editConfig: metadata.editConfig || null,
      addedAt: metadata.addedAt || Date.now(),
    };
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve(record);
      tx.onerror = (e) => reject(e.target.error);
    });
  }

  async getVideo(id) {
    const db = await this.init();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = (e) => reject(e.target.error);
    });
  }

  async listVideos() {
    const db = await this.init();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => {
        const videos = (req.result || []).map((v) => ({
          id: v.id,
          title: v.title,
          duration: v.duration,
          width: v.width,
          height: v.height,
          thumbnail: v.thumbnail,
          editConfig: v.editConfig,
          addedAt: v.addedAt,
        }));
        videos.sort((a, b) => b.addedAt - a.addedAt);
        resolve(videos);
      };
      req.onerror = (e) => reject(e.target.error);
    });
  }

  async updateEditConfig(id, editConfig) {
    const db = await this.init();
    const record = await this.getVideo(id);
    if (!record) throw new Error(`Video "${id}" not found`);
    record.editConfig = editConfig;
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve(record);
      tx.onerror = (e) => reject(e.target.error);
    });
  }

  async deleteVideo(id) {
    const db = await this.init();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = (e) => reject(e.target.error);
    });
  }
}

// Singleton — works in popup, editor tab, and content scripts
const VideoStore = new VideoStoreClass();
