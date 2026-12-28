// secure.js: הצפנת מספרי שוברים, קודים חד-פעמיים, טוקנים ושליחת מייל
const crypto = require('crypto');
const jwt = require('jsonwebtoken');

// הצפנת מספר שובר. פעילה כשמוגדר DATA_KEY. ערך מוצפן מתחיל ב-enc:
const key = () => crypto.createHash('sha256').update(process.env.DATA_KEY).digest();
const encryptText = (text) => {
  if (!text || !process.env.DATA_KEY || text.startsWith('enc:')) return text;
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const body = Buffer.concat([c.update(text, 'utf8'), c.final()]);
  return 'enc:' + Buffer.concat([iv, c.getAuthTag(), body]).toString('base64');
};
const decryptText = (value) => {
  if (!value || !value.startsWith('enc:')) return value;
  try {
    const b = Buffer.from(value.slice(4), 'base64');
    const d = crypto.createDecipheriv('aes-256-gcm', key(), b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
  } catch (e) { console.error('voucher decrypt failed, check DATA_KEY'); return ''; }
};

// קוד בן 6 ספרות. במסד נשמר רק גיבוב שלו
const newCode = () => String(crypto.randomInt(100000, 1000000));
const hashCode = (code) => crypto.createHmac('sha256', process.env.JWT_SECRET).update(String(code)).digest('hex');

// מדיניות סיסמה: לפחות 8 תווים, אותיות ומספרים
const strongPassword = (p) => typeof p === 'string' && p.length >= 8 && p.length <= 72 && /\p{L}/u.test(p) && /\d/.test(p);
// החלפה כל 6 חודשים
const passwordExpired = (user) => {
  const since = user.passwordChangedAt || user.createdAt;
  return !!since && Date.now() - new Date(since).getTime() > 182 * 24 * 60 * 60 * 1000;
};

// טוקן התחברות ליום. v מאפשר לבטל טוקנים ישנים אחרי שינוי סיסמה
const issueToken = (user) => jwt.sign(
  { userId: user._id, email: user.email, v: user.tokenVersion || 0, mustChange: passwordExpired(user) },
  process.env.JWT_SECRET, { expiresIn: '1d' });

// טוקן "מכשיר מוכר", חתום במפתח אחר כדי שלא ישמש להתחברות
const deviceKey = () => process.env.JWT_SECRET + ':device';
const issueDevice = (user) => jwt.sign({ userId: String(user._id), v: user.tokenVersion || 0 }, deviceKey(), { expiresIn: '365d' });
const knownDevice = (user, token) => {
  try { const d = jwt.verify(String(token), deviceKey()); return d.userId === String(user._id) && d.v === (user.tokenVersion || 0); }
  catch (e) { return false; }
};

// שליחת מייל דרך Brevo. פעילה כשמוגדרים BREVO_API_KEY ו-MAIL_FROM
const mailEnabled = () => !!(process.env.BREVO_API_KEY && process.env.MAIL_FROM);
const sendMail = async (to, subject, text) => {
  if (!mailEnabled()) return false;
  try {
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': process.env.BREVO_API_KEY, 'content-type': 'application/json' },
      body: JSON.stringify({ sender: { name: 'WalletPro', email: process.env.MAIL_FROM }, to: [{ email: to }], subject, textContent: text })
    });
    if (!res.ok) console.error('mail failed:', res.status);
    return res.ok;
  } catch (e) { console.error('mail failed:', e.message); return false; }
};

module.exports = { encryptText, decryptText, newCode, hashCode, strongPassword, passwordExpired, issueToken, issueDevice, knownDevice, mailEnabled, sendMail };
