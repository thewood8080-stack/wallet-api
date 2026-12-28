// app.js: הגדרת האפליקציה הראשית
// כאן מגדירים את כל ה-Middleware, הנתיבים והחיבור למסד הנתונים

require('dotenv').config({ path: require('path').resolve(__dirname, '.env') });
const express = require('express');
const mongoose = require('mongoose');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');

const app = express();

// הגבלת בקשות. כל משתמש נספר לפי כתובת ה-IP שלו (מאחורי Cloudflare של Render)
const clientIp = (req) => req.headers['cf-connecting-ip'] || req.ip;
const limit = (max, extra) => rateLimit({ windowMs: 15 * 60 * 1000, max, keyGenerator: clientIp, message: { msg: 'Too many attempts' }, ...extra });

// כותרות אבטחה: הדף טוען קוד רק מהשרת שלנו ולא ניתן להטמעה באתר אחר
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.set({
    'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://images.unsplash.com; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Strict-Transport-Security': 'max-age=31536000'
  });
  next();
});

app.use(morgan('dev'));
app.use(express.json({ limit: '100kb' }));

// קבצי העיצוב והספריות מוגשים מהשרת שלנו
const modules = (dir) => express.static(require('path').join(__dirname, 'node_modules', dir));
app.use('/vendor/barcode', modules('jsbarcode/dist'));
app.use('/vendor/bootstrap', modules('bootstrap/dist'));
app.use('/vendor/icons', modules('bootstrap-icons/font'));
app.use('/vendor/font', modules('@fontsource/assistant'));
app.use('/vendor', modules('@simplewebauthn/browser/dist/bundle'));
app.use(express.static('./api/v1/views/wallet'));

// 5 ניסיונות כושלים ב-15 דקות, ו-3 בקשות איפוס
app.use('/user/forgot', limit(3));
app.use('/user', limit(5, { skipSuccessfulRequests: true }));
app.use(limit(300));

// ייבוא וחיבור נתיבים (Routes)
const userRouter = require('./api/v1/routes/user');
const creditRouter = require('./api/v1/routes/credit');

app.use('/user', userRouter);
app.use('/credit', creditRouter);
app.use('/passkey', require('./api/v1/routes/passkey'));

// חיבור למסד נתונים MongoDB
const mongoConstr = `mongodb+srv://${process.env.MONGO_USER}:${process.env.MONGO_PASS}@${process.env.MONGO_SERVER}/${process.env.MONGO_DB}?appName=Cluster0`;

mongoose.connect(mongoConstr)
  .then(() => console.log('Connected to MongoDB'))
  .catch(err => console.error('MongoDB connection failed:', err.message));

// טיפול בנתיבים שלא נמצאו (404)
app.use((req, res) => {
  res.status(404).json({ msg: 'path not found' });
});

// שגיאות (למשל תמונה גדולה מדי) בלי לחשוף פרטים פנימיים
app.use((err, req, res, next) => {
  console.error('error:', err.message);
  res.status(err.code === 'LIMIT_FILE_SIZE' ? 413 : err.status || 500).json({ msg: 'Request failed' });
});

module.exports = app;
