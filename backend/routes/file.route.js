import express from 'express';
import multer from 'multer';
import { uploadFile, downloadFile } from '../controller/files.controller.js';
import uploadTXT from '../middleware/uploadTxt.js';

const router = express.Router();

router.get('/download/:id', downloadFile);

router.post('/upload', uploadTXT.single('file'), uploadFile);

// Handle Multer upload errors (e.g., file size limit or invalid extension) with JSON responses
router.use((err, req, res, next) => {
    if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
            return res.status(413).json({
                success: false,
                message: 'File size exceeds the 5MB limit.'
            });
        }
        return res.status(400).json({
            success: false,
            message: err.message
        });
    }

    if (err) {
        return res.status(400).json({
            success: false,
            message: err.message || 'Invalid file upload.'
        });
    }

    next();
});

export default router;
