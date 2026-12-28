// controllers/user.js: הרשמה, התחברות, סיסמה ומחיקת חשבון

const User = require('../models/user');
const Credit = require('../models/credit');
const bcrypt = require('bcrypt');
const s = require('../../../utils/secure');
const { removeImage } = require('../../../utils/images');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const cleanEmail = (email) => (typeof email === 'string' ? email.trim().toLowerCase() : '');
const WEAK = 'Password must be at least 8 characters with letters and numbers';
const reply = (res, status, msg) => res.status(status).json({ msg });

const register = async (req, res) => {
  try {
    const { name, email, password } = req.body || {};
    const trimmedName = typeof name === 'string' ? name.trim() : '';
    const trimmedEmail = cleanEmail(email);
    if (trimmedName.length < 2 || trimmedName.length > 60) return reply(res, 400, 'Invalid name');
    if (!EMAIL_REGEX.test(trimmedEmail)) return reply(res, 400, 'Invalid email');
    if (!s.strongPassword(password)) return reply(res, 400, WEAK);
    const user = new User({ name: trimmedName, email: trimmedEmail, password: await bcrypt.hash(password, 12), passwordChangedAt: new Date() });
    await user.save();
    res.status(201).json({ msg: 'User registered successfully', userId: user._id });
  } catch (err) {
    if (err.code === 11000) return reply(res, 400, 'Email already exists');
    reply(res, 500, 'Registration failed');
  }
};

// התחברות. ממכשיר חדש נדרש גם קוד שנשלח למייל (כשהמייל מוגדר)
const login = async (req, res) => {
  try {
    const { password, code, device } = req.body || {};
    const email = cleanEmail((req.body || {}).email);
    if (!EMAIL_REGEX.test(email) || typeof password !== 'string' || !password) return reply(res, 400, 'Invalid credentials');
    const user = await User.findOne({ email });
    if (!user || !(await bcrypt.compare(password, user.password))) return reply(res, 401, 'Invalid credentials');

    let newDevice;
    if (s.mailEnabled() && !s.knownDevice(user, device)) {
      if (!code) {
        const fresh = s.newCode();
        const sent = await s.sendMail(user.email, 'קוד כניסה ל-WalletPro', `הקוד שלך: ${fresh}\nתקף ל-10 דקות.`);
        // אם שליחת המייל נכשלה לא נועלים את המשתמש בחוץ
        if (sent) {
          user.deviceHash = s.hashCode(fresh); user.deviceExpires = new Date(Date.now() + 600000); user.deviceTries = 0;
          await user.save();
          return res.status(202).json({ msg: 'Code sent' });
        }
      } else {
        const ok = user.deviceHash && user.deviceExpires > new Date() && user.deviceTries < 5 && s.hashCode(code) === user.deviceHash;
        if (!ok) { user.deviceTries = (user.deviceTries || 0) + 1; await user.save(); return reply(res, 401, 'Invalid code'); }
        user.deviceHash = undefined;
        await user.save();
        s.sendMail(user.email, 'כניסה ממכשיר חדש', 'נרשמה כניסה לחשבון שלך ממכשיר חדש. אם זה לא אתה, החלף סיסמה מיד.');
      }
      newDevice = s.issueDevice(user);
    }
    res.status(200).json({ msg: 'Login successful', token: s.issueToken(user), device: newDevice });
  } catch (err) {
    console.error('login:', err.message);
    reply(res, 500, 'Login failed');
  }
};

const setPassword = async (user, password) => {
  user.password = await bcrypt.hash(password, 12);
  user.passwordChangedAt = new Date();
  user.tokenVersion = (user.tokenVersion || 0) + 1; // מנתק את כל המכשירים
  await user.save();
  s.sendMail(user.email, 'הסיסמה שונתה', 'הסיסמה לחשבון WalletPro שלך שונתה. אם זה לא אתה, אפס אותה מיד.');
};

const changePassword = async (req, res) => {
  try {
    const { current, password } = req.body || {};
    const user = await User.findById(req.user.userId);
    if (!user || typeof current !== 'string' || !(await bcrypt.compare(current, user.password))) return reply(res, 400, 'Wrong password');
    if (!s.strongPassword(password)) return reply(res, 400, WEAK);
    if (password === current) return reply(res, 400, 'Choose a new password');
    await setPassword(user, password);
    res.status(200).json({ token: s.issueToken(user), device: s.issueDevice(user) });
  } catch (err) { reply(res, 500, 'Change failed'); }
};

// איפוס, שלב 1: שליחת קוד. התשובה זהה גם אם המייל לא רשום
const forgot = async (req, res) => {
  try {
    if (!s.mailEnabled()) return reply(res, 503, 'Reset is not available');
    const user = await User.findOne({ email: cleanEmail((req.body || {}).email) });
    if (user) {
      const code = s.newCode();
      user.resetHash = s.hashCode(code); user.resetExpires = new Date(Date.now() + 600000); user.resetTries = 0;
      await user.save();
      s.sendMail(user.email, 'איפוס סיסמה ל-WalletPro', `קוד האיפוס שלך: ${code}\nתקף ל-10 דקות.`);
    }
    reply(res, 200, 'If the email exists, a code was sent');
  } catch (err) { reply(res, 500, 'Reset failed'); }
};

// איפוס, שלב 2: קוד וסיסמה חדשה
const reset = async (req, res) => {
  try {
    const { code, password } = req.body || {};
    if (!s.strongPassword(password)) return reply(res, 400, WEAK);
    const user = await User.findOne({ email: cleanEmail((req.body || {}).email) });
    const live = user && user.resetHash && user.resetExpires > new Date() && user.resetTries < 5;
    if (!live || s.hashCode(code) !== user.resetHash) {
      if (live) { user.resetTries += 1; await user.save(); }
      return reply(res, 400, 'Invalid code');
    }
    user.resetHash = undefined;
    user.passkeys = [];
    await setPassword(user, password);
    reply(res, 200, 'Password updated');
  } catch (err) { reply(res, 500, 'Reset failed'); }
};

// מחיקת חשבון: המשתמש, הזיכויים והתמונות
const deleteAccount = async (req, res) => {
  try {
    const { password } = req.body || {};
    const user = await User.findById(req.user.userId);
    if (!user || typeof password !== 'string' || !(await bcrypt.compare(password, user.password))) return reply(res, 400, 'Wrong password');
    for (const credit of await Credit.find({ userId: user._id })) await removeImage(credit.image);
    await Credit.deleteMany({ userId: user._id });
    await User.deleteOne({ _id: user._id });
    s.sendMail(user.email, 'החשבון נמחק', 'חשבון WalletPro שלך נמחק.');
    reply(res, 200, 'Account deleted');
  } catch (err) { reply(res, 500, 'Delete failed'); }
};

module.exports = { register, login, changePassword, forgot, reset, deleteAccount };
