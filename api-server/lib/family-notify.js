'use strict';
// Authorized family notifications. Extends the existing ride status flow and the notifications table.
//
// How it works: a database trigger puts one row in family_notification_queue when a ride that belongs to
// a resident changes status (confirmed, provider assigned, driver on the way, arrived, completed,
// cancelled). processFamilyQueue() sends them. It is called right after a status update and by a cron
// every few minutes, so patient-app updates are covered too.
//
// A contact is messaged only when ALL of these are true:
//   1. the facility turned Family notifications on (facility_alerts.family_notifications_enabled)
//   2. the contact has consent recorded and has not opted out
//   3. the contact chose that kind of update and has an email / phone for the channel
//
// PRIVACY: messages say only the resident's first name, the pickup time, the provider and driver first name.
// No destination, appointment type, diagnosis, address or cost. Never throws: a failed message must never
// block a ride update.
const { escHtml } = require('./security');
const { sendSms, configured: smsConfigured, tzForState } = require('./sms');

const API_HOST = 'https://care-voy-api-server.vercel.app';
const MAX_AGE_MS = 6 * 3600 * 1000; // an update older than this is stale; don't send it
const EVENT_PREF = {
  ride_confirmed: 'notify_confirmation',
  provider_assigned: 'notify_pickup',
  driver_en_route: 'notify_pickup',
  driver_arrived: 'notify_pickup',
  ride_completed: 'notify_completion',
  ride_cancelled: 'notify_completion',
};

function isAuthorized(c) { return !!(c && c.consent_at && !c.revoked_at); }
function wants(c, event) { return !!EVENT_PREF[event] && c[EVENT_PREF[event]] === true; }
function channelsFor(c, smsOk) {
  const out = [];
  if ((c.notify_channel === 'email' || c.notify_channel === 'both') && c.email) out.push('email');
  if ((c.notify_channel === 'sms' || c.notify_channel === 'both') && c.phone && smsOk) out.push('sms');
  return out;
}
function firstName(s) { return String(s || '').trim().split(/\s+/)[0] || ''; }

function whenText(iso, state) {
  if (!iso) return '';
  return new Date(iso).toLocaleString('en-US', { timeZone: tzForState(state), weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

// Returns { subject, text } for the event. `ctx`: resident (first name), when, provider, driver, facility.
function buildMessage(event, ctx) {
  const who = ctx.resident || 'your family member';
  const when = ctx.when ? ' on ' + ctx.when : '';
  const fac = ctx.facility || 'the facility';
  switch (event) {
    case 'ride_confirmed': return { subject: 'Ride confirmed for ' + who, text: 'A ride for ' + who + when + ' has been confirmed.' };
    case 'provider_assigned': return { subject: 'Transportation provider assigned', text: (ctx.provider ? ctx.provider + ' has been assigned to' : 'A transportation provider has been assigned to') + ' ' + who + "'s ride" + when + '.' };
    case 'driver_en_route': return { subject: who + "'s driver is on the way", text: who + "'s driver" + (ctx.driver ? ' ' + ctx.driver : '') + ' is on the way to pick them up.' };
    case 'driver_arrived': return { subject: who + "'s driver has arrived", text: who + "'s driver" + (ctx.driver ? ' ' + ctx.driver : '') + ' has arrived for pickup.' };
    case 'ride_completed': return { subject: who + "'s ride is complete", text: who + "'s ride is complete." };
    case 'ride_cancelled': return { subject: 'Ride cancelled for ' + who, text: who + "'s ride" + when + ' was cancelled. Please contact ' + fac + ' with questions.' };
    default: return null;
  }
}

function emailHtml(msg, ctx, optoutUrl) {
  return '<!DOCTYPE html><html><body style="margin:0;padding:0;background:#F0F4F8;font-family:-apple-system,Segoe UI,sans-serif">' +
    '<div style="max-width:520px;margin:0 auto;padding:32px 20px">' +
    '<div style="background:#050D1F;border-radius:14px 14px 0 0;padding:24px 28px"><span style="color:#fff;font-size:18px;font-weight:700">CareVoy</span>' +
    '<span style="color:#00C2A8;font-size:11px;font-weight:700;letter-spacing:1.5px;text-transform:uppercase;margin-left:8px">Ride update</span></div>' +
    '<div style="background:#fff;border-radius:0 0 14px 14px;padding:28px;border:1px solid #E2E8F0;border-top:none">' +
    '<h1 style="font-size:19px;color:#050D1F;margin:0 0 12px">' + escHtml(msg.subject) + '</h1>' +
    '<p style="font-size:14px;color:#374151;line-height:1.6;margin:0">' + escHtml(msg.text) + '</p>' +
    '<div style="margin-top:24px;padding-top:18px;border-top:1px solid #F0F4F8;font-size:12px;color:#6B7280;line-height:1.7">' +
    'You are receiving this because ' + escHtml(ctx.facility || 'the facility') + ' lists you as an authorized contact' + (ctx.resident ? ' for ' + escHtml(ctx.resident) : '') + ' and recorded your consent. ' +
    '<a href="' + escHtml(optoutUrl) + '" style="color:#00796B">Stop these messages</a>.' +
    '<br>This is an automated message from CareVoy. Please do not reply.</div></div></div></body></html>';
}

async function sendEmail(to, msg, ctx, optoutUrl) {
  if (!process.env.RESEND_API_KEY) return false;
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + process.env.RESEND_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: 'CareVoy <notifications@carevoy.co>', to: [to], subject: msg.subject, html: emailHtml(msg, ctx, optoutUrl) }),
    });
    return r.ok;
  } catch (e) { return false; }
}

async function handleRow(sb, row) {
  if (Date.now() - new Date(row.created_at).getTime() > MAX_AGE_MS) return 'stale';
  const { data: ride } = await sb.from('rides')
    .select('id, hospital_id, resident_id, pickup_time, driver_name, nemt_partner_id, hospital_state, hospital_name')
    .eq('id', row.ride_id).maybeSingle();
  if (!ride || !ride.resident_id || !ride.hospital_id) return 'no_resident';
  const { data: resident } = await sb.from('patients').select('id, full_name, managed_by_hospital_id').eq('id', ride.resident_id).maybeSingle();
  // The resident must belong to the same facility as the ride (a coordinator can't point a ride at someone else's resident).
  if (!resident || resident.managed_by_hospital_id !== ride.hospital_id) return 'resident_mismatch';
  const { data: cfg } = await sb.from('facility_alerts').select('family_notifications_enabled').eq('hospital_id', ride.hospital_id).maybeSingle();
  if (!cfg || cfg.family_notifications_enabled !== true) return 'facility_off';
  const { data: contacts } = await sb.from('patient_contacts').select('*')
    .eq('patient_id', resident.id).eq('hospital_id', ride.hospital_id).not('consent_at', 'is', null).is('revoked_at', null);
  const list = (contacts || []).filter((c) => isAuthorized(c) && wants(c, row.event));
  if (!list.length) return 'no_contacts';

  let provider = '';
  if (ride.nemt_partner_id) {
    const { data: p } = await sb.from('nemt_partners').select('company_name').eq('id', ride.nemt_partner_id).maybeSingle();
    provider = (p && p.company_name) || '';
  }
  const ctx = { resident: firstName(resident.full_name), when: whenText(ride.pickup_time, ride.hospital_state), provider, driver: firstName(ride.driver_name), facility: ride.hospital_name || '' };
  const msg = buildMessage(row.event, ctx);
  if (!msg) return 'unknown_event';

  let sent = 0, failed = 0;
  for (const c of list) {
    for (const channel of channelsFor(c, smsConfigured())) {
      // Claim this message first: the unique index means a repeat (cron + status hook racing) can't send twice.
      const text = channel === 'sms' ? 'CareVoy' + (ctx.facility ? ' for ' + ctx.facility : '') + ': ' + msg.text + ' Reply STOP to opt out.' : msg.text;
      const ins = await sb.from('notifications').insert({
        recipient_type: 'family', recipient_id: c.id, channel, message: text, status: 'pending', ride_id: ride.id, event: row.event,
      }).select('id').maybeSingle();
      if (ins.error || !ins.data) continue; // already sent (or could not log): skip, never send an unlogged message
      const optoutUrl = API_HOST + '/api/public/family-optout?t=' + c.optout_token;
      const ok = channel === 'sms' ? await sendSms(c.phone, text) : await sendEmail(c.email, msg, ctx, optoutUrl);
      await sb.from('notifications').update({ status: ok ? 'sent' : 'failed', sent_at: ok ? new Date().toISOString() : null }).eq('id', ins.data.id);
      if (ok) sent++; else failed++;
    }
  }
  return 'sent:' + sent + (failed ? ' failed:' + failed : '');
}

// Send queued family notifications. Pass rideId to handle just one ride (used right after a status update).
async function processFamilyQueue(sb, opts) {
  const o = opts || {};
  const out = { processed: 0 };
  try {
    let q = sb.from('family_notification_queue').select('id, ride_id, event, created_at').is('processed_at', null).order('created_at', { ascending: true }).limit(o.limit || 50);
    if (o.rideId) q = q.eq('ride_id', o.rideId);
    const { data: rows } = await q;
    for (const row of rows || []) {
      // Atomic claim so two workers never process the same event.
      const { data: claimed } = await sb.from('family_notification_queue').update({ processed_at: new Date().toISOString() }).eq('id', row.id).is('processed_at', null).select('id');
      if (!claimed || !claimed.length) continue;
      let result;
      try { result = await handleRow(sb, row); } catch (e) { result = 'error'; }
      await sb.from('family_notification_queue').update({ result }).eq('id', row.id);
      out.processed++;
    }
  } catch (e) { /* never block a ride update */ }
  return out;
}

module.exports = { processFamilyQueue, buildMessage, isAuthorized, wants, channelsFor, EVENT_PREF };
