# HandyHub

A safe repairman marketplace for barangays in the Philippines. Homeowners book verified workers, pay into escrow, and the money is released only after the job is approved.

- **client/**: React app (Vite + React Router), pastel theme
- **server/**: Express API + PostgreSQL
- Payments: **PayMongo test mode**, or a built-in simulated checkout when no key is set

## 1. Install the tools (one time)

1. **Node.js LTS**: https://nodejs.org
2. **PostgreSQL**: https://www.postgresql.org/download/windows/
   Remember the password you set for the `postgres` user. You can skip Stack Builder at the end.
3. **VS Code** (recommended): https://code.visualstudio.com

Check in a terminal (in VS Code: **Terminal → New Terminal**):

```
node -v
```

## 2. Set up the project

Open this folder in VS Code (**File → Open Folder**), then in the terminal:

```
npm install
```

Copy `server\.env.example` to `server\.env`:

```
copy server\.env.example server\.env
```

Open `server\.env` and change `YOUR_PASSWORD` to your PostgreSQL password. Also change `JWT_SECRET` to any long random text.

Create the database and sample data:

```
npm run db:setup
```

This creates a database called `handyhub` with sample accounts. **It erases existing HandyHub data**, so only run it again when you want a fresh start.

## 3. Run it

```
npm run dev
```

This starts the API on http://localhost:4000 and the app on **http://localhost:5173**. Open the app link in your browser.

Stop it with **Ctrl + C** in the terminal.

## Sample accounts

All use the password **demo1234**. The login page lists them so you can tap to fill.

| Role | Email | What to try |
|---|---|---|
| Customer | delacruz@demo.ph | Job #7 is waiting for approval: approve it or report a problem |
| Customer | reyes@demo.ph | Has a dispute on job #8 and 1 rejected complaint already |
| Worker | ramon@demo.ph | Trusted Neighbor in San Roque |
| Worker | jun@demo.ph | Reply to the complaint on job #8 |
| Worker | lito@demo.ph | New worker, can only quote up to ₱1,500 |
| Worker | ana@demo.ph | Pending, ready for the admin to approve |
| Worker | rico@demo.ph | Pending, still needs documents, photos and the quiz |
| Admin | admin@handyhub.ph | Verify workers, decide disputes, manage customers |

## How the main rules work

| Rule | Where in the code |
|---|---|
| Customer must attach a photo; worker quotes from it | `server/src/routes/jobs.js` (POST `/jobs`, `/quote`) |
| New workers capped at ₱1,500 until 3 jobs with 4.0+ rating | `server/src/config.js` (`RULES`) |
| Money held in escrow, released on approval | `server/src/money.js` |
| Auto-release after 48 hours with no complaint | `server/src/autoRelease.js` |
| Before/after photos: live camera only, GPS + server time | `client/src/components/Camera.jsx`, `/photo/:kind` route |
| Reports without a video are automatically rejected | `/dispute` route in `jobs.js` |
| Worker can reply to a complaint before the admin decides | `/reply` route in `jobs.js` |
| Rejected complaints count against the customer (warning at 2, bookings paused at 3) | `server/src/routes/admin.js` |
| Reviews on jobs the admin ruled "done correctly" count half | `RATING_SQL` in `config.js` |
| Only paying customers with finished jobs can rate or vouch | `/review`, `/vouch` routes |
| "Hired by X households" and "Trusted Neighbor" (3 vouches) badges, no names shown | `server/src/routes/workers.js` |
| ID and certificate files visible to admins only | `server/src/upload.js`, `/api/admin/files` |

All the numbers (price cap, strikes, hours, barangays, trades) are in `server/src/config.js`.

## Demo tip: shorter auto-release

In `server\.env` set `AUTO_RELEASE_HOURS=0.05` (3 minutes) and restart `npm run dev`. After a worker takes the AFTER photo, the job pays out by itself 3 minutes later if the customer does nothing.

## Using PayMongo test mode

1. Create a PayMongo account and open **Developers → API keys** in test mode.
2. Put the test secret key in `server\.env`: `PAYMONGO_SECRET_KEY=sk_test_...`
3. Restart `npm run dev`. "Pay into escrow" now opens PayMongo's test checkout. When it returns to the app, the server checks the payment and moves the job into escrow.

Optional webhook: PayMongo can't reach `localhost`, so you need a tunnel such as ngrok pointing at port 4000. Register `https://YOUR-TUNNEL/api/webhooks/paymongo` for `checkout_session.payment.paid` and put the signing secret in `PAYMONGO_WEBHOOK_SECRET`.

Refunds and payouts are recorded in the app's ledger only (sandbox). No real money moves.

## Testing the camera on a phone

Browsers only allow the camera and GPS on `https://` pages or `localhost`. On your PC, `localhost` works (with a webcam). To test on a phone, open the app through an https tunnel (for example `ngrok http 5173`).

## Project layout

```
client/src/
  pages/customer/   Find workers, worker profile + request, My jobs, checkout
  pages/worker/     Jobs (quote, camera, reply), Wallet and badges, Get verified
  pages/admin/      Verify workers, Disputes, Customers, Overview
  components/       JobCard, Camera, Layout, badges, shared UI
server/src/
  routes/           auth, workers, jobs, onboarding, admin, me (wallet), webhooks
  db/schema.sql     all tables
  db/setup.js       creates the database + sample data
```
