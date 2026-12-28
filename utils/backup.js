// backup.js: גיבוי יומי מוצפן של המשתמשים והזיכויים לתיקייה פרטית ב-Cloudinary
const crypto = require('crypto');
const zlib = require('zlib');
const mongoose = require('mongoose');
const cloudinary = require('cloudinary').v2;
const User = require('../api/v1/models/user');
const Credit = require('../api/v1/models/credit');

const { EJSON } = mongoose.mongo.BSON; // שומר על סוגי הנתונים (מזהים ותאריכים)
const FOLDER = 'wallet-backups/';
const KEEP = 30; // כמה גיבויים יומיים שומרים
const CLOUD = { resource_type: 'raw', type: 'authenticated' };

// מפתח ההצפנה נגזר מהמשתנה BACKUP_KEY
const getKey = () => crypto.createHash('sha256').update(process.env.BACKUP_KEY).digest();

// דחיסה והצפנה. מבנה הקובץ: iv (12) | tag (16) | data
const encrypt = (data) => {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getKey(), iv);
  const body = Buffer.concat([cipher.update(zlib.gzipSync(EJSON.stringify(data))), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]);
};

const decrypt = (file) => {
  const decipher = crypto.createDecipheriv('aes-256-gcm', getKey(), file.subarray(0, 12));
  decipher.setAuthTag(file.subarray(12, 28));
  const body = Buffer.concat([decipher.update(file.subarray(28)), decipher.final()]);
  return EJSON.parse(zlib.gunzipSync(body).toString());
};

const upload = (buffer, name) => new Promise((resolve, reject) => {
  cloudinary.uploader.upload_stream(
    { ...CLOUD, public_id: FOLDER + name, overwrite: true },
    (error, result) => (error ? reject(error) : resolve(result))
  ).end(buffer);
});

const runBackup = async () => {
  const users = await User.find().lean();
  const credits = await Credit.find().lean();
  // מסד ריק לא מגובה, כדי לא לדרוס גיבוי תקין
  if (users.length === 0) return;

  const name = new Date().toISOString().slice(0, 10) + '.bin';
  await upload(encrypt({ users, credits }), name);

  const list = await cloudinary.api.resources({ ...CLOUD, prefix: FOLDER, max_results: 100 });
  const old = list.resources.map(r => r.public_id).sort().slice(0, -KEEP);
  if (old.length) await cloudinary.api.delete_resources(old, CLOUD);
  console.log(`Backup saved: ${name} (${users.length} users, ${credits.length} credits)`);
};

// גיבוי כשהשרת עולה, ואחר כך כל 6 שעות (הקובץ של אותו יום מתעדכן)
const startBackups = () => {
  if (!process.env.BACKUP_KEY) return console.warn('Backup disabled: BACKUP_KEY is missing');
  const run = () => runBackup().catch(err => console.error('Backup failed:', err.message));
  mongoose.connection.asPromise().then(run);
  setInterval(run, 6 * 60 * 60 * 1000);
};

module.exports = { startBackups, runBackup, encrypt, decrypt };
