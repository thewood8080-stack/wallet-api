// controllers/passkey.js: כניסה עם נעילת הטלפון (ציור, קוד או טביעת אצבע)
// הטלפון בודק את הנעילה, והשרת מאמת חתימה. הטביעה והציור לא נשלחים לשרת
const jwt = require('jsonwebtoken');
const server = require('@simplewebauthn/server');
const User = require('../models/user');

// הדומיין של האתר. Render מגדיר את המשתנה לבד
const rpID = process.env.RENDER_EXTERNAL_HOSTNAME || 'localhost';
const origin = rpID === 'localhost' ? `http://localhost:${process.env.PORT || 5050}` : `https://${rpID}`;

const fail = (res, status = 400) => res.status(status).json({ msg: 'Unlock failed' });

// שלב 1 בהפעלה (למשתמש מחובר)
const registerOptions = async (req, res) => {
  try {
    const user = await User.findById(req.user.userId);
    if (!user) return fail(res, 404);
    const options = await server.generateRegistrationOptions({
      rpName: 'WalletPro',
      rpID,
      userName: user.email,
      userID: Buffer.from(String(user._id)),
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'preferred' }
    });
    user.challenge = options.challenge;
    await user.save();
    res.json(options);
  } catch (err) { console.error('passkey:', err.message); fail(res, 500); }
};

// שלב 2 בהפעלה: שמירת המפתח הציבורי של הטלפון
const registerVerify = async (req, res) => {
  try {
    const user = await User.findById(req.user.userId);
    if (!user || !user.challenge) return fail(res);
    const { verified, registrationInfo } = await server.verifyRegistrationResponse({
      response: req.body, expectedChallenge: user.challenge,
      expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true
    });
    if (!verified) return fail(res);
    const { id, publicKey, counter } = registrationInfo.credential;
    user.passkeys.push({ id, publicKey: Buffer.from(publicKey), counter });
    user.challenge = undefined;
    await user.save();
    res.json({ id });
  } catch (err) { console.error('passkey:', err.message); fail(res); }
};

// שלב 1 בפתיחת הנעילה
const loginOptions = async (req, res) => {
  try {
    const id = String(req.body.id || '');
    const user = await User.findOne({ 'passkeys.id': id });
    if (!user) return fail(res, 404);
    const options = await server.generateAuthenticationOptions({ rpID, userVerification: 'required', allowCredentials: [{ id }] });
    user.challenge = options.challenge;
    await user.save();
    res.json(options);
  } catch (err) { console.error('passkey:', err.message); fail(res, 500); }
};

// שלב 2 בפתיחת הנעילה: אימות החתימה והנפקת טוקן
const loginVerify = async (req, res) => {
  try {
    const user = await User.findOne({ 'passkeys.id': String(req.body.id || '') });
    if (!user || !user.challenge) return fail(res, 401);
    const passkey = user.passkeys.find(p => p.id === req.body.id);
    const { verified, authenticationInfo } = await server.verifyAuthenticationResponse({
      response: req.body, expectedChallenge: user.challenge,
      expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true,
      credential: { id: passkey.id, publicKey: new Uint8Array(passkey.publicKey), counter: passkey.counter }
    });
    if (!verified) return fail(res, 401);
    passkey.counter = authenticationInfo.newCounter;
    user.challenge = undefined;
    await user.save();
    const token = jwt.sign({ userId: user._id, email: user.email }, process.env.JWT_SECRET, { expiresIn: '1d' });
    res.json({ token });
  } catch (err) { console.error('passkey:', err.message); fail(res, 401); }
};

module.exports = { registerOptions, registerVerify, loginOptions, loginVerify };
