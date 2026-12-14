import fsPromise from 'fs/promises';
import path from 'path';
import { encodeBuffer } from '../utils/huffman.js';

export const Encoder = async (inputPath) => {
    try {
        const data = await fsPromise.readFile(inputPath);
        const compressedBuffer = encodeBuffer(data);

        const dir = path.dirname(inputPath);
        const ext = path.extname(inputPath);
        const basename = path.basename(inputPath, ext);
        const compressedPath = path.join(dir, `${basename}_compressed.huff`);

        await fsPromise.writeFile(compressedPath, compressedBuffer);
        const stats = await fsPromise.stat(compressedPath);

        return {
            path: compressedPath,
            size: stats.size
        };
    } catch (error) {
        console.error('Compression failed:', error);
        throw error;
    }
};
