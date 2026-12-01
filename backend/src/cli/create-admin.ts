import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { pino } from 'pino';
import { createUserInputSchema } from 'shared';
import { loadDotEnv } from '../config/dotenv.js';
import { loadEnv } from '../config/env.js';
import { hashPassword } from '../lib/password.js';
import { createPrismaClient } from '../lib/prisma.js';
import { createFirstAdmin } from '../modules/users/service.js';

/**
 * Creates the first administrator on a fresh installation.
 *
 *   Development:  pnpm --filter backend user:create-admin
 *   Production:   docker compose -f infra/docker-compose.yml --project-directory . \
 *                   exec backend node dist/cli/create-admin.js
 *
 * Interactive on purpose. A password passed as an argument or an environment
 * variable ends up in the shell history or `docker inspect`; typed at a
 * prompt with echo off, it ends up nowhere but the hash.
 *
 * Refuses once an active admin exists (see `createFirstAdmin`). Every later
 * account is created in the admin panel under Inställningar.
 */

loadDotEnv();
const env = loadEnv();
const logger = pino({ level: env.LOG_LEVEL });

/**
 * stdout, with a switch. readline echoes what is typed by writing it to its
 * output stream, so muting that stream while the password is read is what
 * hides it — without reaching into readline's private methods.
 */
let muted = false;
const terminalOutput = new Writable({
  write(chunk: Buffer | string, _encoding, callback) {
    if (!muted) {
      process.stdout.write(chunk);
    }
    callback();
  },
});

const prompt = createInterface({
  input: process.stdin,
  output: terminalOutput,
  terminal: process.stdin.isTTY,
});

async function ask(question: string): Promise<string> {
  return (await prompt.question(question)).trim();
}

async function askHidden(question: string): Promise<string> {
  process.stdout.write(question);
  muted = true;
  try {
    return await prompt.question('');
  } finally {
    muted = false;
    process.stdout.write('\n');
  }
}

const prisma = createPrismaClient(env, logger);

try {
  // Sign-in matches the stored address exactly; the admin panel's form
  // lower-cases too, so both kinds of account behave the same.
  const email = (await ask('E-post: ')).toLowerCase();
  const name = await ask('Namn: ');
  const password = await askHidden('Lösenord (minst 12 tecken): ');
  const repeated = await askHidden('Upprepa lösenordet: ');

  if (password !== repeated) {
    throw new Error('Lösenorden stämmer inte överens.');
  }

  // The same schema the admin panel's form and `POST /api/users` use, so the
  // first admin meets exactly the rules every later account does.
  const parsed = createUserInputSchema.safeParse({
    email,
    name,
    role: 'ADMIN',
    password,
  });
  if (!parsed.success) {
    throw new Error(
      parsed.error.issues
        .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
        .join('\n'),
    );
  }

  const created = await createFirstAdmin(prisma, {
    email: parsed.data.email,
    name: parsed.data.name,
    passwordHash: await hashPassword(parsed.data.password),
  });

  process.stdout.write(
    `\nAdministratören ${created.email} har skapats. Logga in på /admin/logga-in.\n`,
  );
} catch (error) {
  const message = error instanceof Error ? error.message : 'Okänt fel.';
  process.stderr.write(`\n${message}\n`);
  process.exitCode = 1;
} finally {
  prompt.close();
  await prisma.$disconnect();
}
