const nodemailer = require("nodemailer");

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: Number(process.env.SMTP_PORT || 587),
  secure: process.env.SMTP_SECURE === "true",
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
});

const sendTemporaryPasswordEmail = async ({ to, firstName, tempPassword }) => {
  const greeting = firstName ? ` ${firstName}` : "";

  await transporter.sendMail({
    from: process.env.MAIL_FROM || process.env.SMTP_USER,
    to,
    subject: "Recuperación de contraseña - Clave temporal",
    text: [
      `Hola${greeting},`,
      "",
      "Se ha generado una clave temporal de 16 caracteres para tu cuenta:",
      `Clave temporal: ${tempPassword}`,
      "",
      "Inicia sesión con esta clave y cámbiala por una nueva desde tu perfil.",
    ].join("\n"),
    html: `
      <p>Hola${greeting},</p>
      <p>Se ha generado una clave temporal de 16 caracteres para tu cuenta:</p>
      <p><strong>${tempPassword}</strong></p>
      <p>Inicia sesión con esta clave y cámbiala por una nueva desde tu perfil.</p>
    `,
  });
};

module.exports = {
  sendTemporaryPasswordEmail,
};