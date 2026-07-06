import { z } from 'zod';

export const envSchema = z.object({
  DATABASE_URL: z.string().url(),
  JWT_ACCESS_SECRET: z.string().min(1),
  JWT_REFRESH_SECRET: z.string().min(1),
  GEMINI_API_KEY: z.string().optional().or(z.literal('')),
  GEMINI_MODEL: z.string().default('gemini-2.5-flash'),
  AI_TIMEOUT_MS: z.coerce.number().default(10000),
  AI_MAX_RETRIES: z.coerce.number().default(2),
  PORT: z.coerce.number().default(4000),
  NODE_ENV: z
    .enum(['development', 'production', 'test'])
    .default('development'),
  FRONTEND_URL: z.string().refine(
    (val) => {
      const urls = val.split(',').map((url) => url.trim());
      return urls.every((url) => {
        try {
          new URL(url);
          return true;
        } catch {
          return false;
        }
      });
    },
    {
      message: 'FRONTEND_URL must be a valid URL or a comma-separated list of valid URLs',
    },
  ),
  GNEWS_API_KEY: z.string().optional().or(z.literal('')),
});

export type Env = z.infer<typeof envSchema>;

export function validate(config: Record<string, unknown>) {
  const result = envSchema.safeParse(config);

  if (!result.success) {
    console.error('❌ Invalid environment configuration:');
    console.error(JSON.stringify(result.error.format(), null, 2));
    throw new Error('Invalid environment configuration');
  }

  return result.data;
}
