import twilio from "twilio";
import nodemailer from "nodemailer";
import { getMany, getOne, query } from "../db";

function getTwilioClient() {
  return twilio(
    process.env.TWILIO_ACCOUNT_SID,
    process.env.TWILIO_AUTH_TOKEN
  );
}

function getEmailTransport() {
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT) || 587,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });
}

export async function notifyContacts(
  sessionId: string,
  userId: string
): Promise<void> {
  const user = await getOne<{ display_name: string }>(
    "SELECT display_name FROM users WHERE id = $1",
    [userId]
  );

  const contacts = await getMany<{
    contact_id: string;
    phone: string | null;
    email: string | null;
    is_app_user: boolean;
    name: string;
  }>(
    `SELECT c.id as contact_id, c.phone, c.email, c.is_app_user, c.name
     FROM contacts c
     JOIN session_contacts sc ON sc.contact_id = c.id
     WHERE sc.session_id = $1`,
    [sessionId]
  );

  const appUrl = process.env.APP_URL || "https://app.jotto.com";
  const twilioClient = getTwilioClient();
  const emailTransport = getEmailTransport();

  for (const contact of contacts) {
    const viewUrl = `${appUrl}/view/${sessionId}?contact=${contact.contact_id}`;
    const message = `Emergency video from ${user?.display_name}. View securely: ${viewUrl}`;

    if (contact.phone) {
      await twilioClient.messages.create({
        to: contact.phone,
        from: process.env.TWILIO_PHONE_NUMBER,
        body: message,
      });
    }

    if (contact.email) {
      await emailTransport.sendMail({
        to: contact.email,
        from: `"Jotto Emergency" <${process.env.SMTP_USER}>`,
        subject: `Emergency video from ${user?.display_name}`,
        text: message,
        html: `<p>${message}</p><p><a href="${viewUrl}">View Video Securely</a></p>`,
      });
    }

    await query(
      `UPDATE session_contacts SET download_status = 'notified', notified_at = NOW()
       WHERE session_id = $1 AND contact_id = $2`,
      [sessionId, contact.contact_id]
    );
  }
}
