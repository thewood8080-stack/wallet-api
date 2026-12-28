// user.js: מודל המשתמש
// מגדיר את המבנה של מסמך משתמש במסד הנתונים MongoDB

const mongoose = require('mongoose');

// הגדרת הסכמה: אילו שדות יש למשתמש ומה הסוג שלהם
const userSchema = new mongoose.Schema({
  name:     { type: String, required: true },                // שם המשתמש, חובה
  email:    { type: String, required: true, unique: true },  // אימייל, חובה וייחודי
  password: { type: String, required: true },                // סיסמה מוצפנת, חובה
  passkeys: [{ id: String, publicKey: Buffer, counter: Number }], // טלפונים שהופעלה בהם כניסה עם נעילה
  passwordChangedAt: Date,
  tokenVersion: { type: Number, default: 0 },
  resetHash: String, resetExpires: Date, resetTries: Number,   // איפוס סיסמה
  deviceHash: String, deviceExpires: Date, deviceTries: Number, // קוד למכשיר חדש
  challenge: String                                          // אתגר חד-פעמי לאימות
}, { timestamps: true }); // timestamps מוסיף אוטומטית createdAt ו updatedAt

// יצוא המודל כדי שניתן יהיה להשתמש בו בקבצים אחרים
module.exports = mongoose.model('User', userSchema);
