// App-wide settings. Change the lists to match your community.

export const TRADES = ['Electrical', 'Plumbing', 'Aircon', 'Carpentry', 'Appliance repair'];

export const CITY = 'San Jose del Monte, Bulacan';

// The 62 barangays of the City of San Jose del Monte (PSA PSGC names; Muzon was split into four in 2023).
export const BARANGAYS = [
  'Assumption', 'Bagong Buhay', 'Bagong Buhay II', 'Bagong Buhay III', 'Citrus', 'Ciudad Real', 'Dulong Bayan',
  'Fatima', 'Fatima II', 'Fatima III', 'Fatima IV', 'Fatima V',
  'Francisco Homes-Guijo', 'Francisco Homes-Mulawin', 'Francisco Homes-Narra', 'Francisco Homes-Yakal',
  'Gaya-gaya', 'Graceville', 'Gumaoc Central', 'Gumaoc East', 'Gumaoc West',
  'Kaybanban', 'Kaypian', 'Lawang Pari', 'Maharlika',
  'Minuyan', 'Minuyan II', 'Minuyan III', 'Minuyan IV', 'Minuyan V', 'Minuyan Proper',
  'Muzon East', 'Muzon Proper', 'Muzon South', 'Muzon West',
  'Paradise III', 'Poblacion', 'Poblacion I',
  'San Isidro', 'San Manuel', 'San Martin', 'San Martin II', 'San Martin III', 'San Martin IV', 'San Martin de Porres',
  'San Pedro', 'San Rafael', 'San Rafael I', 'San Rafael III', 'San Rafael IV', 'San Rafael V', 'San Roque',
  'Santa Cruz', 'Santa Cruz II', 'Santa Cruz III', 'Santa Cruz IV', 'Santa Cruz V',
  'Santo Cristo', 'Santo Niño', 'Santo Niño II', 'Sapang Palay', 'Tungkong Mangga',
];

export const RULES = {
  minPrice: 200,             // smallest quote a worker can send (pesos)
  newWorkerCap: 1500,        // new workers can only quote up to this
  newWorkerMinJobs: 3,       // jobs needed before the cap is lifted...
  newWorkerMinRating: 4,     // ...with at least this average rating
  trustVouches: 3,           // households needed for "Trusted Neighbor"
  strikeWarn: 2,             // rejected complaints before a warning
  strikeLimit: 3,            // rejected complaints before bookings pause
  quizQuestions: 5,          // questions per quiz attempt, drawn at random from the trade's 10
  quizPass: 4,               // correct answers needed; fewer rejects the application automatically
  reapplyWaitHours: 24,      // after a rejection, how long before the worker can apply again
  minPastPhotos: 3,          // past-work photos needed for verification
  issuePhotoMaxMB: 25,       // biggest "photo of what needs fixing" a customer can attach
  chatMaxLength: 1000,       // characters per chat message
  noShowAfterHours: 4,       // after paying, how long the worker has to arrive (before photo) before the customer can cancel
  arriveEarlierMaxHours: 4,  // the arrival deadline can move at most this much earlier than the normal one...
  arriveLaterMaxHours: 48,   // ...and at most this much later (customer change, or worker request the customer accepts)
  appealMaxStars: 3,         // workers can appeal reviews with this many stars or fewer...
  appealDays: 7,             // ...within this many days of the review
  // Demo "time travel" per job (development only): how far one job's clock can be moved back / forward
  simBackMaxHours: 4,
  simForwardMaxHours: 48,
  autoReleaseHours: Number(process.env.AUTO_RELEASE_HOURS || 48),
};

// Limits against password guessing and reset-email spam: max attempts per window (minutes).
export const LIMITS = {
  loginPerEmail: { max: 5, minutes: 15 },     // wrong passwords for one email
  loginPerIp: { max: 20, minutes: 15 },       // wrong passwords from one device/network, across emails
  resetPerEmail: { max: 3, minutes: 60 },     // "forgot password" requests for one email
  resetPerIp: { max: 10, minutes: 60 },
  passwordChange: { max: 5, minutes: 15 },    // wrong "current password" when changing it
};

// A worker with a job in one of these states is booked: from the moment a price is agreed until the
// after photo. Meanwhile no new requests, no other customer can accept a quote from them or pay them.
export const BUSY_STATUSES = ['agreed', 'escrow', 'working'];

// Average rating where reviews on jobs the admin ruled "done correctly" count half.
// Reviews an admin excluded after an appeal don't count at all.
const WEIGHT = 'CASE WHEN excluded THEN 0 WHEN half_weight THEN 0.5 ELSE 1 END';
export const RATING_SQL = `SUM(stars * ${WEIGHT}) / NULLIF(SUM(${WEIGHT}), 0)`;
// Number of reviews that count in the rating
export const COUNTED_REVIEWS_SQL = 'COUNT(*) FILTER (WHERE NOT excluded)';

export function isNewWorker(jobsDone, rating) {
  return jobsDone < RULES.newWorkerMinJobs || (rating || 0) < RULES.newWorkerMinRating;
}
