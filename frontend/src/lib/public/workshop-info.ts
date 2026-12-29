import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { unstable_rethrow } from 'next/navigation';
import { cache } from 'react';
import { publicWorkshopInfoSchema, type PublicWorkshopInfo } from 'shared';
import { apiFetchServer } from '@/lib/api/server';
import { fallbackWorkshopInfo } from '@/lib/public/workshop';

/**
 * The workshop's details for every server-rendered page (§6.9): the API, else
 * the last answer it gave, else the defaults committed in `shared`. A visitor
 * always gets a phone number and opening hours.
 *
 * The copy lives on a volume (`infra/docker-compose.yml`) because the
 * container's filesystem is read-only and the copy has to outlive a restart.
 */

const COPY_FILE = path.join(
  /* turbopackIgnore: true */ process.cwd(),
  '.data',
  'workshop-info.json',
);

/**
 * How long a page waits for the API before it uses the saved copy. An API that
 * accepts the call and never answers would otherwise hold every page open.
 */
const TIMEOUT_MS = 2_500;

async function saveCopy(info: PublicWorkshopInfo, file: string) {
  const content = JSON.stringify(info);
  try {
    if ((await readFile(file, 'utf8').catch(() => null)) === content) {
      return;
    }
    await mkdir(path.dirname(file), { recursive: true });
    // Written beside the target and renamed, so a reader never sees half a
    // file.
    const temporary = `${file}.${crypto.randomUUID()}.tmp`;
    await writeFile(temporary, content, 'utf8');
    await rename(temporary, file);
  } catch (error) {
    console.warn('Could not save the copy of the workshop details', error);
  }
}

async function readCopy(file: string): Promise<PublicWorkshopInfo | null> {
  try {
    const raw: unknown = JSON.parse(await readFile(file, 'utf8'));
    return publicWorkshopInfoSchema.parse(raw);
  } catch {
    return null;
  }
}

export async function resolveWorkshopInfo(
  fetchInfo: (signal: AbortSignal) => Promise<PublicWorkshopInfo>,
  file: string = COPY_FILE,
  timeoutMs: number = TIMEOUT_MS,
): Promise<PublicWorkshopInfo> {
  try {
    const info = await fetchInfo(AbortSignal.timeout(timeoutMs));
    await saveCopy(info, file);
    return info;
  } catch (error) {
    // Next signals dynamic rendering and redirects by throwing; those are not
    // an unreachable API.
    unstable_rethrow(error);
    return (await readCopy(file)) ?? fallbackWorkshopInfo;
  }
}

/** Once per request, however many layouts and pages ask. */
export const getWorkshopInfo = cache(() =>
  resolveWorkshopInfo((signal) =>
    apiFetchServer('/public/workshop', publicWorkshopInfoSchema, { signal }),
  ),
);
