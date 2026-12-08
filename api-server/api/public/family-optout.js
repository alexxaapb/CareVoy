'use strict';
// Stop family ride messages. The link is in every family email.
//  GET  /api/public/family-optout?t=<token>  -> a page with a confirm button (so an email link scanner can't opt someone out)
//  POST /api/public/family-optout  t=<token> -> stops the messages
// The page says the same thing whether the link was valid or not.
const { adminClient, escHtml } = require('../../lib/security');
const { hit, clientIp } = require('../../lib/ratelimit');

const TOKEN_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function page(title, body) {
  return '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + escHtml(title) + '</title></head>' +
    '<body style="margin:0;background:#F0F4F8;font-family:-apple-system,Segoe UI,sans-serif;color:#050D1F"><main style="max-width:480px;margin:0 auto;padding:40px 20px">' +
    '<div style="background:#050D1F;border-radius:14px 14px 0 0;padding:22px 26px"><span style="color:#fff;font-size:18px;font-weight:700">CareVoy</span></div>' +
    '<div style="background:#fff;border:1px solid #E2E8F0;border-top:none;border-radius:0 0 14px 14px;padding:26px"><h1 style="font-size:19px;margin:0 0 12px">' + escHtml(title) + '</h1>' + body + '</div></main></body></html>';
}

module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  const raw = (req.method === 'POST' ? (req.body && (typeof req.body === 'string' ? new URLSearchParams(req.body).get('t') : req.body.t)) : req.query && req.query.t) || '';
  const t = TOKEN_RE.test(String(raw)) ? String(raw) : '';
  if (req.method === 'GET') {
    return res.status(200).send(page('Stop ride update messages?',
      '<p style="font-size:14px;line-height:1.6;color:#374151">You are getting ride updates because a care facility lists you as an authorized contact. Stopping them will not change the ride.</p>' +
      '<form method="POST" action="/api/public/family-optout"><input type="hidden" name="t" value="' + escHtml(t) + '">' +
      '<button type="submit" style="margin-top:14px;background:#050D1F;color:#fff;border:none;border-radius:9px;padding:13px 22px;font-size:14px;font-weight:700;cursor:pointer;min-height:44px">Stop these messages</button></form>'));
  }
  if (req.method !== 'POST') return res.status(405).send(page('Not allowed', '<p>Please use the link in your email.</p>'));
  try {
    const sb = adminClient();
    if (await hit(sb, clientIp(req), 'family_optout', 30, 3600000)) return res.status(429).send(page('Too many tries', '<p style="font-size:14px">Please try again in a little while.</p>'));
    if (t) {
      await sb.from('patient_contacts').update({ revoked_at: new Date().toISOString(), revoked_by: 'contact', updated_at: new Date().toISOString() }).eq('optout_token', t).is('revoked_at', null);
    }
  } catch (e) { /* show the same page */ }
  return res.status(200).send(page('You will no longer get these messages',
    '<p style="font-size:14px;line-height:1.6;color:#374151">If you opted out by mistake, please ask the care facility to add you again.</p>'));
};
