'use strict';
// POST /api/billing/upgrade-plan   body: { tier: 'plus'|'essential'|'professional' }
// Long-term care facilities with an active plan can move UP to a higher plan. Downgrades and Enterprise
// go through our team, so this refuses anything that is not a higher, self-serve plan. The price change
// is prorated by Stripe; the plan record is updated here and again by the Stripe webhook.
const Stripe = require('stripe');
const { getCaller, adminClient } = require('../../lib/security');
const { LTC_PLANS } = require('../../lib/plans');
const { loadBilling } = require('../../lib/billing');

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  try {
    const caller = await getCaller(req);
    const hid = caller && caller.coordinator && caller.coordinator.hospital_id;
    if (!hid) return res.status(403).json({ error: 'Only facility coordinators can change the plan' });
    if (!process.env.STRIPE_SECRET_KEY) return res.status(503).json({ error: 'Billing is not set up yet. Please email partners@carevoy.co.' });

    const target = LTC_PLANS[req.body && req.body.tier];
    if (!target || target.custom) return res.status(400).json({ error: 'For Enterprise, please email partners@carevoy.co.' });

    const billing = await loadBilling(null, hid);
    if (billing.plan_set !== 'ltc') return res.status(403).json({ error: 'Please email partners@carevoy.co to change your plan.' });
    const current = LTC_PLANS[billing.plan && billing.plan.tier];
    if (!current || !billing.upgrade) return res.status(409).json({ error: 'You need an active plan before you can upgrade.' });
    if (target.rank <= current.rank) return res.status(400).json({ error: 'You can upgrade to a higher plan here. To move to a lower plan, please email partners@carevoy.co.' });
    const newPrice = process.env[target.price_env];
    const oldPrice = process.env[current.price_env];
    if (!newPrice || !oldPrice) return res.status(503).json({ error: 'Online upgrades are not ready yet. Please email partners@carevoy.co.' });

    const sb = adminClient();
    const { data: row } = await sb.from('facility_billing').select('stripe_customer_id').eq('hospital_id', hid).maybeSingle();
    if (!row || !row.stripe_customer_id) return res.status(409).json({ error: 'Your billing account is not linked yet. Please email partners@carevoy.co.' });

    const stripe = Stripe(process.env.STRIPE_SECRET_KEY);
    const subs = await stripe.subscriptions.list({ customer: row.stripe_customer_id, status: 'active', limit: 10 });
    let sub = null, item = null;
    for (const s of subs.data) {
      const it = s.items.data.find((i) => i.price && i.price.id === oldPrice);
      if (it && s.metadata && s.metadata.kind === 'plan') { sub = s; item = it; break; }
    }
    if (!sub) return res.status(409).json({ error: 'We could not find your current plan subscription. Please email partners@carevoy.co.' });

    const tier = req.body.tier;
    await stripe.subscriptions.update(sub.id, {
      items: [{ id: item.id, price: newPrice }],
      metadata: { ...sub.metadata, tier },
      proration_behavior: 'create_prorations',
    });
    const now = new Date().toISOString();
    await sb.from('hospitals').update({ tier }).eq('id', hid);
    await sb.from('facility_billing').update({ plan: tier, monthly_price_cents: target.cents, ride_limit: null, updated_at: now }).eq('hospital_id', hid);
    return res.status(200).json({ success: true, tier, label: target.label, price: target.price });
  } catch (e) {
    console.error('billing/upgrade-plan', e.message);
    return res.status(500).json({ error: 'Could not upgrade the plan' });
  }
};
