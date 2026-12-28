// routes/credit.js: ניתובי זיכויים
// כל הנתיבים כאן מוגנים, דורשים טוקן תקין דרך authMiddleware

const express = require('express');
const router = express.Router();
const { addCredit, getCredits, useCredit, deleteCredit, getImage } = require('../controllers/credit');
const authMiddleware = require('../middlewares/auth');
const { upload } = require('../middlewares/upload');

// POST /credit/: הוספת זיכוי חדש (עם אפשרות להעלאת תמונה)
// upload.single('image') מקבל קובץ אחד בשם image מהבקשה
router.post('/', authMiddleware, upload.single('image'), addCredit);

// GET /credit/: שליפת כל הזיכויים של המשתמש המחובר
router.get('/', authMiddleware, getCredits);

// PUT /credit/:id: סימון זיכוי כמומש
router.get('/:id/image', authMiddleware, getImage);

router.put('/:id', authMiddleware, useCredit);

// DELETE /credit/:id: מחיקת זיכוי
router.delete('/:id', authMiddleware, deleteCredit);

module.exports = router;
