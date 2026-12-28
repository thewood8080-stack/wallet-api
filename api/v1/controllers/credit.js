// controllers/credit.js: לוגיקת זיכויים
// מכיל את הפונקציות לניהול זיכויי חנות: הוספה, שליפה, מימוש ומחיקה

const Credit = require('../models/credit');
const mongoose = require('mongoose');
const { uploadToCloudinary } = require('../middlewares/upload');
const { imageUrl: signedUrl, removeImage } = require('../../../utils/images');
const { encryptText, decryptText } = require('../../../utils/secure');

// view: מה שנשלח ללקוח. כתובת התמונה ב-Cloudinary לא נחשפת
const view = (c) => ({
  _id: c._id, storeName: c.storeName, category: c.category, amount: c.amount, expiryDate: c.expiryDate,
  isUsed: c.isUsed, voucherNumber: decryptText(c.voucherNumber), image: c.image ? `/credit/${c._id}/image` : undefined
});

// addCredit: הוספת זיכוי חדש
const addCredit = async (req, res) => {
  try {
    // קבלת הנתונים מגוף הבקשה
    const { storeName, category, amount, expiryDate, voucherNumber } = req.body;

    // ניקוי שם החנות מרווחים מיותרים
    const trimmedStore = typeof storeName === 'string' ? storeName.trim() : '';

    // המרת הסכום למספר
    const numAmount = Number(amount);

    // בדיקת תאריך תפוגה, אם נשלח ולא תקין מאפסים אותו
    let validDate = expiryDate ? new Date(expiryDate) : null;
    if (validDate && isNaN(validDate.getTime())) validDate = null;

    // בדיקות תקינות
    if (!trimmedStore || trimmedStore.length > 60) {
      return res.status(400).json({ msg: 'Store name is required' });
    }
    if (typeof numAmount !== 'number' || isNaN(numAmount) || numAmount < 0) {
      return res.status(400).json({ msg: 'Invalid amount' });
    }

    // אם נשלחה תמונה, מנסים להעלות לענן
    // אם העלאה נכשלת, ממשיכים לשמור את הזיכוי בלי תמונה
    let imageUrl = undefined;
    if (req.file) {
      try {
        imageUrl = await uploadToCloudinary(req.file.buffer);
      } catch (uploadErr) {
        console.error('Image upload failed:', uploadErr.message);
      }
    }

    // יצירת הזיכוי ושמירה במסד הנתונים
    const credit = new Credit({
      userId: req.user.userId,   // לוקחים את מזהה המשתמש מהטוקן
      storeName: trimmedStore,
      category: typeof category === 'string' && category ? category.slice(0, 30) : 'אחר', // קטגוריה שנשלחה מהטופס
      amount: numAmount,
      voucherNumber: typeof voucherNumber === 'string' && voucherNumber ? encryptText(voucherNumber.slice(0, 60)) : undefined, // מספר שובר החנות (אם הוזן)
      expiryDate: validDate || undefined,
      image: imageUrl            // כתובת התמונה מהענן (אם הועלתה)
    });
    await credit.save();

    res.status(201).json({ msg: 'Credit added successfully', credit: view(credit) });
  } catch (err) {
    console.error('addCredit error:', err.message);
    res.status(500).json({ msg: 'Failed to add credit' });
  }
};

// getCredits: שליפת כל הזיכויים של המשתמש המחובר
const getCredits = async (req, res) => {
  try {
    // מחפשים רק זיכויים שה userId שלהם תואם למשתמש הנוכחי
    const credits = await Credit.find({ userId: req.user.userId });
    res.status(200).json(credits.map(view));
  } catch (err) {
    res.status(500).json({ msg: 'Failed to fetch credits' });
  }
};

// useCredit: סימון זיכוי כמומש
const useCredit = async (req, res) => {
  try {
    const { id } = req.params;

    // בדיקה שה id הוא ObjectId תקין של MongoDB
    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ msg: 'Invalid id' });
    }

    // עדכון הזיכוי, רק אם הוא שייך למשתמש הנוכחי
    const credit = await Credit.findOneAndUpdate(
      { _id: id, userId: req.user.userId },
      { isUsed: true },
      { new: true } // מחזיר את המסמך אחרי העדכון
    );

    if (!credit) return res.status(404).json({ msg: 'Credit not found' });

    res.status(200).json({ msg: 'Credit marked as used', credit: view(credit) });
  } catch (err) {
    res.status(500).json({ msg: 'Failed to update credit' });
  }
};

// deleteCredit: מחיקת זיכוי
const deleteCredit = async (req, res) => {
  try {
    const { id } = req.params;

    // בדיקה שה id תקין
    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ msg: 'Invalid id' });
    }

    // מחיקת הזיכוי, רק אם הוא שייך למשתמש הנוכחי
    const credit = await Credit.findOneAndDelete({ _id: id, userId: req.user.userId });

    if (!credit) return res.status(404).json({ msg: 'Credit not found' });

    await removeImage(credit.image);
    res.status(200).json({ msg: 'Credit deleted successfully' });
  } catch (err) {
    res.status(500).json({ msg: 'Failed to delete credit' });
  }
};

// getImage: התמונה עוברת דרך השרת, ורק לבעל הזיכוי
const getImage = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.status(400).json({ msg: 'Invalid id' });
    const credit = await Credit.findOne({ _id: req.params.id, userId: req.user.userId });
    if (!credit || !credit.image) return res.status(404).json({ msg: 'Image not found' });
    const file = await fetch(signedUrl(credit.image));
    if (!file.ok) return res.status(502).json({ msg: 'Image unavailable' });
    res.set('Cache-Control', 'private, no-store').type(file.headers.get('content-type') || 'image/jpeg');
    res.send(Buffer.from(await file.arrayBuffer()));
  } catch (err) { res.status(500).json({ msg: 'Failed to load image' }); }
};

module.exports = { addCredit, getCredits, useCredit, deleteCredit, getImage };
