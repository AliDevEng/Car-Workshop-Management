import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PublicWorkshopInfo } from 'shared';
import { fallbackWorkshopInfo } from './workshop';
import { resolveWorkshopInfo } from './workshop-info';

const saved: PublicWorkshopInfo = {
  ...fallbackWorkshopInfo,
  workshop: { ...fallbackWorkshopInfo.workshop, name: 'Sparade Verkstaden' },
  specialDays: [
    { date: '2027-12-24', name: 'Julafton', opensAt: null, closesAt: null },
  ],
};

const unreachable = (): Promise<PublicWorkshopInfo> =>
  Promise.reject(new Error('connect ECONNREFUSED'));

describe('workshop details are always available (§6.9)', () => {
  let directory: string;
  let file: string;

  beforeEach(async () => {
    directory = await mkdtemp(path.join(tmpdir(), 'workshop-copy-'));
    file = path.join(directory, 'nested', 'workshop-info.json');
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await rm(directory, { recursive: true, force: true });
  });

  it('serves the API answer and saves a copy of it', async () => {
    await expect(
      resolveWorkshopInfo(() => Promise.resolve(saved), file),
    ).resolves.toEqual(saved);

    expect(JSON.parse(await readFile(file, 'utf8'))).toEqual(saved);
  });

  it('serves the saved copy when the API cannot be reached', async () => {
    await resolveWorkshopInfo(() => Promise.resolve(saved), file);

    await expect(resolveWorkshopInfo(unreachable, file)).resolves.toEqual(
      saved,
    );
  });

  it('serves the defaults when the API has never answered', async () => {
    await expect(resolveWorkshopInfo(unreachable, file)).resolves.toEqual(
      fallbackWorkshopInfo,
    );
  });

  it('gives up on an API that never answers', async () => {
    const hanging = (signal: AbortSignal) =>
      new Promise<PublicWorkshopInfo>((_resolve, reject) => {
        signal.addEventListener('abort', () => {
          reject(new Error('aborted'));
        });
      });

    await expect(resolveWorkshopInfo(hanging, file, 50)).resolves.toEqual(
      fallbackWorkshopInfo,
    );
    await resolveWorkshopInfo(() => Promise.resolve(saved), file);
    await expect(resolveWorkshopInfo(hanging, file, 50)).resolves.toEqual(
      saved,
    );
  }, 3_000);

  it.each(['{ not json', '{"workshop":{"name":"half"}}'])(
    'ignores a damaged or outdated copy: %s',
    async (content) => {
      await writeFile(path.join(directory, 'copy.json'), content);

      await expect(
        resolveWorkshopInfo(unreachable, path.join(directory, 'copy.json')),
      ).resolves.toEqual(fallbackWorkshopInfo);
    },
  );

  it('still serves the page when the copy cannot be written', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await writeFile(path.join(directory, 'blocker'), 'a file, not a folder');

    await expect(
      resolveWorkshopInfo(
        () => Promise.resolve(saved),
        path.join(directory, 'blocker', 'copy.json'),
      ),
    ).resolves.toEqual(saved);
    expect(warn).toHaveBeenCalled();
  });

  it('leaves no temporary file behind when the rename fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    // A folder where the file should go: the write succeeds, the rename cannot.
    await mkdir(path.join(file, 'in-the-way'), { recursive: true });

    await expect(
      resolveWorkshopInfo(() => Promise.resolve(saved), file),
    ).resolves.toEqual(saved);

    expect(warn).toHaveBeenCalled();
    expect(await readdir(path.dirname(file))).toEqual([path.basename(file)]);
  });

  it('leaves only the copy after many simultaneous page loads', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    await Promise.all(
      Array.from({ length: 30 }, () =>
        resolveWorkshopInfo(() => Promise.resolve(saved), file),
      ),
    );

    expect(warn).not.toHaveBeenCalled();
    expect(await readdir(path.dirname(file))).toEqual([path.basename(file)]);
    expect(JSON.parse(await readFile(file, 'utf8'))).toEqual(saved);
  });
});
