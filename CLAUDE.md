# HandyHub: notes for Claude

Student project: a repairman marketplace for the barangays of the City of San Jose del Monte, Bulacan (Philippines). The 62 barangays and the city name are `BARANGAYS` / `CITY` in `server/src/config.js`. Homeowners hire verified workers; money is held in escrow until the job is approved.

## Stack
- `client/`: React 19 + Vite + React Router 7, plain CSS (`client/src/styles.css`, pastel peach theme; colors are CSS variables in `:root`)
- `server/`: Node + Express 5 (ES modules), PostgreSQL via `pg`, JWT in an httpOnly cookie, multer uploads
- Run: `npm run dev` from the root (API on :4000, app on :5173; Vite proxies `/api`, `/uploads`, `/seed-assets`)
- Reset DB with sample data: `npm run db:setup` (drops all tables). Sample password: `demo1234`
- Windows machine; the developer uses VS Code
- The API dev server uses `node --watch-path=src` (not plain `--watch`): plain `--watch` also watched lazily loaded files in `node_modules` and restarted the server mid-request on Windows.
- Vite uses file polling (`client/vite.config.js`): without it, Vite on the F: drive sometimes missed edits and served stale modules (white screen with "not defined" / "does not provide an export" errors). Keep it.

## Business rules (keep these intact)
- Customer must attach a photo when requesting; the worker quotes a price from it; customer accepts, then pays into escrow.
- New workers (< 3 jobs or rating < 4.0) can only quote up to ₱1,500.
- Before/after photos: live camera only (no gallery option anywhere for workers), GPS from the phone, time from the server.
- Escrow releases on customer approval, or automatically after `AUTO_RELEASE_HOURS` (48) with no report.
- Reports require a video; without one the server rejects the report (422) and the payment is not frozen.
- Worker can reply once to a complaint before the admin decides (worker in full / split / refund).
- Admin ruling "worker in full" = a strike on the customer: warning at 2, bookings paused at 3.
- Reviews on jobs ruled in the worker's favour count half in the rating.
- Review appeals: a worker can appeal a review of `appealMaxStars` (3) stars or fewer within `appealDays` (7), once per review (`review_appeals`). It keeps counting while pending. Admin outcomes: `kept`; `not_counted` (`reviews.excluded`, still shown, marked); `removed` (`excluded` + `hidden`, not shown publicly). `RATING_SQL` / `COUNTED_REVIEWS_SQL` in `config.js` skip excluded reviews. Once decided, the customer who wrote the review sees the outcome on that job's card (`appeal_decision`), with the admin's `customer_note`; the worker's `admin_note` is never sent to the customer. Customers aren't told while an appeal is pending.
- Only customers with a paid, finished job can review or vouch. Barangay badges show counts only, never names or addresses. "Trusted Neighbor" = 3 distinct households vouching in one barangay.
- Workers stay pending until an admin approves ID + quiz + 3 past-work photos. ID/cert files are private (admin-only route).
- The TESDA certificate is optional (`worker_profiles.cert_status`: null / pending / verified / rejected). Only an admin-checked certificate (`verified`) shows the "TESDA certified" badge; the admin decides at approval ("with badge" / "certificate not valid"), or later for verified workers who upload one from their Wallet page.
- Skill quiz: 10 questions per trade in `server/src/quiz.js`; each attempt draws `quizQuestions` (5) at random, saved in `quiz_questions` until answered. One try per application: fewer than `quizPass` (4) correct rejects the application automatically (`rejected_reason = 'quiz'`). A rejected worker can "Apply again" `reapplyWaitHours` (24) after the rejection (`rejected_at`, set by a failed quiz or an admin rejection): files are kept, the quiz restarts with a new random set.
- All thresholds live in `server/src/config.js`.
- Admins log in only at `/admin` (`/api/auth/admin-login`); the normal `/login` refuses admin accounts. Admin sessions last 12 hours.
- There can be several admins. Admins are turned off (`users.active = false`), never deleted, so their messages and decisions keep their names. An admin can't turn off their own account. Everyone can change their own password (Profile page, or "My account" for admins; `POST /api/auth/password`, needs the current one). This sets `users.password_changed_at`; `auth()` in `server/src/auth.js` checks the database on every request and refuses logins issued before it (or for turned-off accounts), so other devices are logged out while the current one gets a fresh cookie.
- Attempt limits (`LIMITS` in `config.js`, helpers in `server/src/limits.js`, rows in `auth_attempts`): wrong logins 5 per 15 min per email and 20 per IP; reset requests 3 per hour per email and 10 per IP; wrong current password 5 per 15 min per account. Over the limit = 429 "Too many attempts…". Limits key on the typed email whether or not it exists. A successful login clears that email's count. The IP comes from X-Forwarded-For set by a local proxy (`trust proxy: 'loopback'`; Vite proxies `/api` with `xfwd: true`).
- Forgot password: `/forgot-password` → one-time link (`password_resets`, only a SHA-256 of the token is stored, 30 minutes, newest link only) → `/reset-password?token=…`, which also logs the account out everywhere. The answer never says whether an email has an account. No email service yet: `sendResetLink()` in `routes/auth.js` prints the link to the server log, and outside production the page also shows it ("Demo mode").
- A dispute can be claimed by one admin (`disputes.assigned_admin_id`); any admin can still decide it. Admin messages (`dispute_messages`) go to the customer, the worker or both, and can only be sent while the job is disputed.

- Price renegotiation happens only while a job is `quoted`: the customer can counter-offer, the worker can accept it (job becomes `agreed` at that price), decline it, or send a new quote. One open offer at a time; a new offer replaces the old one. Counter-offers follow the same minimum and new-worker cap as quotes.
- No-show: if a paid job (`escrow`) has no before photo `noShowAfterHours` (4) after payment, the customer can cancel it. The job becomes `refunded` with `no_show = true`, the full price is refunded (`refundNoShow()` in `money.js`), no admin needed. The customer may review it (marked "Didn't show up", counts fully); no vouching. Profiles show the no-show count.
- The arrival deadline is stored in `jobs.arrive_by` (set by `markPaid()`). The customer can move it directly; the worker can only ask for a later time (`job_messages` kind `time`) and it moves if the customer accepts. Allowed range: up to 4 h earlier and 48 h later than the normal deadline (`arriveEarlierMaxHours` / `arriveLaterMaxHours`).
- Demo "time travel" (`POST /jobs/:id/simulate`, development only, off when `NODE_ENV=production`) shifts all of one job's timestamps so the normal rules apply; limited to −4 h / +48 h per job (`simBackMaxHours` / `simForwardMaxHours`). The same demo clock exists for the re-apply wait on the Get verified page (`POST /onboarding/simulate`, shifts `rejected_at`, tracked in `reapply_sim_hours`).
- One job at a time: a worker with a job in `BUSY_STATUSES` (`agreed`, `escrow`, `working`; see `config.js`) is booked. Until the after photo they can't receive new requests, no other job of theirs can become `agreed` (accept quote / accept counter-offer), and no other job can be paid (checkout / mock-pay). Checks use `workerFree()` in `jobs.js`, which locks the worker's profile row. Search shows "Booked right now", listed last. Either side can cancel an `agreed` (unpaid) booking, which frees the worker.
- Profile page (`/c/profile`, `/w/profile`): customers and workers can change their barangay and upload/remove a profile picture (`users.photo`; replaced files are deleted), from the gallery or the live front camera (`<Camera facing="user" gps={false}>`; job before/after photos keep the default back camera + GPS, live only). Worker names can't be changed (they match the verified ID). Worker pictures are public (search, profile, job cards). A customer's picture is shown only to the worker of a booked job (from `agreed` on), never on requests, quotes or reviews.
- Customer–worker chat (`job_messages`) is open from `requested` through `working`, then read-only. Admins can read it on disputes but not write in it.

## Conventions
- Job status flow: requested → quoted → agreed → escrow → working → review → (disputed) → released | split | refunded; declined ends early.
- Status changes go through `move()` in `server/src/routes/jobs.js` (only updates from expected states). Money changes go through `settle()` / `markPaid()` in `server/src/money.js`, inside `tx()`.
- Prices are whole pesos (INT). PayMongo amounts are centavos (`price * 100`).
- Errors: throw with `fail(status, message)`; messages are shown to users, so write them in plain language.
- Payments: PayMongo v2 Checkout Sessions in test mode when `PAYMONGO_SECRET_KEY` is set; otherwise the simulated checkout (`/c/pay/:id`, `/mock-pay`).
