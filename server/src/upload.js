import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { HttpError } from './errors.js';
import { RULES } from './config.js';

const here = path.dirname(fileURLToPath(import.meta.url));
export const UPLOAD_DIR = path.resolve(here, '../uploads');
export const PUBLIC_DIR = path.join(UPLOAD_DIR, 'public');    // job photos, videos
export const PRIVATE_DIR = path.join(UPLOAD_DIR, 'private');  // IDs and certificates (admin only)
for (const dir of [PUBLIC_DIR, PRIVATE_DIR]) fs.mkdirSync(dir, { recursive: true });

const PRIVATE_FIELDS = ['idDoc', 'certDoc'];
const EXT = {
  'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp',
  'video/mp4': '.mp4', 'video/webm': '.webm', 'video/quicktime': '.mov',
  'application/pdf': '.pdf',
};

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, PRIVATE_FIELDS.includes(file.fieldname) ? PRIVATE_DIR : PUBLIC_DIR),
  filename: (req, file, cb) => cb(null, crypto.randomUUID() + (EXT[file.mimetype] || '')),
});

const only = (allowed, label) => (req, file, cb) => {
  const ok = allowed.some((t) => (t.endsWith('/') ? file.mimetype.startsWith(t) : file.mimetype === t));
  cb(ok ? null : new HttpError(400, `Please upload ${label}.`), ok);
};

export const imageUpload = multer({ storage, limits: { fileSize: 8e6 }, fileFilter: only(['image/'], 'a photo') });
// The customer's photo of the problem: phone cameras at full quality often go past 8 MB.
export const issuePhotoUpload = multer({ storage, limits: { fileSize: RULES.issuePhotoMaxMB * 1e6 }, fileFilter: only(['image/'], 'a photo') });
export const videoUpload = multer({ storage, limits: { fileSize: 60e6 }, fileFilter: only(['video/'], 'a video') });
export const docUpload = multer({ storage, limits: { fileSize: 10e6 }, fileFilter: only(['image/', 'application/pdf'], 'a photo or PDF') });

// URL the browser can load for a public upload
export const publicUrl = (file) => (file ? `/uploads/public/${file.filename}` : null);
