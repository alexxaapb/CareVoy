'use strict';
// POST /api/public/survey-submit   (public, no login)
// Patient interest survey. Linked from QR codes on facility posters, patient postcards and cards
// handed out by NEMT drivers. Every location uses the same questions; the ?loc= code in the QR
// link tells us where the response came from.
// body: { loc, respondent, interested, helps[], frequency, facility_interest, notify_facility,
//         facility_name, zip, contact_name, contact_email, contact_phone, contact_consent, website }
// "website" is a hidden trap field: real people leave it empty.
// Resend does not sign a BAA, so the notice email NEVER contains a patient's name or contact details.
const { adminClient } = require('../../lib/security');
const { hit, clientIp } = require('../../lib/ratelimit');
const { clean, pick, pickMany, cleanLoc, validEmail } = require('../../lib/forms');

const YMN = ['yes', 'maybe', 'no'];
const HELPS = ['scheduling', 'pickup_communication', 'recurring_rides', 'ride_status', 'one_place'];
const FREQ = ['multiple_weekly', 'weekly', 'monthly', 'occasionally'];
const WHO = ['patient', 'caregiver', 'other'];

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  try {
    const b = req.body || {};
    if (b.website) return res.status(200).json({ success: true }); // bot trap: pretend it worked

    const sb = adminClient();
    // Many patients scan from one facility's wifi (one IP), so the cap is generous.
    if (await hit(sb, 'ip:' + clientIp(req), 'survey_submit', 40, 3600000)) {
      return res.status(429).json({ error: 'Too many responses from this connection. Please try again later.' });
    }

    const interested = pick(b.interested, YMN);
    if (!interested) return res.status(400).json({ error: 'Please answer the first question.' });

    const contactEmail = clean(b.contact_email, 120);
    const contactPhone = clean(b.contact_phone, 30);
    const contactName = clean(b.contact_name, 80);
    const hasContact = !!(contactEmail || contactPhone || contactName);
    if (contactEmail && !validEmail(contactEmail)) return res.status(400).json({ error: 'That email address does not look right.' });
    // Contact details are only kept when the person ticked the consent box.
    const consent = b.contact_consent === true || b.contact_consent === 'true';
    if (hasContact && !consent) return res.status(400).json({ error: 'Please tick the box to let CareVoy contact you, or clear your contact details.' });

    const zip = clean(b.zip, 10);
    if (zip && !/^\d{5}(-\d{4})?$/.test(zip)) return res.status(400).json({ error: 'Please enter a 5-digit ZIP code.' });

    const row = {
      loc: cleanLoc(b.loc),
      respondent: pick(b.respondent, WHO),
      interested,
      helps: pickMany(b.helps, HELPS),
      frequency: pick(b.frequency, FREQ),
      facility_interest: pick(b.facility_interest, YMN),
      notify_facility: b.notify_facility === true || b.notify_facility === 'yes' || b.notify_facility === 'true',
      facility_name: clean(b.facility_name, 120) || null,
      zip: zip || null,
      contact_name: hasContact ? (contactName || null) : null,
      contact_email: hasContact ? (contactEmail || null) : null,
      contact_phone: hasContact ? (contactPhone || null) : null,
      contact_consent: hasContact && consent,
    };

    const { error } = await sb.from('survey_responses').insert(row);
    if (error) {
      console.error('survey insert failed:', error.message);
      return res.status(500).json({ error: 'Could not save your answers right now. Please try again in a few minutes.' });
    }

    // Plain heads-up to the team only when someone asked to be contacted. No personal details inside.
    if (row.contact_consent && process.env.RESEND_API_KEY) {
      await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + process.env.RESEND_API_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: 'CareVoy <partners@carevoy.co>', to: ['partners@carevoy.co'],
          subject: 'Patient survey: someone asked for a follow-up' + (row.loc ? ' (' + row.loc + ')' : ''),
          html: '<div style="font-family:sans-serif;font-size:14px;color:#374151">A patient survey response asked CareVoy to follow up.<br>Location code: <strong>' + (row.loc || 'none') + '</strong>. Open the Survey Responses view in your dashboard (or the survey_responses table) to see their contact details.</div>',
        }),
      }).catch(() => {});
    }
    return res.status(200).json({ success: true });
  } catch (e) {
    return res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
};
