import fs from 'fs';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const defaultDbPath = path.resolve(__dirname, '../data/pied_piper.sqlite');
const dbPath = process.env.SQLITE_PATH
  ? path.resolve(__dirname, '..', process.env.SQLITE_PATH)
  : defaultDbPath;

let dbInstance = null;

export const getDb = () => {
  if (!dbInstance) {
    throw new Error('SQLite database has not been initialized. Call connectionDB() first.');
  }
  return dbInstance;
};

export const closeDB = () => {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
};

export const connectionDB = async () => {
  try {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });

    dbInstance = new DatabaseSync(dbPath);
    dbInstance.exec('PRAGMA journal_mode = WAL;');
    dbInstance.exec(`
      CREATE TABLE IF NOT EXISTS files (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        download_token TEXT UNIQUE NOT NULL,
        original_name TEXT NOT NULL,
        filename TEXT NOT NULL,
        path TEXT,
        size INTEGER NOT NULL,
        compressed_path TEXT,
        compressed_size INTEGER,
        compression_percentage REAL,
        expires_at TEXT,
        upload_time TEXT NOT NULL DEFAULT (datetime('now'))
      );
    `);

    console.log(`Connected to SQLite database at ${dbPath}`);
  } catch (error) {
    console.error('Unable to initialize SQLite database:', error);
    throw error;
  }
};
