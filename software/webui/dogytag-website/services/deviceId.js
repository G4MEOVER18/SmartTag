'use strict';
const crypto = require('crypto');

/**
 * Generiert eine nicht-erratbare DogyTag Device-ID
 * Format: DT-XXXX-XXXX (8 Zufallshex-Zeichen in 2 Gruppen)
 */
function generateDeviceId() {
  const buf = crypto.randomBytes(4);
  const hex = buf.toString('hex').toUpperCase();
  return `DT-${hex.slice(0, 4)}-${hex.slice(4, 8)}`;
}

/**
 * Generiert ein Owner-Access-Token (UUID v4)
 */
function generateAccessToken() {
  const { v4: uuidv4 } = require('uuid');
  return uuidv4();
}

module.exports = { generateDeviceId, generateAccessToken };
