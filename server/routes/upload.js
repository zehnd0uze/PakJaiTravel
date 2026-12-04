import express from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const JWT_SECRET = process.env.JWT_SECRET || 'pakjai-secret-key-change-in-production';

const router = express.Router();

// Uploads live inside the persistent "data" folder
const uploadDir = path.join(__dirname, '../data/uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

// Only signed-in users may upload
const authenticate = (req, res, next) => {
  const token = req.header('Authorization')?.replace('Bearer ', '');
  if (!token) return res.status(401).json({ error: 'Sign in to upload photos.' });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: 'Invalid token.' });
  }
};

/** Tells the real image format from the first bytes; null for anything else */
const sniffImage = buf => {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  const gif = buf.toString('ascii', 0, 6);
  if (gif === 'GIF87a' || gif === 'GIF89a') return 'gif';
  return null;
};

// Keep files in memory until they pass the checks; nothing unchecked touches disk
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 10, fields: 5 },
});

// POST /api/upload -> multipart/form-data, field "images", photos only
router.post('/', authenticate, (req, res) => {
  upload.array('images', 10)(req, res, err => {
    if (err) {
      const msg = err.code === 'LIMIT_FILE_SIZE' ? 'Each photo must be under 5 MB.' : 'Upload failed.';
      return res.status(400).json({ error: msg });
    }
    if (!req.files || req.files.length === 0) {
      return res.status(400).json({ error: 'No files uploaded' });
    }

    const checked = req.files.map(file => ({ file, ext: sniffImage(file.buffer) }));
    if (checked.some(c => !c.ext)) {
      return res.status(415).json({ error: 'Only JPG, PNG, WEBP or GIF photos can be uploaded.' });
    }

    // random names with the extension of the real format; the user's file name is never used
    const urls = checked.map(({ file, ext }) => {
      const name = `${crypto.randomUUID()}.${ext}`;
      fs.writeFileSync(path.join(uploadDir, name), file.buffer, { flag: 'wx' });
      return `/uploads/${name}`;
    });
    res.json({ urls });
  });
});

export default router;
