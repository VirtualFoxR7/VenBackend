const express = require('express');
const router = express.Router();
const { signUp, signIn, checkEmail, recoverPassword, changePassword } = require('../controllers/userController');
const authMiddleware = require('../middlewares/authMiddleware');

router.post('/users/signin', signIn);
router.post('/users/signup', signUp);
router.post('/users/check-email', checkEmail);
router.post('/users/recover-password', recoverPassword);
router.post('/users/change-password', authMiddleware, changePassword);

module.exports = router;