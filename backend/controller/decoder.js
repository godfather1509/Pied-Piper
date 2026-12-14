import { randomUUID } from 'crypto';
import fsPromise from 'fs/promises';
import path from 'path';
import { decodeBuffer } from '../utils/huffman.js';

export const Decoder = async (inputPath) => {
    try {
        const encodedBuffer = await fsPromise.readFile(inputPath);
        const decompressedBuffer = decodeBuffer(encodedBuffer);

        const dir = path.dirname(inputPath);
        const ext = path.extname(inputPath);
        const basename = path.basename(inputPath, ext);
        const decompressedPath = path.join(dir, `${basename}_${randomUUID()}_decompressed.txt`);

        await fsPromise.writeFile(decompressedPath, decompressedBuffer);
        const stats = await fsPromise.stat(decompressedPath);

        return {
            path: decompressedPath,
            size: stats.size
        };
    } catch (error) {
        console.error('Decompression failed:', error);
        throw error;
    }
};
