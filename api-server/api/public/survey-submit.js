'use strict';
// POST /api/public/survey-submit   (public, no login)
// Patient interest survey. Linked from QR codes on facility posters, patient postcards and cards
// handed out by NEMT drivers. Every location uses the same questions; the ?loc= code in the QR
// link tells us where the response came from.
// body: { loc, interested, helps[], frequency, missed_appointment, arranger, facility_interest, notify_facility,
//         facility_name, contact_name, contact_email, contact_phone, contact_consent, website }
// "website" is a hidden trap field: real people leave it empty.
// Every response is also emailed to notifications@carevoy.co (one email per response, same subject format)
// so the answers can be searched and exported from the inbox. Contact details are included only when
// the person ticked the consent box. The survey asks no health conditions.
const { adminClient, escHtml } = require('../../lib/security');
const { hit, clientIp } = require('../../lib/ratelimit');
const { clean, pick, pickMany, cleanLoc, validEmail } = require('../../lib/forms');

const YMN = ['yes', 'maybe', 'no'];
const HELPS = ['scheduling', 'arrival_updates', 'recurring_rides', 'one_place', 'facility_provider_comms'];
const MISSED = ['yes', 'sometimes', 'no'];
const ARRANGER = ['self', 'family', 'facility', 'provider'];
const FREQ = ['multiple_weekly', 'weekly', 'monthly', 'occasionally'];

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


    const row = {
      loc: cleanLoc(b.loc),
      interested,
      helps: pickMany(b.helps, HELPS),
      frequency: pick(b.frequency, FREQ),
      missed_appointment: pick(b.missed_appointment, MISSED),
      arranger: pick(b.arranger, ARRANGER),
      facility_interest: pick(b.facility_interest, YMN),
      notify_facility: b.notify_facility === true || b.notify_facility === 'yes' || b.notify_facility === 'true',
      facility_name: clean(b.facility_name, 120) || null,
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

    // Email the full response to notifications@ so it can be exported from the inbox.
    if (process.env.RESEND_API_KEY) {
      const L = {
        yes: 'Yes', maybe: 'Maybe', no: 'No', sometimes: 'Sometimes',
        scheduling: 'Easier scheduling', arrival_updates: 'Better pickup and arrival updates', recurring_rides: 'Easier coordination of recurring rides',
        one_place: 'Having ride information in one place', facility_provider_comms: 'Better communication between my facility and transportation provider',
        multiple_weekly: 'Multiple times per week', weekly: 'Weekly', monthly: 'Monthly', occasionally: 'Occasionally',
        self: 'I do', family: 'A family member or caregiver', facility: 'Facility staff', provider: 'A transportation provider',
      };
      const t = v => (v == null || v === '') ? '(not answered)' : (L[v] || v);
      const rows = [
        ['QR code / location', row.loc || '(none)'],
        ['1. Easier coordination valuable?', t(row.interested)],
        ['2. What would make rides easier', row.helps.length ? row.helps.map(t).join('; ') : '(not answered)'],
        ['3. How often', t(row.frequency)],
        ['4. Late or missed an appointment because of transportation', t(row.missed_appointment)],
        ['5. Who arranges rides', t(row.arranger)],
        ['6. Facility should offer CareVoy', t(row.facility_interest)],
        ['7. OK to share interest with facility', row.notify_facility ? 'Yes' : 'No / not answered'],
        ['8. Facility name or location', row.facility_name || '(not answered)'],
        ['9. Follow-up contact', row.contact_consent ? [row.contact_name, row.contact_phone, row.contact_email].filter(Boolean).join(' | ') + '  (consented)' : '(none given)'],
      ];
      const table = '<table style="border-collapse:collapse;font-size:14px;width:100%">' + rows.map(r =>
        '<tr><td style="padding:6px 10px;border-bottom:1px solid #E4E4E7;color:#4B5563;vertical-align:top">' + escHtml(r[0]) + '</td><td style="padding:6px 10px;border-bottom:1px solid #E4E4E7;font-weight:600;color:#060D1F">' + escHtml(r[1]) + '</td></tr>').join('') + '</table>';
      await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + process.env.RESEND_API_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: 'CareVoy <notifications@carevoy.co>', to: ['notifications@carevoy.co'],
          subject: 'Patient survey response' + (row.loc ? ' [' + row.loc + ']' : '') + ' - ' + (row.facility_name || 'no facility named'),
          html: '<div style="font-family:sans-serif;max-width:600px;margin:0 auto"><div style="background:#060D1F;padding:18px;border-radius:12px 12px 0 0"><span style="color:#00C2A8;font-weight:700;font-size:17px">CareVoy</span></div><div style="background:#fff;border:1px solid #E2E8F0;padding:22px;border-radius:0 0 12px 12px"><h2 style="color:#060D1F;font-size:17px;margin:0 0 12px">New patient survey response</h2>' + table + '</div></div>',
        }),
      }).catch(() => {});
    }
    return res.status(200).json({ success: true });
  } catch (e) {
    return res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
};
