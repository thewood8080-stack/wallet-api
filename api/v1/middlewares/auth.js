// auth.js: Middleware לאימות משתמש
// בודק טוקן JWT תקין, ושהמשתמש קיים ולא ביטל את הטוקן (שינוי סיסמה או מחיקת חשבון)

const jwt = require('jsonwebtoken');
const User = require('../models/user');

const authMiddleware = async (req, res, next) => {
  try {
    const token = String(req.headers.authorization || '').split(' ')[1];
    if (!token) return res.status(401).json({ msg: 'Unauthorized' });
    if (!process.env.JWT_SECRET) return res.status(500).json({ msg: 'Server configuration error' });

    const decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
    const user = await User.findById(decoded.userId);
    if (!user || (decoded.v || 0) !== (user.tokenVersion || 0)) {
      return res.status(401).json({ msg: 'Unauthorized' });
    }
    // סיסמה בת יותר מ-6 חודשים: מותר רק להחליף אותה
    if (decoded.mustChange && req.originalUrl !== '/user/password') {
      return res.status(403).json({ msg: 'Password change required' });
    }
    req.user = decoded;
    next();
  } catch (err) {
    return res.status(401).json({ msg: 'Unauthorized' });
  }
};

module.exports = authMiddleware;
