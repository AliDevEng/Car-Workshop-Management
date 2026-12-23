import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

/**
 * The administrator the E2E suite signs in as: `backend/prisma/seed.ts`'s
 * first admin, read from the same `SEED_ADMIN_1_*` variables in the
 * repository-root `.env`. The password lives only there, never in a spec.
 *
 * Values already in the environment win, as they do for the backend.
 */
const here = path.dirname(fileURLToPath(import.meta.url));
const envFile = path.resolve(here, '..', '..', '.env');
if (existsSync(envFile)) {
  process.loadEnvFile(envFile);
}

const e2eEnv = z
  .object({
    SEED_ADMIN_1_EMAIL: z.string().min(1),
    SEED_ADMIN_1_PASSWORD: z.string().min(1),
  })
  .parse(process.env);

export const ADMIN_EMAIL = e2eEnv.SEED_ADMIN_1_EMAIL.trim().toLowerCase();
export const ADMIN_PASSWORD = e2eEnv.SEED_ADMIN_1_PASSWORD;
