'use strict';
// Small helpers shared by the public survey and NEMT inquiry endpoints.
function clean(v, max) { return String(v == null ? '' : v).replace(/[\r\n\t]+/g, ' ').trim().slice(0, max); }
function pick(v, allowed) { const s = String(v == null ? '' : v); return allowed.includes(s) ? s : null; }
function pickMany(v, allowed) {
  const arr = Array.isArray(v) ? v : (v ? [v] : []);
  return Array.from(new Set(arr.map(String).filter(x => allowed.includes(x))));
}
// Location code from the QR link: lowercase letters, numbers and dashes only, up to 60 characters.
function cleanLoc(v) { return String(v == null ? '' : v).toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 60) || null; }
function validEmail(v) { return /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/.test(String(v || '')); }
module.exports = { clean, pick, pickMany, cleanLoc, validEmail };
