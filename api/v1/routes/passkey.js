// routes/passkey.js: ניתובי כניסה עם נעילת הטלפון
const express = require('express');
const router = express.Router();
const auth = require('../middlewares/auth');
const c = require('../controllers/passkey');

router.post('/register-options', auth, c.registerOptions);
router.post('/register-verify', auth, c.registerVerify);
router.post('/login-options', c.loginOptions);
router.post('/login-verify', c.loginVerify);

module.exports = router;
