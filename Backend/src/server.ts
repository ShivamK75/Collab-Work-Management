import http from 'http';
import express from 'express';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { Server } from 'socket.io';
import config from './config/env';
import { verifyDatabaseConnection } from './config/db';
import { getRedis } from './redis/client';
import { errorHandler } from './middleware/errorHandler';
import { initSocket, initNotifReadRelay } from './socket';
import { startCronJobs } from './jobs/cron';
import { registerActivityListeners } from './listeners/activityListener';
import { flushBatch } from './services/activityService';

import authRoutes from './routes/auth';
import projectRoutes from './routes/projects';
import taskRoutes from './routes/tasks';
import commentRoutes from './routes/comments';
import notificationRoutes from './routes/notifications';
import analyticsRoutes from './routes/analytics';
import activityRoutes from './routes/activity';
import fileRoutes from './routes/files';

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: config.clientUrl, credentials: true },
});

initSocket(io);
registerActivityListeners(io);
void initNotifReadRelay(io).catch((e) => console.error('Notif read relay failed:', e));

app.use(cors({ origin: config.clientUrl, credentials: true }));
app.use(express.json());
app.use(rateLimit({ windowMs: 60 * 1000, max: 200 }));

app.use((req, _res, next) => {
  req.io = io;
  next();
});

app.get('/health', (_req, res) => res.json({ status: 'ok' }));

app.use('/api/auth', authRoutes);
app.use('/api/projects', projectRoutes);
app.use('/api/projects/:projectId/tasks', taskRoutes);
app.use('/api/projects/:projectId/tasks', commentRoutes);
app.use('/api/projects/:projectId/activity', activityRoutes);
app.use('/api/projects/:projectId/analytics', analyticsRoutes);
app.use('/api/projects/:projectId/tasks', fileRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/files', fileRoutes);

app.use(errorHandler);

process.on('SIGTERM', async () => {
  await flushBatch();
  process.exit(0);
});

startCronJobs(io);

async function start(): Promise<void> {
  try {
    await verifyDatabaseConnection();
    await getRedis();
  } catch {
    process.exit(1);
  }

  server.listen(config.port, () => {
    console.log(`API listening on http://localhost:${config.port}`);
  });
}

void start();

export { app, server, io };
