import dotenv from 'dotenv';
import { Encoder } from './encoder.js';
import { Decoder } from './decoder.js';
import fs from 'fs';
import fsPromise from 'fs/promises';
import { File } from '../models/File.js';

dotenv.config();

export const uploadFile = async (req, res) => {
    const file = req.file;

    try {
        if (!file) {
            return res.status(400).json({
                success: false,
                message: 'No file uploaded or invalid file type. Only .txt files are allowed.'
            });
        }

        const compressedFile = await Encoder(file.path);

        const compressedPath = typeof compressedFile === 'string'
            ? compressedFile
            : (compressedFile?.path ?? null);
        const compressedSize = typeof compressedFile === 'object' && compressedFile?.size !== undefined
            ? compressedFile.size
            : null;

        let compressionPercentage = 0;
        if (compressedSize !== null && file.size > 0) {
            compressionPercentage = parseFloat(((file.size - compressedSize) / file.size * 100).toFixed(2));
        }

        const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

        const fileRecord = File.create({
            original_name: file.originalname,
            filename: file.filename,
            path: null,
            size: file.size,
            compressed_path: compressedPath,
            compressed_size: compressedSize,
            compression_percentage: compressionPercentage,
            expires_at: expiresAt
        });

        const downloadLink = `${req.protocol}://${req.get('host')}/api/file/download/${fileRecord.download_token}`;

        res.status(201).json({
            success: true,
            message: 'File uploaded, compressed, and saved to DB successfully',
            downloadLink,
            metadata: {
                originalSize: fileRecord.size,
                compressedSize: fileRecord.compressed_size,
                compressionPercentage: fileRecord.compression_percentage,
                expiresAt: fileRecord.expires_at
            },
            file: {
                id: fileRecord.id,
                download_token: fileRecord.download_token,
                original_name: fileRecord.original_name,
                filename: fileRecord.filename,
                path: fileRecord.path,
                size: fileRecord.size,
                compressed_path: fileRecord.compressed_path,
                compressed_size: fileRecord.compressed_size,
                compression_percentage: fileRecord.compression_percentage,
                expires_at: fileRecord.expires_at
            }
        });
    } catch (error) {
        console.error('Error in uploadFile:', error);
        res.status(500).json({
            success: false,
            message: 'Server error during file upload',
            error: error.message
        });
    } finally {
        if (file?.path && fs.existsSync(file.path)) {
            await fsPromise.unlink(file.path).catch((unlinkErr) => {
                console.error('Error deleting temporary upload:', unlinkErr);
            });
        }
    }
};

export const downloadFile = async (req, res) => {
    try {
        const { id } = req.params;
        const fileRecord = File.findByToken(id);

        if (!fileRecord) {
            return res.status(404).json({ success: false, message: 'File not found' });
        }

        if (fileRecord.expires_at && new Date() > new Date(fileRecord.expires_at)) {
            if (fileRecord.compressed_path && fs.existsSync(fileRecord.compressed_path)) {
                await fsPromise.unlink(fileRecord.compressed_path);
            }
            File.deleteById(fileRecord.id);
            return res.status(410).json({ success: false, message: 'Link has expired' });
        }

        const filePath = fileRecord.compressed_path || fileRecord.path;

        if (filePath && fs.existsSync(filePath)) {
            const decompressedFile = await Decoder(filePath);

            res.download(decompressedFile.path, fileRecord.original_name, (err) => {
                if (err) {
                    console.error('Error during download:', err);
                }

                fs.unlink(decompressedFile.path, (unlinkErr) => {
                    if (unlinkErr && unlinkErr.code !== 'ENOENT') {
                        console.error('Error deleting decompressed file:', unlinkErr);
                    }
                });
            });
        } else {
            res.status(404).json({ success: false, message: 'File not found on server' });
        }
    } catch (error) {
        console.error('Error in downloadFile:', error);
        res.status(500).json({ success: false, message: 'Server error', error: error.message });
    }
};
