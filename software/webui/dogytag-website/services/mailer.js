'use strict';
// ============================================================
// DogyTag — E-Mail-Service (nodemailer)
// SMTP-Credentials aus .env: SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_FROM
// Wenn SMTP_HOST nicht gesetzt: nur console.log (kein Crash)
// ============================================================

const nodemailer = require('nodemailer');

let transporter = null;

function getTransporter() {
  if (transporter) return transporter;
  if (!process.env.SMTP_HOST) return null;

  transporter = nodemailer.createTransport({
    host:   process.env.SMTP_HOST,
    port:   parseInt(process.env.SMTP_PORT || '587'),
    secure: process.env.SMTP_SECURE === 'true',
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });
  return transporter;
}

async function sendMail(opts) {
  const t = getTransporter();
  if (!t) {
    console.log('[Mailer] Kein SMTP konfiguriert – E-Mail nicht gesendet:', opts.subject);
    return;
  }
  try {
    await t.sendMail({
      from:    process.env.MAIL_FROM || 'DogyTag <noreply@dogytag.de>',
      to:      opts.to,
      subject: opts.subject,
      html:    opts.html,
      text:    opts.text,
    });
    console.log('[Mailer] E-Mail gesendet an:', opts.to, '–', opts.subject);
  } catch (err) {
    console.error('[Mailer] Fehler:', err.message);
  }
}

// ---- Finder-Alert: jemand hat den Hund gefunden ----
function sendFinderAlert(ownerEmail, deviceId, dogName, message, lat, lon) {
  const name  = dogName || 'Dein Hund';
  const locLine = (lat && lon)
    ? `<p>📍 <strong>Standort:</strong> <a href="https://www.google.com/maps?q=${lat},${lon}">${parseFloat(lat).toFixed(5)}, ${parseFloat(lon).toFixed(5)}</a></p>`
    : '';
  const msgLine = message
    ? `<p>💬 <strong>Nachricht:</strong> ${escHtml(message)}</p>`
    : '<p><em>Keine Nachricht hinterlassen.</em></p>';

  sendMail({
    to:      ownerEmail,
    subject: `🐕 ${name} wurde gefunden! [DogyTag ${deviceId}]`,
    html: `
      <div style="font-family:sans-serif;max-width:520px;margin:0 auto">
        <div style="background:#16a34a;color:#fff;padding:20px;border-radius:8px 8px 0 0;text-align:center">
          <h1 style="margin:0;font-size:24px">🐕 ${escHtml(name)} wurde gefunden!</h1>
        </div>
        <div style="background:#f0fdf4;padding:20px;border-radius:0 0 8px 8px;border:1px solid #bbf7d0">
          <p>Jemand hat deinen Hund gefunden und eine Nachricht hinterlassen:</p>
          ${msgLine}
          ${locLine}
          <p style="font-size:12px;color:#6b7280;margin-top:24px">DogyTag ID: <code>${deviceId}</code></p>
        </div>
      </div>
    `,
    text: `${name} wurde gefunden!\n\n${message || ''}\n\nStandort: ${lat ? lat+','+lon : 'nicht angegeben'}\n\nDogyTag ID: ${deviceId}`,
  });
}

// ---- Registrierungs-Bestätigung ----
function sendRegistrationConfirmation(ownerEmail, dogName, deviceId, finderUrl, ownerUrl) {
  const name = dogName || 'Ihr Hund';
  sendMail({
    to:      ownerEmail,
    subject: `✅ DogyTag für ${name} registriert`,
    html: `
      <div style="font-family:sans-serif;max-width:520px;margin:0 auto">
        <div style="background:#1d4ed8;color:#fff;padding:20px;border-radius:8px 8px 0 0;text-align:center">
          <h1 style="margin:0;font-size:22px">✅ DogyTag registriert</h1>
        </div>
        <div style="background:#eff6ff;padding:20px;border-radius:0 0 8px 8px;border:1px solid #bfdbfe">
          <p>Ihr DogyTag für <strong>${escHtml(name)}</strong> wurde erfolgreich registriert.</p>
          <p><strong>DogyTag ID:</strong> <code>${deviceId}</code></p>
          <p>
            <a href="${finderUrl}" style="display:inline-block;background:#16a34a;color:#fff;padding:10px 20px;border-radius:6px;text-decoration:none;margin-right:10px">
              🔗 Finder-Link
            </a>
            <a href="${ownerUrl}" style="display:inline-block;background:#1d4ed8;color:#fff;padding:10px 20px;border-radius:6px;text-decoration:none">
              🔑 Mein Portal
            </a>
          </p>
          <p style="font-size:12px;color:#6b7280">Bewahren Sie den Portal-Link sicher auf – er ist Ihr persönlicher Zugang.</p>
        </div>
      </div>
    `,
    text: `DogyTag für ${name} registriert.\n\nFinder-Link: ${finderUrl}\nMein Portal: ${ownerUrl}\n\nDogyTag ID: ${deviceId}`,
  });
}

function escHtml(str) {
  return String(str || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}

module.exports = { sendFinderAlert, sendRegistrationConfirmation };
