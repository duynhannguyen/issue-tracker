import nodemailer from "nodemailer";

export async function sendMail({
  to,
  body,
  subject,
}: {
  to: string;
  subject: string;
  body: string;
}): Promise<void> {
  const { SMTP_EMAIL, SMTP_PASSWORD } = process.env;
  const transport = nodemailer.createTransport({
    service: "gmail",
    auth: { user: SMTP_EMAIL, pass: SMTP_PASSWORD },
  });
  await transport.sendMail({ from: SMTP_EMAIL, to, subject, html: body });
}
