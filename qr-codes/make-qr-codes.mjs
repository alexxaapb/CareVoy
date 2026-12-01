// Makes one QR code (PNG for printing, SVG for design tools) per row of locations.csv.
// Every code opens the same shared survey; the code (loc) tells you where the response came from.
//   cd qr-codes && npm install && npm run make
// Columns: code (letters, numbers, dashes only), label (for your own reference).
// Each QR opens https://partners.carevoy.co/survey?loc=<code>, and the code is saved with every response.
// Add a row for every poster or card batch you want to tell apart, for example dialysis-dallas-01.
import fs from 'node:fs';
import path from 'node:path';
import QRCode from 'qrcode';

const BASE = process.env.BASE_URL || 'https://partners.carevoy.co';
const here = path.dirname(new URL(import.meta.url).pathname);
const csvPath = process.argv[2] || path.join(here, 'locations.csv');
const outDir = process.argv[3] || path.join(here, 'out');

const rows = fs.readFileSync(csvPath, 'utf8').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
const header = rows.shift().split(',').map(s => s.trim().toLowerCase());
const ix = n => header.indexOf(n);
if (ix('code') < 0) { console.error('locations.csv needs a code column'); process.exit(1); }

fs.mkdirSync(outDir, { recursive: true });
const seen = new Set(); const manifest = ['code,label,url,png,svg'];
for (const line of rows) {
  const c = line.split(',').map(s => s.trim());
  const code = c[ix('code')], label = ix('label') >= 0 ? c.slice(ix('label')).join(' ').replace(/"/g, '') : '';
  if (!/^[a-z0-9-]{1,60}$/.test(code)) { console.error('Skipping "' + code + '": use lowercase letters, numbers and dashes only (60 max).'); continue; }
  if (seen.has(code)) { console.error('Skipping duplicate code "' + code + '".'); continue; }
  seen.add(code);
  const url = BASE + '/survey?loc=' + code;
  const opts = { errorCorrectionLevel: 'Q', margin: 4 };            // quiet zone of 4 modules keeps it scannable when printed
  await QRCode.toFile(path.join(outDir, code + '.png'), url, { ...opts, width: 1200 });
  fs.writeFileSync(path.join(outDir, code + '.svg'), await QRCode.toString(url, { ...opts, type: 'svg' }));
  manifest.push([code, '"' + label + '"', url, code + '.png', code + '.svg'].join(','));
  console.log(code.padEnd(28), url);
}
fs.writeFileSync(path.join(outDir, 'manifest.csv'), manifest.join('\n') + '\n');
console.log('\nWrote ' + (manifest.length - 1) + ' QR codes to ' + outDir);
