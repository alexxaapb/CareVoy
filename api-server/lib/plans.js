'use strict';
// CareVoy plans, priced by monthly ride volume. Prices live in Stripe: create one recurring
// monthly price per plan and put its id in the Vercel setting named in price_env.
// Enterprise (800+ rides a month) is custom and is never sold online.
const PLANS = {
  starter:      { label: 'Starter',      rides: 75,  cents: 89900,  price_label: '$899',   price_env: 'STRIPE_PRICE_STARTER',      best_for: 'Independent practices, occasional coordination' },
  essential:    { label: 'Essential',    rides: 300, cents: 199900, price_label: '$1,999', price_env: 'STRIPE_PRICE_ESSENTIAL',    overage_env: 'STRIPE_PRICE_ESSENTIAL_OVERAGE',    overage_label: '$5',  best_for: 'Growing facilities, multi-provider practices' },
  professional: { label: 'Professional', rides: 800, cents: 449900, price_label: '$4,499', price_env: 'STRIPE_PRICE_PROFESSIONAL', overage_env: 'STRIPE_PRICE_PROFESSIONAL_OVERAGE', overage_label: '$4', best_for: 'High-volume facilities: dialysis, larger assisted living' },
};
// The ride-volume choice on the signup form -> the plan that fits.
function tierForBand(band) {
  if (band === 'up_to_75') return 'starter';
  if (band === '75_300') return 'essential';
  if (band === '300_800') return 'professional';
  if (band === '800_2000' || band === '2000_plus') return 'enterprise';
  return 'starter';
}
// Name of the Stripe Billing Meter that counts overage rides (create it once in Stripe).
const METER_EVENT_NAME = process.env.STRIPE_METER_EVENT_NAME || 'overage_rides';

// Long-term care (assisted living, memory care, senior living, skilled nursing) has its own flat monthly
// plans. No ride quota and no overage: ~75 rides/month is only an internal usage-review flag. Each plan has its
// own Stripe price (price_env). Enterprise is custom (from $4,499) and is never sold online.
// The qualification guidelines are internal: they help pick a plan, they are not limits or feature promises.
const LTC_TYPES = ['assisted_living', 'memory_care', 'senior_living', 'skilled_nursing'];
const LTC_PLANS = {
  starter:      { label: 'Starter',      rank: 1, price: 349,  cents: 34900,  rides: null, price_env: 'STRIPE_PRICE_LTC_STARTER' },
  plus:         { label: 'Plus',         rank: 2, price: 549,  cents: 54900,  rides: null, price_env: 'STRIPE_PRICE_LTC_PLUS' },
  essential:    { label: 'Essential',    rank: 3, price: 899,  cents: 89900,  rides: null, price_env: 'STRIPE_PRICE_LTC_ESSENTIAL' },
  professional: { label: 'Professional', rank: 4, price: 1999, cents: 199900, rides: null, price_env: 'STRIPE_PRICE_LTC_PROFESSIONAL' },
  enterprise:   { label: 'Enterprise',   rank: 5, custom: true, min_price: 4499 },
};
module.exports = { PLANS, LTC_PLANS, LTC_TYPES, tierForBand, METER_EVENT_NAME };
