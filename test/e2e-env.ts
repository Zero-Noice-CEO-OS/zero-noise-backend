/**
 * Runs before every E2E test file (jest setupFiles), before the app or Prisma load.
 * Values set here win over .env, so the suite never touches the real database or a paid API.
 */
export const E2E_DATABASE_URL =
  process.env.E2E_DATABASE_URL ||
  'postgresql://postgres:postgres@127.0.0.1:55433/zero_noise_e2e?schema=public&connection_limit=5';

const host = new URL(E2E_DATABASE_URL).hostname;
if (!['127.0.0.1', 'localhost', '::1'].includes(host)) {
  throw new Error(
    `E2E tests only run against a local throwaway database, got host "${host}"`,
  );
}

Object.assign(process.env, {
  NODE_ENV: 'test',
  DATABASE_URL: E2E_DATABASE_URL,
  DIRECT_URL: E2E_DATABASE_URL,
  JWT_ACCESS_SECRET: 'e2e-access-secret',
  JWT_REFRESH_SECRET: 'e2e-refresh-secret',
  FRONTEND_URL: 'http://localhost:3000',
  // No real AI, email, payment, news or WhatsApp calls from tests
  GEMINI_API_KEY: '',
  GEMINI_API_KEY_SECONDARY: '',
  GROQ_API_KEY: '',
  BREVO_API_KEY: '',
  RAZORPAY_KEY_ID: '',
  RAZORPAY_KEY_SECRET: '',
  RAZORPAY_WEBHOOK_SECRET: '',
  GNEWS_API_KEY: '',
  WEB_PUSH_PUBLIC_KEY: '',
  WEB_PUSH_PRIVATE_KEY: '',
  WHATSAPP_ACCESS_TOKEN: '',
  WHATSAPP_APP_SECRET: '',
  WHATSAPP_PHONE_ID: '',
});
