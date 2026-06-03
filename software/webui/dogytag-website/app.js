'use strict';
require('dotenv').config();

const express = require('express');
const path = require('path');
const rateLimit = require('express-rate-limit');
const session = require('express-session');

const app = express();
const PORT = parseInt(process.env.PORT || '8090');

// ── Middleware ──────────────────────────────────────────────────────────────
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Session für Admin-Login
app.use(session({
  secret: process.env.SESSION_SECRET || 'dogytag-session-secret-2024',
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 4 * 60 * 60 * 1000 }  // 4h
}));

// Globales Rate-Limiting
app.use(rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false
}));

// ── Hilfs-Middleware: req.protocol / host für Views ─────────────────────────
app.use((req, res, next) => {
  res.locals.req_protocol = req.protocol;
  res.locals.req_host = req.get('host');
  next();
});

// ── Routen ──────────────────────────────────────────────────────────────────
app.get('/', (req, res) => res.render('index'));

app.use('/register', require('./routes/register'));
app.use('/find',     require('./routes/finder'));
app.use('/portal',   require('./routes/portal'));
app.use('/admin',    require('./routes/admin'));

// Legacy: /dogytag/<id> → Redirect zu /find/<id>  (NFC/QR Rückwärtskompatibilität)
app.get('/dogytag/:id', (req, res) => {
  const mode = req.query.mode === 'owner' ? 'owner' : 'finder';
  if (mode === 'owner') return res.redirect('/portal/' + req.params.id);
  return res.redirect('/find/' + req.params.id);
});

// 404
app.use((req, res) => {
  res.status(404).render('404', { message: 'Diese Seite existiert nicht.' });
});

// Error handler
app.use((err, req, res, next) => {
  console.error('[app] Unhandled error:', err);
  res.status(500).render('404', { message: 'Interner Serverfehler: ' + err.message });
});

// ── DB initialisieren + Start ────────────────────────────────────────────────
const { getDb } = require('./db/schema');
getDb().then(() => {
  app.listen(PORT, () => {
    console.log(`[DogyTag] Server läuft auf http://localhost:${PORT}`);
    // Admin-Passwort wird ausschliesslich über ENV-Variable ADMIN_PASS gesetzt
    console.log(`[DogyTag] Admin: http://localhost:${PORT}/admin`);
    console.log(`[DogyTag] Tag registrieren: http://localhost:${PORT}/register`);
  });
}).catch(err => { console.error('[DogyTag] DB-Init fehlgeschlagen:', err); process.exit(1); });
