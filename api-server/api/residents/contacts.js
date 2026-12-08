'use strict';
// Authorized family and caregiver contacts for a facility-managed resident. Coordinators (own facility) and admins.
//  GET  /api/residents/contacts?resident_id=...      -> list (never returns the opt-out token)
//  POST /api/residents/contacts  { resident_id, full_name, relationship, email, phone, notify_channel,
//        notify_confirmation, notify_pickup, notify_completion, consent: { given: true, method: 'verbal'|'written'|'electronic' } }
//  POST /api/residents/contacts  { id, ...same fields }         (edit; changing email/phone clears consent unless re-given)
//  POST /api/residents/contacts  { id, action: 'revoke' }       (stop messages, keep the record)
//  POST /api/residents/contacts  { id, action: 'remove' }       (delete)
// Consent is stamped here, on the server, with the coordinator who recorded it. A contact with no consent
// (or one who opted out) is never messaged.
const { getCaller, adminClient, toE164 } = require('../../lib/security');
const { clean, pick, validEmail } = require('../../lib/forms');

const CHANNELS = ['email', 'sms', 'both'];
const METHODS = ['verbal', 'written', 'electronic'];

function publicView(c) {
  return {
    id: c.id, resident_id: c.patient_id, full_name: c.full_name, relationship: c.relationship || '', email: c.email || '', phone: c.phone || '',
    notify_channel: c.notify_channel, notify_confirmation: c.notify_confirmation, notify_pickup: c.notify_pickup, notify_completion: c.notify_completion,
    consent_at: c.consent_at, consent_method: c.consent_method, revoked_at: c.revoked_at, revoked_by: c.revoked_by,
    status: c.revoked_at ? 'opted_out' : c.consent_at ? 'authorized' : 'no_consent',
  };
}

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') return res.status(200).end();
  try {
    const caller = await getCaller(req);
    if (!caller) return res.status(401).json({ error: 'Unauthorized' });
    const hid = caller.coordinator && caller.coordinator.hospital_id;
    if (!hid && !caller.isAdmin) return res.status(403).json({ error: 'Only facility coordinators can manage resident contacts' });
    const sb = adminClient();

    // The resident must belong to the caller's facility (admins: any).
    async function ownResident(id) {
      if (!/^[0-9a-f-]{36}$/i.test(String(id || ''))) return null;
      const { data } = await sb.from('patients').select('id, managed_by_hospital_id').eq('id', id).maybeSingle();
      if (!data || !data.managed_by_hospital_id) return null;
      return (caller.isAdmin || data.managed_by_hospital_id === hid) ? data : null;
    }

    if (req.method === 'GET') {
      const r = await ownResident(req.query && req.query.resident_id);
      if (!r) return res.status(404).json({ error: 'Resident not found' });
      const { data } = await sb.from('patient_contacts').select('*').eq('patient_id', r.id).order('created_at', { ascending: true });
      return res.status(200).json({ contacts: (data || []).map(publicView) });
    }
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
    const b = req.body || {};

    // Existing contact: revoke / remove / edit
    if (b.id) {
      if (!/^[0-9a-f-]{36}$/i.test(String(b.id))) return res.status(400).json({ error: 'Bad contact' });
      const { data: cur } = await sb.from('patient_contacts').select('*').eq('id', b.id).maybeSingle();
      if (!cur || !(await ownResident(cur.patient_id))) return res.status(404).json({ error: 'Contact not found' });
      if (b.action === 'remove') {
        await sb.from('patient_contacts').delete().eq('id', cur.id);
        return res.status(200).json({ ok: true });
      }
      if (b.action === 'revoke') {
        const { data } = await sb.from('patient_contacts').update({ revoked_at: new Date().toISOString(), revoked_by: 'facility', updated_at: new Date().toISOString() }).eq('id', cur.id).select('*').maybeSingle();
        return res.status(200).json({ contact: publicView(data) });
      }
      const f = fields(b, cur);
      if (f.error) return res.status(400).json({ error: f.error });
      const row = f.row;
      // New email or phone means the old consent doesn't cover it.
      const addrChanged = (row.email || null) !== (cur.email || null) || (row.phone || null) !== (cur.phone || null);
      if (b.consent && b.consent.given === true) {
        const m = pick(b.consent.method, METHODS);
        if (!m) return res.status(400).json({ error: 'Choose how consent was given' });
        Object.assign(row, { consent_at: new Date().toISOString(), consent_method: m, consent_recorded_by: caller.user.id, revoked_at: null, revoked_by: null });
      } else if (addrChanged) {
        Object.assign(row, { consent_at: null, consent_method: null, consent_recorded_by: null });
      }
      if (row.consent_at !== undefined ? row.consent_at : cur.consent_at) {
        if (!hasChannel(row.notify_channel, row.email, row.phone)) return res.status(400).json({ error: 'Add the email or phone number for the way you chose to notify them' });
      }
      row.updated_at = new Date().toISOString();
      const { data, error } = await sb.from('patient_contacts').update(row).eq('id', cur.id).select('*').maybeSingle();
      if (error) return res.status(500).json({ error: 'Could not save' });
      return res.status(200).json({ contact: publicView(data) });
    }

    // New contact
    const r = await ownResident(b.resident_id);
    if (!r) return res.status(404).json({ error: 'Resident not found' });
    const f = fields(b, null);
    if (f.error) return res.status(400).json({ error: f.error });
    const row = Object.assign({ patient_id: r.id, hospital_id: r.managed_by_hospital_id }, f.row);
    if (b.consent && b.consent.given === true) {
      const m = pick(b.consent.method, METHODS);
      if (!m) return res.status(400).json({ error: 'Choose how consent was given' });
      if (!hasChannel(row.notify_channel, row.email, row.phone)) return res.status(400).json({ error: 'Add the email or phone number for the way you chose to notify them' });
      Object.assign(row, { consent_at: new Date().toISOString(), consent_method: m, consent_recorded_by: caller.user.id });
    }
    const { count } = await sb.from('patient_contacts').select('id', { count: 'exact', head: true }).eq('patient_id', r.id);
    if ((count || 0) >= 10) return res.status(400).json({ error: 'A resident can have up to 10 contacts' });
    const { data, error } = await sb.from('patient_contacts').insert(row).select('*').maybeSingle();
    if (error) return res.status(500).json({ error: 'Could not save' });
    return res.status(200).json({ contact: publicView(data) });
  } catch (e) {
    return res.status(500).json({ error: 'Something went wrong' });
  }
};

function hasChannel(channel, email, phone) {
  if (channel === 'email') return !!email;
  if (channel === 'sms') return !!phone;
  return !!email && !!phone;
}

// Clean and validate the editable fields. `cur` supplies defaults when editing.
function fields(b, cur) {
  const name = clean(b.full_name !== undefined ? b.full_name : (cur && cur.full_name), 120);
  if (!name) return { error: 'Enter the contact\'s name' };
  const emailRaw = clean(b.email !== undefined ? b.email : (cur && cur.email), 160);
  if (emailRaw && !validEmail(emailRaw)) return { error: 'Enter a valid email address' };
  const phoneRaw = clean(b.phone !== undefined ? b.phone : (cur && cur.phone), 30);
  const phone = phoneRaw ? toE164(phoneRaw) : '';
  if (phoneRaw && !phone) return { error: 'Enter a valid phone number' };
  const channel = pick(b.notify_channel !== undefined ? b.notify_channel : (cur && cur.notify_channel) || 'email', CHANNELS);
  if (!channel) return { error: 'Choose how to notify this contact' };
  const flag = (k) => (b[k] !== undefined ? b[k] === true : (cur ? cur[k] : true));
  return { row: {
    full_name: name, relationship: clean(b.relationship !== undefined ? b.relationship : (cur && cur.relationship), 60) || null,
    email: emailRaw || null, phone: phone || null, notify_channel: channel,
    notify_confirmation: flag('notify_confirmation'), notify_pickup: flag('notify_pickup'), notify_completion: flag('notify_completion'),
  } };
}
