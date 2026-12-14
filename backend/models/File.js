import { randomUUID } from 'crypto';
import { getDb } from '../config/db.js';

export const File = {
    create({
        original_name,
        filename,
        path = null,
        size,
        compressed_path = null,
        compressed_size = null,
        compression_percentage = null,
        expires_at = null
    }) {
        const db = getDb();
        const download_token = randomUUID();
        const expiresAtIso = expires_at instanceof Date ? expires_at.toISOString() : expires_at;
        const uploadTimeIso = new Date().toISOString();

        const stmt = db.prepare(`
            INSERT INTO files (
                download_token,
                original_name,
                filename,
                path,
                size,
                compressed_path,
                compressed_size,
                compression_percentage,
                expires_at,
                upload_time
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);

        const result = stmt.run(
            download_token,
            original_name,
            filename,
            path,
            size,
            compressed_path,
            compressed_size,
            compression_percentage,
            expiresAtIso,
            uploadTimeIso
        );

        return this.findById(Number(result.lastInsertRowid));
    },

    findById(id) {
        const db = getDb();
        return db.prepare('SELECT * FROM files WHERE id = ?').get(id) || null;
    },

    findByToken(downloadToken) {
        const db = getDb();
        return db.prepare('SELECT * FROM files WHERE download_token = ?').get(downloadToken) || null;
    },

    findExpired(beforeDate = new Date()) {
        const db = getDb();
        const cutoff = beforeDate instanceof Date ? beforeDate.toISOString() : beforeDate;
        return db.prepare('SELECT * FROM files WHERE expires_at IS NOT NULL AND expires_at < ?').all(cutoff);
    },

    deleteById(id) {
        const db = getDb();
        return db.prepare('DELETE FROM files WHERE id = ?').run(id);
    }
};
