import express from 'express';
import path from 'path';
import fs from 'fs';
import multer from 'multer';
import { v4 as uuidv4 } from 'uuid';
import { prisma } from '../config/db';
import { requireAuth } from '../middleware/auth';
import config from '../config/env';

const router = express.Router({ mergeParams: true });
router.use(requireAuth);

if (!fs.existsSync(config.uploadDir)) {
  fs.mkdirSync(config.uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, config.uploadDir),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `${uuidv4()}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: config.maxFileSizeMb * 1024 * 1024 },
});

function serializeAttachment<T extends { size_bytes: bigint }>(row: T) {
  return { ...row, size_bytes: Number(row.size_bytes) };
}

router.post('/:taskId/attachments', upload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: 'No file uploaded' });
      return;
    }
    const id = uuidv4();
    const attachment = await prisma.attachment.create({
      data: {
        id,
        task_id: req.params.taskId,
        uploaded_by: req.user!.id,
        filename: req.file.originalname,
        stored_name: req.file.filename,
        mime_type: req.file.mimetype,
        size_bytes: BigInt(req.file.size),
      },
    });
    res.status(201).json({ attachment: serializeAttachment(attachment) });
  } catch (err) {
    next(err);
  }
});

router.get('/:taskId/attachments', async (req, res, next) => {
  try {
    const attachments = await prisma.attachment.findMany({
      where: { task_id: req.params.taskId },
    });
    res.json({ attachments: attachments.map(serializeAttachment) });
  } catch (err) {
    next(err);
  }
});

router.get('/attachments/:attachmentId/download', async (req, res, next) => {
  try {
    const att = await prisma.attachment.findUnique({
      where: { id: req.params.attachmentId },
    });
    if (!att) {
      res.status(404).json({ error: 'Not found' });
      return;
    }
    const task = await prisma.task.findUnique({
      where: { id: att.task_id },
      select: { project_id: true },
    });
    const filePath = path.join(config.uploadDir, att.stored_name);
    if (!fs.existsSync(filePath)) {
      res.status(404).json({ error: 'File missing' });
      return;
    }
    res.setHeader('Content-Disposition', `attachment; filename="${att.filename}"`);
    res.setHeader('Content-Type', att.mime_type || 'application/octet-stream');
    res.setHeader('X-Project-Id', task?.project_id || '');
    fs.createReadStream(filePath).pipe(res);
  } catch (err) {
    next(err);
  }
});

export default router;
