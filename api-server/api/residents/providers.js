'use strict';
// GET /api/residents/providers -> active transportation companies a coordinator can pick as a resident's preferred provider.
// Same state as the facility first; falls back to all active companies. Names and city only.
const { getCaller, adminClient } = require('../../lib/security');

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') return res.status(200).end();
  try {
    const caller = await getCaller(req);
    const hid = caller && caller.coordinator && caller.coordinator.hospital_id;
    if (!hid && !(caller && caller.isAdmin)) return res.status(403).json({ error: 'Only facility coordinators can see providers' });
    const sb = adminClient();
    let state = '';
    if (hid) { const { data: h } = await sb.from('hospitals').select('state').eq('id', hid).maybeSingle(); state = String((h && h.state) || '').toUpperCase(); }
    const { data } = await sb.from('nemt_partners').select('id, company_name, city, state').eq('active', true).order('company_name', { ascending: true }).limit(500);
    const all = (data || []).filter((p) => p.company_name);
    const local = state ? all.filter((p) => String(p.state || '').toUpperCase() === state) : [];
    return res.status(200).json({ providers: (local.length ? local : all).map((p) => ({ id: p.id, name: p.company_name, city: p.city || '', state: p.state || '' })) });
  } catch (e) { return res.status(500).json({ error: 'Something went wrong' }); }
};
