'use strict';
// Admin-only. Emails a senior living facility its recommended plan and price, and records what was sent.
//  POST { hospital_id, tier:'starter'|'plus'|'essential'|'professional'|'enterprise', price? }  -> { success, sent_to }
// Long-term care plans have fixed prices (see lib/plans.js); only Enterprise takes a custom price (from $4,499).
// Prices are decided here, never trusted from the browser, so every email matches Stripe. This does not touch
// Stripe, billing, or whether the facility is active.
const { getCaller, adminClient, escHtml } = require('../../lib/security');

const EMAIL_RE = /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/;
const ID_RE = /^[A-Za-z0-9-]{1,64}$/;
const { LTC_PLANS } = require('../../lib/plans');

function planEmail(name, label, price, custom) {
  return '<div style="font-family:sans-serif;max-width:520px;margin:0 auto">' +
    '<div style="background:#050D1F;padding:20px;border-radius:12px 12px 0 0"><span style="color:#00C2A8;font-weight:700;font-size:18px">CareVoy</span></div>' +
    '<div style="background:#fff;border:1px solid #E2E8F0;padding:28px;border-radius:0 0 12px 12px">' +
    '<h2 style="color:#050D1F;font-size:18px;margin:0 0 12px">Your recommended CareVoy plan</h2>' +
    '<p style="color:#374151;font-size:14px;line-height:1.6;margin:0 0 14px">Thank you for registering <strong>' + escHtml(name || 'your facility') + '</strong> with CareVoy. Based on your answers, we recommend the <strong>' + escHtml(label) + '</strong> plan' + (custom ? ', starting at <strong>$' + escHtml(String(price)) + '/month</strong> and tailored to your organization.' : ' at <strong>$' + escHtml(String(price)) + '/month</strong>.') + '</p>' +
    (custom
      ? '<p style="color:#374151;font-size:14px;line-height:1.6;margin:0 0 14px">There is no obligation to subscribe. Reply to this email and we will build the details with you, or write to <a href="mailto:partners@carevoy.co" style="color:#00C2A8;text-decoration:none">partners@carevoy.co</a>.</p>'
      : '<p style="color:#374151;font-size:14px;line-height:1.6;margin:0 0 14px">There is no obligation to subscribe. When you are ready, sign in to review and agree to your plan and pay securely. Questions? Reply to this email or write to <a href="mailto:partners@carevoy.co" style="color:#00C2A8;text-decoration:none">partners@carevoy.co</a>.</p>' +
        '<a href="https://partners.carevoy.co" style="display:inline-block;background:#050D1F;color:#00C2A8;padding:12px 24px;border-radius:10px;font-weight:700;font-size:14px;text-decoration:none">Sign in to review your plan</a>') +
    '<p style="color:#9CA3AF;font-size:12px;margin-top:24px">This is a message from CareVoy.</p></div></div>';
}

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  try {
    const caller = await getCaller(req);
    if (!caller) return res.status(401).json({ error: 'Unauthorized' });
    if (!caller.isAdmin) return res.status(403).json({ error: 'Forbidden' });

    const b = req.body || {};
    const plan = LTC_PLANS[b.tier];
    if (!plan) return res.status(400).json({ error: 'Choose a plan' });
    let price = plan.price;
    if (plan.custom) {
      price = Number(b.price);
      if (!Number.isInteger(price) || price < plan.min_price) return res.status(400).json({ error: 'Enterprise starts at $' + plan.min_price + ' per month' });
    }
    if (!ID_RE.test(String(b.hospital_id || ''))) return res.status(400).json({ error: 'Bad facility' });
    if (!process.env.RESEND_API_KEY) return res.status(503).json({ error: 'Email is not set up' });

    const sb = adminClient();
    const { data: h, error } = await sb.from('hospitals').select('id, name, facility_type, contact_email, intake_data').eq('id', b.hospital_id).maybeSingle();
    if (error || !h) return res.status(404).json({ error: 'Facility not found' });
    if (!(h.intake_data && h.intake_data.senior_living)) return res.status(400).json({ error: 'Only senior living signups use these plans' });
    if (!h.contact_email || !EMAIL_RE.test(h.contact_email)) return res.status(400).json({ error: 'This facility has no valid contact email' });

    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + process.env.RESEND_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: 'CareVoy <partners@carevoy.co>', to: [h.contact_email], reply_to: 'partners@carevoy.co',
        subject: 'Your recommended CareVoy plan', html: planEmail(h.name, plan.label, price, !!plan.custom),
      }),
    });
    if (!r.ok) return res.status(502).json({ error: 'Email could not be sent' });

    const rec = { tier: b.tier, label: plan.label, price, ...(plan.custom ? { custom: true } : {}), sent_at: new Date().toISOString() };
    const { error: upErr } = await sb.from('hospitals').update({ intake_data: { ...h.intake_data, recommended_plan: rec } }).eq('id', h.id);
    return res.status(200).json({ success: true, sent_to: h.contact_email, recommended_plan: rec, recorded: !upErr });
  } catch (e) { return res.status(500).json({ error: e.message }); }
};
