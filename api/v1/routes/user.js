// routes/user.js: ניתובי משתמש
const express = require('express');
const router = express.Router();
const c = require('../controllers/user');
const auth = require('../middlewares/auth');

router.post('/register', c.register);
router.post('/login', c.login);
router.post('/forgot', c.forgot);
router.post('/reset', c.reset);
router.post('/password', auth, c.changePassword);
router.post('/delete', auth, c.deleteAccount);

module.exports = router;
