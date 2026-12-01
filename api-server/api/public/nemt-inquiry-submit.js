'use strict';
// POST /api/public/nemt-inquiry-submit   (public, no login)
// NEMT partnership inquiry. Linked from the QR code on the NEMT business postcard.
// body: { loc, company_name, contact_name, service_locations, transport_types[], capacity,
//         facilities_served, intro_interest, contact_email, contact_phone, website }
// Business details only. Emails the inquiry to partners@carevoy.co (reply goes to the company).
const { escHtml, adminClient } = require('../../lib/security');
const { hit, clientIp } = require('../../lib/ratelimit');
const { clean, pick, pickMany, cleanLoc, validEmail } = require('../../lib/forms');

const TYPES = { ambulatory: 'Ambulatory / sedan', wheelchair: 'Wheelchair', stretcher: 'Stretcher', bariatric: 'Bariatric', shuttle: 'Multi-load / shuttle', escort: 'Door-through-door / escort' };
const INTRO = { yes: 'Yes, happy to introduce CareVoy to facilities I serve', maybe: 'Maybe, tell me more first', no: 'Not right now' };

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  try {
    const b = req.body || {};
    if (b.website) return res.status(200).json({ success: true });

    const sb = adminClient();
    if (await hit(sb, 'ip:' + clientIp(req), 'nemt_inquiry', 10, 3600000)) {
      return res.status(429).json({ error: 'Too many submissions. Please try again later or email partners@carevoy.co.' });
    }

    const company = clean(b.company_name, 120), person = clean(b.contact_name, 80);
    const where = clean(b.service_locations, 300), email = clean(b.contact_email, 120);
    if (!company) return res.status(400).json({ error: 'Please enter your company name.' });
    if (!person) return res.status(400).json({ error: 'Please enter a contact person.' });
    if (!where) return res.status(400).json({ error: 'Please tell us where you provide service.' });
    if (!validEmail(email)) return res.status(400).json({ error: 'Please enter a valid email address.' });

    const row = {
      loc: cleanLoc(b.loc),
      company_name: company, contact_name: person, service_locations: where,
      transport_types: pickMany(b.transport_types, Object.keys(TYPES)),
      capacity: clean(b.capacity, 120) || null,
      facilities_served: clean(b.facilities_served, 400) || null,
      intro_interest: pick(b.intro_interest, ['yes', 'maybe', 'no']),
      contact_email: email, contact_phone: clean(b.contact_phone, 30) || null,
    };
    const { error } = await sb.from('nemt_inquiries').insert(row);
    if (error) {
      console.error('nemt inquiry insert failed:', error.message);
      return res.status(500).json({ error: 'Could not save your inquiry right now. Please email partners@carevoy.co.' });
    }

    if (process.env.RESEND_API_KEY) {
      const rows = [
        ['Company', row.company_name], ['Contact', row.contact_name + ' <' + row.contact_email + '>'], ['Phone', row.contact_phone || '(not given)'],
        ['Service locations', row.service_locations], ['Transportation offered', row.transport_types.map(t => TYPES[t]).join(', ') || '(not given)'],
        ['Vehicles / capacity', row.capacity || '(not given)'], ['Facilities they serve', row.facilities_served || '(not given)'],
        ['Introduce CareVoy to facilities?', INTRO[row.intro_interest] || '(not answered)'], ['QR code', row.loc || '(none)'],
      ];
      const table = '<table style="border-collapse:collapse;font-size:14px;width:100%">' + rows.map(r =>
        '<tr><td style="padding:6px 10px;border-bottom:1px solid #E4E4E7;color:#4B5563">' + escHtml(r[0]) + '</td><td style="padding:6px 10px;border-bottom:1px solid #E4E4E7;font-weight:600;color:#060D1F">' + escHtml(r[1]) + '</td></tr>').join('') + '</table>';
      await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + process.env.RESEND_API_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: 'CareVoy <partners@carevoy.co>', to: ['partners@carevoy.co'], reply_to: row.contact_email,
          subject: 'NEMT partner inquiry: ' + row.company_name,
          html: '<div style="font-family:sans-serif;max-width:560px;margin:0 auto"><div style="background:#060D1F;padding:20px;border-radius:12px 12px 0 0"><span style="color:#00C2A8;font-weight:700;font-size:18px">CareVoy</span></div><div style="background:#fff;border:1px solid #E2E8F0;padding:24px;border-radius:0 0 12px 12px"><h2 style="color:#060D1F;font-size:18px;margin:0 0 14px">New NEMT partner inquiry</h2>' + table + '</div></div>',
        }),
      }).catch(() => {});
    }
    return res.status(200).json({ success: true });
  } catch (e) {
    return res.status(500).json({ error: 'Something went wrong. Please try again or email partners@carevoy.co.' });
  }
};
