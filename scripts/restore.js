// restore.js: שחזור מגיבוי. שימוש: node scripts/restore.js 2026-12-28
// מחזיר רשומות שנמחקו. רשומות שקיימות במסד לא משתנות
require('dotenv').config();
const mongoose = require('mongoose');
const cloudinary = require('cloudinary').v2;
require('../api/v1/middlewares/upload'); // הגדרות Cloudinary
const { decrypt } = require('../utils/backup');
const User = require('../api/v1/models/user');
const Credit = require('../api/v1/models/credit');

const restore = async (date) => {
  const url = cloudinary.utils.private_download_url(`wallet-backups/${date}.bin`, '', { resource_type: 'raw', type: 'authenticated' });
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Backup not found (${res.status})`);
  const data = decrypt(Buffer.from(await res.arrayBuffer()));

  const { MONGO_USER, MONGO_PASS, MONGO_SERVER, MONGO_DB } = process.env;
  await mongoose.connect(`mongodb+srv://${MONGO_USER}:${MONGO_PASS}@${MONGO_SERVER}/${MONGO_DB}`);
  for (const [Model, docs] of [[User, data.users], [Credit, data.credits]]) {
    let added = 0;
    for (const doc of docs) {
      const r = await Model.collection.updateOne({ _id: doc._id }, { $setOnInsert: doc }, { upsert: true });
      added += r.upsertedCount;
    }
    console.log(`${Model.modelName}: restored ${added} of ${docs.length}`);
  }
  await mongoose.disconnect();
};

restore(process.argv[2]).catch(err => { console.error(err.message); process.exit(1); });
