// npm run db:setup
// Creates the database if needed, rebuilds every table and adds sample data.
// WARNING: this erases all existing HandyHub data in that database.
import pg from 'pg';
import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import { fileURLToPath } from 'node:url';
import { PRIVATE_DIR } from '../upload.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const SAMPLE_PASSWORD = 'demo1234';
const A = '/seed-assets/'; // sample photos shipped with the project

async function ensureDatabase() {
  const url = new URL(process.env.DATABASE_URL);
  const name = decodeURIComponent(url.pathname.slice(1));
  if (!/^[a-zA-Z0-9_]+$/.test(name)) throw new Error(`Unusual database name "${name}". Use letters, numbers and _ only.`);
  url.pathname = '/postgres';
  const admin = new pg.Client({ connectionString: url.toString() });
  await admin.connect();
  const exists = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [name]);
  if (!exists.rowCount) {
    await admin.query(`CREATE DATABASE ${name}`);
    console.log(`Created database "${name}"`);
  }
  await admin.end();
}

async function seed(c) {
  const hash = await bcrypt.hash(SAMPLE_PASSWORD, 10);
  const user = async (email, role, name, barangay, extra = {}) => (await c.query(
    `INSERT INTO users (email, password_hash, role, name, barangay, strikes) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
    [email, hash, role, name, barangay, extra.strikes || 0],
  )).rows[0].id;

  // Several admins share the dispute queue
  const carla = await user('admin@handyhub.ph', 'admin', 'Carla Aquino', null);
  await user('admin2@handyhub.ph', 'admin', 'Paolo Villanueva', null);
  const delacruz = await user('delacruz@demo.ph', 'customer', 'Dela Cruz household', 'San Roque');
  const santos = await user('santos@demo.ph', 'customer', 'Santos household', 'San Roque');
  const garcia = await user('garcia@demo.ph', 'customer', 'Garcia household', 'San Roque');
  const lim = await user('lim@demo.ph', 'customer', 'Lim household', 'San Roque');
  const reyes = await user('reyes@demo.ph', 'customer', 'Reyes household', 'Tungkong Mangga', { strikes: 1 });

  // Sample ID and certificate files live in the private folder, like real uploads.
  for (const f of ['id-card.svg', 'tesda-cert.svg']) {
    fs.copyFileSync(path.resolve(here, '../../seed-assets', f), path.join(PRIVATE_DIR, `sample-${f}`));
  }
  // p.cert = certificate name (optional). Verified workers' certificates are already checked; pending ones wait for the admin.
  const worker = async (email, name, barangay, trade, p) => {
    const id = await user(email, 'worker', name, barangay);
    const certStatus = p.cert ? (p.status === 'verified' ? 'verified' : 'pending') : null;
    await c.query(
      `INSERT INTO worker_profiles (user_id, trade, status, cert_name, id_doc, cert_doc, cert_status, quiz_score, jobs_done)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [id, trade, p.status, p.cert || null, p.id ? 'sample-id-card.svg' : null, p.cert ? 'sample-tesda-cert.svg' : null,
        certStatus, p.quiz ?? null, p.jobs || 0],
    );
    for (let i = 0; i < (p.photos || 0); i++) {
      await c.query('INSERT INTO worker_photos (worker_id, path) VALUES ($1, $2)', [id, `${A}past-work.svg`]);
    }
    return id;
  };
  // jobs = completed jobs from before the app (the seeded finished jobs below add to these)
  const ramon = await worker('ramon@demo.ph', 'Ramon Dizon', 'San Roque', 'Electrical',
    { status: 'verified', cert: 'TESDA NC II · Electrical Installation and Maintenance', id: true, quiz: 4, photos: 5, jobs: 11 });
  const jun = await worker('jun@demo.ph', 'Jun Pascual', 'Tungkong Mangga', 'Plumbing',
    { status: 'verified', cert: 'TESDA NC II · Plumbing', id: true, quiz: 4, photos: 4, jobs: 5 });
  // Lito has no TESDA certificate (it's optional), so he has no TESDA badge
  const lito = await worker('lito@demo.ph', 'Lito Santiago', 'Graceville', 'Aircon',
    { status: 'verified', id: true, quiz: 4, photos: 3, jobs: 0 });
  await worker('ana@demo.ph', 'Ana Bautista', 'Tungkong Mangga', 'Electrical',
    { status: 'pending', cert: 'TESDA NC II · Electrical Installation and Maintenance', id: true, quiz: 4, photos: 4 });
  await worker('rico@demo.ph', 'Rico Mendoza', 'San Roque', 'Plumbing', { status: 'pending' });

  const trade = { [ramon]: 'electrical', [jun]: 'plumbing', [lito]: 'aircon' };
  const job = async (cust, w, title, desc, price, status, hoursAgo, extra = {}) => {
    const t = trade[w];
    const { rows } = await c.query(
      `INSERT INTO jobs (customer_id, worker_id, title, description, issue_photo, price, status, payment_ref,
                         before_photo, before_lat, before_lng, before_at, after_photo, after_lat, after_lng, after_at,
                         done_at, closed_at, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'mock_seed',
               $8, 14.8139, 121.0450, NOW() - make_interval(hours => $9 - 2),
               $10, 14.8139, 121.0450, NOW() - make_interval(hours => $9),
               NOW() - make_interval(hours => $9), $11, NOW() - make_interval(hours => $9 + 6))
       RETURNING id`,
      [cust, w, title, desc, `${A}issue-${t}.svg`, price, status, `${A}before-${t}.svg`, hoursAgo, `${A}after-${t}.svg`,
        ['released', 'split', 'refunded'].includes(status) ? new Date(Date.now() - (hoursAgo - 24) * 3600e3) : null],
    );
    const id = rows[0].id;
    await c.query(`INSERT INTO ledger_entries (job_id, kind, amount, note, created_at)
                   VALUES ($1, 'payment_in', $2, 'Customer payment held in escrow (sample)', NOW() - make_interval(hours => $3 + 4))`,
      [id, price, hoursAgo]);
    if (status === 'released') {
      await c.query(`INSERT INTO ledger_entries (job_id, kind, amount, note, created_at)
                     VALUES ($1, 'release', $2, 'Approved by customer', NOW() - make_interval(hours => $3 - 24))`, [id, price, hoursAgo]);
      await c.query('UPDATE worker_profiles SET jobs_done = jobs_done + 1, wallet_balance = wallet_balance + $2 WHERE user_id = $1', [w, price]);
    }
    if (extra.stars) {
      const { rows: cu } = await c.query('SELECT barangay FROM users WHERE id = $1', [cust]);
      await c.query(`INSERT INTO reviews (job_id, worker_id, customer_id, barangay, stars, comment, created_at)
                     VALUES ($1, $2, $3, $4, $5, $6, NOW() - make_interval(hours => $7 - 30))`,
        [id, w, cust, cu[0].barangay, extra.stars, extra.comment || null, hoursAgo]);
    }
    if (extra.vouch) {
      const { rows: cu } = await c.query('SELECT barangay FROM users WHERE id = $1', [cust]);
      await c.query('INSERT INTO vouches (worker_id, customer_id, barangay) VALUES ($1, $2, $3)', [w, cust, cu[0].barangay]);
    }
    return id;
  };

  // Finished jobs: give Ramon a "Trusted Neighbor" badge in San Roque (3 vouches)
  await job(santos, ramon, 'Outlet sparks when plugging in', 'Living room outlet.', 650, 'released', 400, { stars: 5, comment: 'Found the loose wire fast and explained everything.', vouch: true });
  await job(garcia, ramon, 'Install new ceiling light', '', 900, 'released', 300, { stars: 4, comment: 'Neat work, a bit late.', vouch: true });
  await job(lim, ramon, 'Breaker trips at night', '', 1200, 'released', 200, { stars: 5, vouch: true });
  // A 2-star review Ramon appealed; it drags his average down to exactly 4.0 (waiting on the admin's Review appeals page)
  const lowJob = await job(lim, ramon, 'Doorbell not working', '', 600, 'released', 100,
    { stars: 2, comment: 'Came late and left plaster dust everywhere.' });
  await c.query(
    `INSERT INTO review_appeals (review_id, worker_id, reason, created_at)
     SELECT id, $2, $3, NOW() - make_interval(hours => 60) FROM reviews WHERE job_id = $1`,
    [lowJob, ramon, 'We agreed in the chat that I would come at 2 PM and I arrived at 2:10. The dust was from the old doorbell box, and I told them it needed repainting. The doorbell works now.'],
  );
  // Jun has 2 vouches in San Roque, so one more makes him a Trusted Neighbor there
  await job(garcia, jun, 'Clogged kitchen drain', '', 700, 'released', 250, { stars: 4, comment: 'Fixed the leak, came a bit late.', vouch: true });
  await job(santos, jun, 'Leaking toilet tank', '', 850, 'released', 150, { stars: 5, vouch: true });
  await job(reyes, lito, 'Aircon not cold', '', 1200, 'released', 120, { stars: 5 });

  // Negotiating: Lito quoted ₱1,400, the Lim household countered with ₱1,000 and is waiting for his answer
  const nego = (await c.query(
    `INSERT INTO jobs (customer_id, worker_id, title, description, issue_photo, price, status, created_at)
     VALUES ($1, $2, 'Aircon cleaning, two units', 'Both window units in the bedrooms. They still cool but drip water.',
             $3, 1400, 'quoted', NOW() - make_interval(hours => 5)) RETURNING id`,
    [lim, lito, `${A}issue-aircon.svg`],
  )).rows[0].id;
  const say = (who, kind, body, price, status, hoursAgo) => c.query(
    `INSERT INTO job_messages (job_id, sender_id, kind, body, price, offer_status, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, NOW() - make_interval(mins => $7))`,
    [nego, who, kind, body, price, status, Math.round(hoursAgo * 60)],
  );
  await say(lito, 'offer', 'Two units, full cleaning with chemical wash.', 1400, 'replaced', 4);
  await say(lim, 'text', 'Hi! Is chemical wash needed? They only drip a little.', null, null, 3.5);
  await say(lito, 'text', 'A regular cleaning might be enough if the drain is just clogged. I can check when I arrive.', null, null, 3);
  await say(lim, 'offer', 'Regular cleaning for both, please.', 1000, 'open', 2.5);

  // In progress: waiting for the Dela Cruz household to approve (20 hours left on a 48-hour window)
  await job(delacruz, ramon, 'Breaker keeps tripping', 'Kitchen breaker trips when the rice cooker and ref run together.', 1200, 'review', 28);
  // Disputed: Reyes household reported a problem with a video
  const disputed = await job(reyes, jun, 'Leaking sink pipe', 'Pipe under the kitchen sink drips all day.', 900, 'disputed', 30);
  await c.query(`INSERT INTO disputes (job_id, reason, video_path) VALUES ($1, $2, $3)`,
    [disputed, 'Leak came back about two hours after the worker left.', `${A}sample-video.mp4`]);
  await c.query(`INSERT INTO dispute_messages (job_id, admin_id, audience, body, created_at)
                 VALUES ($1, $2, 'both', $3, NOW() - make_interval(hours => 26))`,
    [disputed, carla, 'We received the report and the payment is frozen. An admin is checking the photos and the video, and we will post the decision here.']);
}

await ensureDatabase();
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  await client.query(fs.readFileSync(path.join(here, 'schema.sql'), 'utf8'));
  await client.query('BEGIN');
  await seed(client);
  await client.query('COMMIT');
  console.log('Database ready with sample data.');
  console.log(`Sample accounts use the password: ${SAMPLE_PASSWORD}`);
  console.log('  Admins log in at /admin: admin@handyhub.ph · admin2@handyhub.ph');
  console.log('  delacruz@demo.ph · reyes@demo.ph · ramon@demo.ph · jun@demo.ph · ana@demo.ph · rico@demo.ph');
} catch (err) {
  await client.query('ROLLBACK').catch(() => {});
  console.error('Setup failed:', err.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
