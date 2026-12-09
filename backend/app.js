import "./src/utils/jwt/buffer-polyfill.js";
import "dotenv/config";
import { logging } from './src/utils/logging/index.js';
import { prisma } from './src/prisma/client.js';

// APP_MODE: all (padrão: API + 1 worker no mesmo processo) | api | worker
const mode = process.env.APP_MODE || 'all';
if (!['all', 'api', 'worker'].includes(mode)) {
    console.error(`APP_MODE inválido: "${mode}" (use all, api ou worker)`);
    process.exit(1);
}

const logger = logging.getLogger(process.env.LOGGING_BASE_NAME);
logger.addTransport(new logging.transports.Console({ level: logging.UNIT, timezone: process.env.LOGGING_TIMEZONE }))
logger.addTransport(new logging.transports.FileRotate({
    level: logging.UNIT,
    timezone: process.env.LOGGING_TIMEZONE,
    filename: process.env.LOGGING_FILENAME || 'runtime.log',
    maxSize: '20m',
    maxFiles: '7d',
}))

let api, worker;
try {
    if (mode !== 'worker') {
        const { startApi } = await import('./src/api.js');
        api = await startApi();
        logger.info(`api listening on port ${process.env.FASTIFY_PORT || 3000}`);
    }
    if (mode !== 'api') {
        const { startWorker } = await import('./src/worker.js');
        worker = startWorker();
    }
    logger.info(`started in mode "${mode}"`);
} catch (err) {
    logger.error(err.stack);
    process.exit(1);
}

const shutdown = async (signal) => {
    logger.info(`${signal} received, shutting down`);
    try {
        await worker?.stop();
        await api?.close();
        await prisma.$disconnect();
    } catch (err) {
        logger.error(err.stack);
    }
    process.exit(0);
};
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
