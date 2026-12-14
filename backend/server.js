import express from 'express';
import dotenv from 'dotenv';
import cors from 'cors';
import { connectionDB } from './config/db.js';
import fileRoutes from './routes/file.route.js';
import { startFileCleanup } from './utils/cleanup.js';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

app.use('/api/file', fileRoutes);

const startServer = async () => {
    try {
        await connectionDB();
        startFileCleanup();

        app.listen(PORT, () => {
            console.log(`Server started at port ${PORT}`);
        });
    } catch (error) {
        console.error('Failed to start server due to database initialization error.');
        process.exit(1);
    }
};

startServer();
