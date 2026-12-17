const crypto = require('crypto');
const UserModel = require('../models/userModel');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { sendTemporaryPasswordEmail } = require('../services/mailService');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TEMP_PASSWORD_CHARSET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';

const generateStockPassword = (length = 16) => {
    let result = '';
    for (let i = 0; i < length; i += 1) {
        const randomIndex = crypto.randomInt(0, TEMP_PASSWORD_CHARSET.length);
        result += TEMP_PASSWORD_CHARSET[randomIndex];
    }
    return result;
};

const checkEmail = async (req, res) => {
    try {
        const { email } = req.body;

        if (!email) {
            return res.status(400).json({ success: false, message: 'El correo es obligatorio' });
        }
        console.log('Validación positiva: correo presente en checkEmail');

        if (!EMAIL_REGEX.test(email)) {
            return res.status(400).json({ success: false, message: 'Formato de correo electrónico inválido' });
        }
        console.log('Validación positiva: formato de correo válido en checkEmail');

        const existingUser = await UserModel.getByEmail(email);
        if (existingUser) {
            return res.status(200).json({ success: true, available: false, message: 'El correo ya está en uso' });
        }
        console.log('Validación positiva: correo disponible en checkEmail');

        res.json({ success: true, available: true, message: 'Correo disponible' });
    } catch (error) {
        console.error('Error al verificar el correo:', error);
        res.status(500).json({ success: false, error: 'Error interno del servidor' });
    }
};

const signUp = async (req, res) => {
    try {
        const { first_name, last_name, email, password, confirm_password, profile_type } = req.body;

        if (!first_name || !last_name || !email || !password || !confirm_password) {
            return res.status(400).json({ success: false, message: 'Todos los campos obligatorios deben ser completados' });
        }
        console.log('Validación positiva: campos obligatorios completos en signUp');

        if (password !== confirm_password) {
            return res.status(400).json({ success: false, message: 'Las contraseñas no coinciden' });
        }
        console.log('Validación positiva: contraseñas coincidentes en signUp');

        if (!EMAIL_REGEX.test(email)) {
            return res.status(400).json({ success: false, message: 'Formato de correo electrónico inválido' });
        }
        console.log('Validación positiva: formato de correo válido en signUp');

        const existingUser = await UserModel.getByEmail(email);
        if (existingUser) {
            return res.status(400).json({ success: false, message: 'El correo ya está registrado' });
        }
        console.log('Validación positiva: correo no registrado previamente en signUp');

        const validProfileTypes = ['turista', 'posadero', 'administrador'];
        const finalProfileType = validProfileTypes.includes(profile_type) ? profile_type : null;

        const saltRounds = 10;
        const hashedPassword = await bcrypt.hash(password, saltRounds);

        const newUserId = await UserModel.createUser({
            first_name,
            last_name,
            email,
            password: hashedPassword,
            profile_type: finalProfileType
        });

        res.status(201).json({
            success: true,
            message: 'Usuario registrado con éxito',
            data: { id: newUserId, email, first_name, last_name, profile_type: finalProfileType }
        });

    } catch (error) {
        console.error('Error en el proceso de Sign Up:', error);
        res.status(500).json({ success: false, error: 'Error interno del servidor' });
    }
};

const signIn = async (req, res) => {
    try {
        const { email, password } = req.body;

        if (!email || !password) {
            return res.status(400).json({ success: false, message: 'Correo y contraseña obligatorios' });
        }
        console.log('Validación positiva: credenciales presentes en signIn');

        if (!EMAIL_REGEX.test(email)) {
            return res.status(400).json({ success: false, message: 'Formato de correo electrónico inválido' });
        }
        console.log('Validación positiva: formato de correo válido en signIn');

        const user = await UserModel.getByEmail(email);
        if (!user || !user.password) {
            return res.status(401).json({ success: false, message: 'Credenciales inválidas' });
        }
        console.log('Validación positiva: usuario encontrado en signIn');

        const isMatch = await bcrypt.compare(password, user.password);
        if (!isMatch) {
            return res.status(401).json({ success: false, message: 'Credenciales inválidas' });
        }
        console.log('Validación positiva: contraseña verificada en signIn');

        const token = jwt.sign(
            { id: user.id, profile_type: user.profile_type },
            process.env.JWT_SECRET,
            { expiresIn: '7d' }
        );
        console.log('Validación positiva: token JWT generado en signIn');

        res.status(200).json({
            success: true,
            message: 'Inicio de sesión exitoso',
            token,
            data: {
                id: user.id,
                email: user.email,
                first_name: user.first_name,
                last_name: user.last_name,
                profile_type: user.profile_type,
                profile_image_url: user.profile_image_url || null,
                banner_image_url: user.banner_image_url || null
            }
        });
    } catch (error) {
        console.error('Error en el proceso de Sign In:', error);
        res.status(500).json({ success: false, error: 'Error interno del servidor' });
    }
};

const recoverPassword = async (req, res) => {
    try {
        const cleanEmail = String(req.body?.email || '').trim().toLowerCase();

        if (!cleanEmail) {
            return res.status(400).json({ success: false, message: 'El correo es obligatorio' });
        }
        console.log('Validación positiva: correo presente en recoverPassword');

        if (!EMAIL_REGEX.test(cleanEmail)) {
            return res.status(400).json({ success: false, message: 'Formato de correo electrónico inválido' });
        }
        console.log('Validación positiva: formato de correo válido en recoverPassword');

        const user = await UserModel.getByEmail(cleanEmail);
        if (!user) {
            return res.status(200).json({
                success: true,
                message: 'Si el correo está registrado, recibirás una clave temporal en tu bandeja'
            });
        }
        console.log('Validación positiva: usuario encontrado en recoverPassword');

        if (Number(user.block) === 1) {
            return res.status(403).json({
                success: false,
                message: 'Esta cuenta se encuentra bloqueada'
            });
        }

        const tempPassword = generateStockPassword(16);
        const saltRounds = 10;
        const hashedPassword = await bcrypt.hash(tempPassword, saltRounds);

        const updated = await UserModel.updatePasswordById(user.id, hashedPassword, user.id);
        if (!updated) {
            return res.status(500).json({
                success: false,
                message: 'No se pudo actualizar la contraseña en la base de datos'
            });
        }
        console.log('Validación positiva: contraseña temporal actualizada en DB antes del envío');

        await sendTemporaryPasswordEmail({
            to: user.email,
            firstName: user.first_name,
            tempPassword
        });
        console.log('Validación positiva: correo de recuperación enviado en recoverPassword');

        return res.status(200).json({
            success: true,
            message: 'Se ha enviado una clave temporal de 16 caracteres a tu correo electrónico'
        });
    } catch (error) {
        console.error('Error en el proceso de recuperación de contraseña:', error);
        return res.status(500).json({ success: false, error: 'Error interno del servidor' });
    }
};

const changePassword = async (req, res) => {
    try {
        const userId = Number(req.user?.id);
        const { currentPassword, newPassword } = req.body;

        if (!userId) {
            return res.status(401).json({
                success: false,
                message: 'Sesión no válida'
            });
        }
        console.log('Validación positiva: usuario autenticado en changePassword');

        if (!currentPassword || !newPassword) {
            return res.status(400).json({
                success: false,
                message: 'Debes ingresar tu contraseña actual y la nueva contraseña'
            });
        }
        console.log('Validación positiva: campos de contraseña presentes en changePassword');

        if (String(newPassword).length < 6) {
            return res.status(400).json({
                success: false,
                message: 'La nueva contraseña debe tener al menos 6 caracteres'
            });
        }
        console.log('Validación positiva: longitud mínima de nueva contraseña válida en changePassword');

        const result = await UserModel.changePassword({
            userId,
            currentPassword,
            newPassword,
            actorId: userId
        });

        if (result?.invalidInput) {
            return res.status(400).json({
                success: false,
                message: result.message
            });
        }

        if (result?.notFound) {
            return res.status(404).json({
                success: false,
                message: result.message
            });
        }

        if (result?.blocked) {
            return res.status(403).json({
                success: false,
                message: result.message
            });
        }

        if (result?.invalidCredentials) {
            return res.status(401).json({
                success: false,
                message: result.message
            });
        }

        if (result?.samePassword) {
            return res.status(400).json({
                success: false,
                message: result.message
            });
        }

        if (!result?.updated) {
            return res.status(500).json({
                success: false,
                message: 'No se pudo actualizar la contraseña'
            });
        }
        console.log('Validación positiva: contraseña cambiada y auditada en changePassword');

        return res.status(200).json({
            success: true,
            message: 'Contraseña actualizada correctamente',
            data: result.user
        });
    } catch (error) {
        console.error('Error en el proceso de cambio de contraseña:', error);
        return res.status(500).json({
            success: false,
            error: 'Error interno del servidor'
        });
    }
};

module.exports = {
    signUp,
    signIn,
    checkEmail,
    recoverPassword,
    changePassword
};