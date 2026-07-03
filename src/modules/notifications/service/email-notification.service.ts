import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface EmailTemplatePayload {
  toEmail: string;
  toName: string;
  subject: string;
  htmlContent: string;
}

@Injectable()
export class EmailNotificationService {
  private readonly logger = new Logger(EmailNotificationService.name);
  private readonly apiKey: string;
  private readonly senderEmail: string;
  private readonly senderName: string;

  constructor(private readonly configService: ConfigService) {
    this.apiKey = this.configService.get<string>('BREVO_API_KEY') || '';
    this.senderEmail = this.configService.get<string>('BREVO_SENDER_EMAIL') || 'no-reply@zeronoise.app';
    this.senderName = this.configService.get<string>('BREVO_SENDER_NAME') || 'Zero Noise CEO OS';
  }

  private wrapBaseTemplate(title: string, bodyContent: string): string {
    return `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <title>${title}</title>
        <style>
          body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif; background-color: #F8FAFC; color: #1E293B; margin: 0; padding: 0; }
          .container { max-width: 600px; margin: 40px auto; background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 12px rgba(0, 0, 0, 0.03); }
          .header { background: #050816; padding: 32px; border-bottom: 1px solid #1E293B; display: flex; align-items: center; }
          .logo { background: linear-gradient(135deg, #4F7CFF, #7B5CFF); color: #FFFFFF; font-weight: 800; font-size: 14px; padding: 6px 12px; border-radius: 8px; margin-right: 8px; }
          .brand-title { color: #FFFFFF; font-weight: 700; font-size: 16px; letter-spacing: -0.02em; }
          .content { padding: 40px 32px; line-height: 1.6; font-size: 14px; color: #334155; }
          .content h2 { margin-top: 0; font-size: 20px; font-weight: 800; color: #0F172A; letter-spacing: -0.02em; }
          .button { display: inline-block; background: linear-gradient(90deg, #4F7CFF, #7B5CFF); color: #FFFFFF !important; font-weight: 700; padding: 12px 24px; border-radius: 8px; text-decoration: none; margin-top: 16px; text-align: center; }
          .footer { background: #F8FAFC; padding: 24px 32px; border-top: 1px solid #E2E8F0; font-size: 11px; color: #64748B; text-align: center; }
          .footer a { color: #4F7CFF; text-decoration: none; }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header">
            <span class="logo">ZN</span>
            <span class="brand-title">Zero Noise CEO OS</span>
          </div>
          <div class="content">
            ${bodyContent}
          </div>
          <div class="footer">
            <p>Made for founders who want to compound performance every day.</p>
            <p>© 2026 Zero Noise CEO OS. Need support? Email <a href="mailto:support@zeronoise.co">support@zeronoise.co</a></p>
          </div>
        </div>
      </body>
      </html>
    `;
  }

  async sendEmail(payload: EmailTemplatePayload): Promise<boolean> {
    if (!this.apiKey) {
      this.logger.warn('BREVO_API_KEY is not defined. Simulating delivery to console:');
      this.logger.log(`[EMAIL SIMULATOR] To: ${payload.toEmail} | Subject: ${payload.subject}`);
      return true;
    }

    try {
      const response = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'api-key': this.apiKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          sender: { name: this.senderName, email: this.senderEmail },
          to: [{ email: payload.toEmail, name: payload.toName }],
          subject: payload.subject,
          htmlContent: payload.htmlContent,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ message: 'Unknown error' }));
        throw new Error(errorData.message || `HTTP error ${response.status}`);
      }

      const data = await response.json();
      this.logger.log(`Email successfully dispatched via Brevo: MessageID=${data?.messageId}`);
      return true;
    } catch (err: any) {
      this.logger.error(`Failed to dispatch email via Brevo: ${err.message}`);
      return false;
    }
  }

  async sendWelcome(email: string, name: string) {
    const html = this.wrapBaseTemplate(
      'Welcome to Zero Noise CEO OS',
      `<h2>Welcome aboard, ${name}!</h2>
       <p>Your personal operating system for focus, growth, and execution is ready.</p>
       <p>Log in now to complete your daily checklist check-in alignment, start deep work timers, and consult your advisor co-pilot.</p>
       <a href="${this.configService.get('FRONTEND_URL')}/login" class="button">Enter Cockpit</a>`
    );
    return this.sendEmail({ toEmail: email, toName: name, subject: 'Welcome to Zero Noise CEO OS ⚡', htmlContent: html });
  }

  async sendOtp(email: string, name: string, code: string, purposeLabel: string) {
    const html = this.wrapBaseTemplate(
      'OTP Verification Code',
      `<h2>Verify your identity</h2>
       <p>Use the following six-digit OTP code to authorize your <strong>${purposeLabel}</strong> request. This code is active for 5 minutes.</p>
       <div style="font-size: 32px; font-weight: 800; letter-spacing: 0.15em; color: #4F7CFF; margin: 24px 0; text-align: center;">${code}</div>
       <p>If you did not initiate this transaction, immediately contact security.</p>`
    );
    return this.sendEmail({ toEmail: email, toName: name, subject: 'Zero Noise OTP Verification Code 🔑', htmlContent: html });
  }

  async sendPasswordChanged(email: string, name: string) {
    const html = this.wrapBaseTemplate(
      'Password Changed Alert',
      `<h2>Password Updated</h2>
       <p>Your password was recently modified. All active login sessions have been invalidated.</p>
       <p>If this was you, please log back in with your new password credentials. Otherwise, reset it immediately.</p>`
    );
    return this.sendEmail({ toEmail: email, toName: name, subject: 'Security Notification: Password Updated 🔒', htmlContent: html });
  }

  async sendEmailChanged(email: string, name: string, newEmail: string) {
    const html = this.wrapBaseTemplate(
      'Email Changed Notification',
      `<h2>Email Updated</h2>
       <p>The registered email for your account was modified from ${email} to ${newEmail}.</p>
       <p>If you did not authorize this, please contact support.</p>`
    );
    return this.sendEmail({ toEmail: newEmail, toName: name, subject: 'Zero Noise: Email Updated successfully 📧', htmlContent: html });
  }

  async sendLoginAlert(email: string, name: string, details: string) {
    const html = this.wrapBaseTemplate(
      'Security Alert: New Sign-in',
      `<h2>New login detected</h2>
       <p>A new workspace login transaction occurred under your profile.</p>
       <p><strong>Session Information:</strong><br/>${details}</p>`
    );
    return this.sendEmail({ toEmail: email, toName: name, subject: 'Security Notification: New Sign-in Alert 🚨', htmlContent: html });
  }

  async sendSubscriptionSuccess(email: string, name: string, planName: string, cycle: string, amount: string, invoiceUrl?: string) {
    const html = this.wrapBaseTemplate(
      'Subscription Activated',
      `<h2>Thank you for subscribing to ${planName}!</h2>
       <p>Your account is now active under the <strong>${planName} (${cycle})</strong> plan. All Premium features have been unlocked immediately.</p>
       <p><strong>Transaction Details:</strong><br/>Paid: ${amount}<br/>Billing: ${cycle}</p>
       ${invoiceUrl ? `<a href="${invoiceUrl}" class="button">Download Invoice</a>` : ''}`
    );
    return this.sendEmail({ toEmail: email, toName: name, subject: `Subscription Activated: ${planName} ⚡`, htmlContent: html });
  }

  async sendSubscriptionUpgrade(email: string, name: string, oldPlan: string, newPlan: string, diffAmount: string) {
    const html = this.wrapBaseTemplate(
      'Subscription Upgraded',
      `<h2>Your Plan Was Upgraded!</h2>
       <p>You successfully shifted from <strong>${oldPlan}</strong> to <strong>${newPlan}</strong>.</p>
       <p><strong>Prorated adjustment:</strong> charged ${diffAmount}.</p>`
    );
    return this.sendEmail({ toEmail: email, toName: name, subject: `Zero Noise: Upgraded to ${newPlan} 🚀`, htmlContent: html });
  }

  async sendSubscriptionCancelled(email: string, name: string, planName: string, expiryDate: string) {
    const html = this.wrapBaseTemplate(
      'Subscription Cancelled',
      `<h2>Auto-Renew Deactivated</h2>
      <p>You have cancelled auto-renew for your <strong>${planName}</strong> plan.</p>
      <p>Your access will remain active until your expiry date of <strong>${expiryDate}</strong>.</p>`
    );
    return this.sendEmail({ toEmail: email, toName: name, subject: 'Zero Noise Auto-Renew Cancelled ⏹️', htmlContent: html });
  }

  async sendContactAcknowledgement(email: string, name: string, subjectLine: string, ticketId: string) {
    const html = this.wrapBaseTemplate(
      'Support Inquiry Received',
      `<h2>We've received your message, ${name}</h2>
       <p>Thank you for reaching out to the Zero Noise support desk.</p>
       <p>We have logged your inquiry regarding: <strong>${subjectLine}</strong> under Reference Ticket Number <strong>#${ticketId}</strong>.</p>
       <p>Our editorial engineering team will review your inquiry and get back to you shortly.</p>`
    );
    return this.sendEmail({ toEmail: email, toName: name, subject: `Support Inquiry Received: #${ticketId} ✉️`, htmlContent: html });
  }
}
