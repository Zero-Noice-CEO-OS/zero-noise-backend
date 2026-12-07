import { execSync } from 'child_process';
import { E2E_DATABASE_URL } from './e2e-env';

/** Applies the Prisma migrations to the throwaway E2E database (start it with npm run test:e2e:db). */
export default function globalSetup(): void {
  execSync('npx prisma migrate deploy', {
    stdio: 'pipe',
    env: {
      ...process.env,
      DATABASE_URL: E2E_DATABASE_URL,
      DIRECT_URL: E2E_DATABASE_URL,
    },
  });
}
