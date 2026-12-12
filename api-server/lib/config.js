'use strict';
// One place for the API's own public address. Live uses the default; a staging deployment sets API_BASE_URL
// (for example https://carevoy-api-staging.vercel.app) so server-to-server calls and links in emails stay inside staging.
const API_BASE = (process.env.API_BASE_URL || 'https://care-voy-api-server.vercel.app').replace(/\/$/, '');
const SUPABASE_URL = process.env.SUPABASE_URL || 'https://byflpckbjjumxxjxoplk.supabase.co';
// Where the web portal lives, for links in emails and the browser origin we allow.
const PORTAL_URL = (process.env.PORTAL_URL || 'https://partners.carevoy.co').replace(/\/$/, '');
module.exports = { API_BASE, SUPABASE_URL, PORTAL_URL };
