import express from 'express';
import cookieParser from 'cookie-parser';
import multer from 'multer';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PUBLIC_DIR } from './upload.js';
import { BARANGAYS, CITY, TRADES, RULES } from './config.js';
import { paymongoEnabled } from './paymongo.js';
import { startAutoRelease } from './autoRelease.js';
import authRoutes from './routes/auth.js';
import workerRoutes from './routes/workers.js';
import jobRoutes from './routes/jobs.js';
import onboardingRoutes from './routes/onboarding.js';
import adminRoutes from './routes/admin.js';
import meRoutes from './routes/me.js';
import { paymongoWebhook } from './routes/webhooks.js';

for (const key of ['DATABASE_URL', 'JWT_SECRET']) {
  if (!process.env[key]) {
    console.error(`Missing ${key}. Copy server/.env.example to server/.env and fill it in.`);
    process.exit(1);
  }
}

const here = path.dirname(fileURLToPath(import.meta.url));
const app = express();
// Requests arrive through a proxy on this machine (Vite in development, or a reverse proxy in production),
// so take the visitor's IP from X-Forwarded-For, but only when it is set by a local proxy.
app.set('trust proxy', 'loopback');

// The webhook needs the raw body to check PayMongo's signature, so it comes before express.json().
app.post('/api/webhooks/paymongo', express.raw({ type: '*/*' }), paymongoWebhook);

app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());
app.use('/uploads/public', express.static(PUBLIC_DIR));
app.use('/seed-assets', express.static(path.resolve(here, '../seed-assets')));

app.get('/api/meta', (req, res) => {
  res.json({ city: CITY, trades: TRADES, barangays: BARANGAYS, rules: RULES, payments: paymongoEnabled() ? 'paymongo-test' : 'simulated' });
});
app.use('/api/auth', authRoutes);
app.use('/api/workers', workerRoutes);
app.use('/api/jobs', jobRoutes);
app.use('/api/onboarding', onboardingRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/me', meRoutes);
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));

// Turn thrown errors into JSON the React app can show.
app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    return res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'That file is too big.' : 'Upload failed. Try again.' });
  }
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status >= 500 ? 'Something went wrong on the server.' : err.message });
});

const port = Number(process.env.PORT || 4000);
app.listen(port, () => {
  console.log(`HandyHub API on http://localhost:${port}`);
  console.log(`Payments: ${paymongoEnabled() ? 'PayMongo test mode' : 'simulated (no PAYMONGO_SECRET_KEY set)'}`);
  console.log(`Auto-release after ${RULES.autoReleaseHours} hour(s)`);
});
startAutoRelease();
