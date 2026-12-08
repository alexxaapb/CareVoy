'use strict';
// Every few minutes: send any queued family ride notifications that the ride status hook did not already send
// (for example, a patient confirming a ride in the app). CRON_SECRET bearer auth, same as the other crons.
const { adminClient } = require('../../lib/security');
const { processFamilyQueue } = require('../../lib/family-notify');

module.exports = async function handler(req, res) {
  const auth = req.headers['authorization'] || '';
  if (!process.env.CRON_SECRET || auth !== 'Bearer ' + process.env.CRON_SECRET) return res.status(401).json({ error: 'Unauthorized' });
  const r = await processFamilyQueue(adminClient(), { limit: 100 });
  return res.status(200).json(r);
};
