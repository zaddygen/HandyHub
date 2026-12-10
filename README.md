# HandyHub

A safe repairman marketplace for the barangays of **San Jose del Monte, Bulacan**. Homeowners book verified workers, pay into escrow, and the money is released only after the job is approved.

- **client/**: React app (Vite + React Router), pastel theme
- **server/**: Express API + PostgreSQL
- Payments: **PayMongo test mode**, or a built-in simulated checkout when no key is set (no real money either way)

---

## Setup for groupmates (about 15 minutes, one time)

### 1. Install the tools

| Tool | Download | Notes |
|---|---|---|
| **Node.js 22 or newer** | https://nodejs.org (the "LTS" button) | Older versions won't start the app. |
| **PostgreSQL 17** | https://www.postgresql.org/download/windows/ | During install you set a password for the `postgres` user. **Write it down.** You can skip "Stack Builder" at the end. |
| **Git** | https://git-scm.com/download/win | Keep all the default options. |
| **VS Code** (recommended) | https://code.visualstudio.com | |

After installing, **restart VS Code** (or your computer) so it finds the new tools. Then check in a terminal (in VS Code: **Terminal → New Terminal**):

```
node -v
git --version
```

`node -v` should print `v22` or higher.

### 2. Download the project

In the terminal, go to where you want the folder (for example your Documents) and run:

```
git clone https://github.com/zaddygen/HandyHub.git
cd HandyHub
code .
```

`code .` opens the project in VS Code. (No Git? On the GitHub page, click the green **Code** button → **Download ZIP**, unzip it, and open the folder in VS Code.)

### 3. Add your settings file

The settings file isn't on GitHub because it holds passwords, so you make your own from the example:

```
copy server\.env.example server\.env
```

Open `server\.env` and change two lines:

- `DATABASE_URL`: replace `YOUR_PASSWORD` with **your** PostgreSQL password from step 1.
- `JWT_SECRET`: replace it with any long random text (mash the keyboard; it just has to be long).

Leave the rest as it is.

### 4. Install packages and create the database

```
npm install
npm run db:setup
```

`db:setup` creates a database called `handyhub` with sample accounts and jobs. You should see **"Database ready with sample data."**

> Running `npm run db:setup` again **erases everything** in your HandyHub database and starts fresh with the sample data. Handy when you've made a mess while testing.

### 5. Run it

```
npm run dev
```

Open **http://localhost:5173** in your browser. Stop it with **Ctrl + C** in the terminal.

---

## Sample accounts

All use the password **demo1234**. Customers and workers log in at `/login`; **admins log in at http://localhost:5173/admin**.

| Role | Email | What to try |
|---|---|---|
| Customer | delacruz@demo.ph | "Breaker keeps tripping" is waiting for approval: approve it or report a problem (needs a video) |
| Customer | reyes@demo.ph | Has a dispute on "Leaking sink pipe" and 1 rejected complaint already |
| Customer | lim@demo.ph | Countered Lito's aircon quote (₱1,400 → ₱1,000); open the chat |
| Customer | santos@demo.ph, garcia@demo.ph | Finished jobs they can review or vouch for |
| Worker | ramon@demo.ph | TESDA certified, Trusted Neighbor in San Roque; has appealed a 2-star review |
| Worker | jun@demo.ph | Reply to the complaint on "Leaking sink pipe" |
| Worker | lito@demo.ph | New worker (jobs up to ₱1,500), no TESDA badge; answer Lim's counter-offer |
| Worker | ana@demo.ph | Pending, ready for an admin to approve (with or without the TESDA badge) |
| Worker | rico@demo.ph | Pending: still needs ID, photos and the plumbing skill quiz |
| Admin | admin@handyhub.ph, admin2@handyhub.ph | Verify workers, disputes, review appeals, customers, other admins |

## What's in the app

**Customers** find verified workers in their barangay, send a photo of the problem, get a quote (and can counter-offer in the chat), pay into escrow, then approve the work or report a problem with a video. If a paid worker never arrives, they can cancel for a full refund.

**Workers** apply with an ID, past-work photos and a 5-question quiz for their trade (a TESDA certificate is optional and earns a badge), quote jobs, take live-camera BEFORE/AFTER photos with GPS, and can appeal unfair low reviews.

**Admins** approve workers, decide disputes (pay the worker, split, or refund) and message both sides, review appeals, and manage the other admins.

Everyone has a **Profile** page (barangay, profile picture with live camera, change password) and **Forgot password?** on the login pages.

## Demo tips

- **Payments:** with no PayMongo key, "Pay into escrow" opens a simulated checkout. No account needed.
- **Demo clock:** in development, every open job and every rejected worker application shows a dashed **Demo clock** box that moves time forward for just that job. On a newly paid job, **+4 hours** unlocks the no-show cancel; on a job waiting for approval, **+1 day** twice triggers the automatic payout; on a rejected application, **+1 day** skips the 24-hour re-apply wait. It never appears in production.
- **Forgot password:** no email service is set up, so in development the reset link is shown on the page under "Demo mode" (and printed in the terminal).
- **Faster auto-release:** in `server\.env` set `AUTO_RELEASE_HOURS=0.05` (3 minutes) and restart `npm run dev`.
- **Camera on a phone:** browsers only allow the camera on `https://` or `localhost`. On a PC, `localhost` works with a webcam; for a phone, use an https tunnel (for example `ngrok http 5173`).

## Troubleshooting

| Problem | Fix |
|---|---|
| `npm run db:setup` says **password authentication failed** | The password in `DATABASE_URL` in `server\.env` doesn't match your PostgreSQL password. |
| **connect ECONNREFUSED 5432** | PostgreSQL isn't running. Open **Services** in Windows, find `postgresql-x64-17`, click **Start**. |
| `'node'`, `'npm'` or `'git'` **is not recognized** | Restart VS Code (or the computer) after installing. |
| **Port 4000 or 5173 is already in use** | Another `npm run dev` is still running. Close that terminal, or press Ctrl + C in it. |
| **White screen** in the browser | Press **Ctrl + F5**. If it stays white, press F12 → **Console** and send the red error to the group. |
| Login says **Too many attempts** | 5 wrong passwords lock that email for 15 minutes. Wait, or run `npm run db:setup` for a fresh start. |

## Working together on GitHub

Ask the repo owner (zaddygen) to add you under **Settings → Collaborators** so you can push.

Before you start working, get everyone's latest changes:

```
git pull
```

When you've finished something that works:

```
git add .
git commit -m "Short description of what you changed"
git push
```

If `git push` is rejected because someone else pushed first, run `git pull`, check the app still works, then `git push` again. Never commit `server\.env`; it's already excluded in `.gitignore`.

## Where things are

All the numbers (price cap, strikes, hours, quiz pass mark, limits) plus the **62 barangays** and the trades are in **`server/src/config.js`**. The skill quiz questions are in `server/src/quiz.js`. `CLAUDE.md` lists every business rule.

```
client/src/
  pages/customer/   Find workers, worker profile + request, My jobs, checkout
  pages/worker/     Jobs (quote, camera, reply), Wallet and badges, Get verified
  pages/admin/      Verify workers, Disputes, Review appeals, Customers, Overview, Admins, My account
  pages/            Login, Register, Admin login, Profile, Forgot/Reset password
  components/       JobCard, Chat, Camera, Deadline + Demo clock, badges, shared UI
server/src/
  routes/           auth, workers, jobs, onboarding, admin, me, webhooks
  config.js         every threshold, the barangays and trades
  quiz.js           10 questions per trade
  db/schema.sql     all tables
  db/setup.js       creates the database + sample data
```

### Using PayMongo test mode (optional)

1. Create a PayMongo account and open **Developers → API keys** in test mode.
2. Put the test secret key in `server\.env`: `PAYMONGO_SECRET_KEY=sk_test_...`
3. Restart `npm run dev`. "Pay into escrow" now opens PayMongo's test checkout.

Refunds and payouts are recorded in the app's ledger only (sandbox). No real money moves.
