import { describe, expect, it, vi } from 'vitest';
import { createAutosaveField } from './autosave-field';

/** A server that answers when the test says so. */
function slowServer() {
  const calls: {
    readonly value: string;
    readonly succeed: () => void;
    readonly refuse: (message: string) => void;
  }[] = [];
  return {
    calls,
    save: (value: string) =>
      new Promise<void>((resolve, reject) => {
        calls.push({
          value,
          succeed: resolve,
          refuse: (message) => {
            reject(new Error(message));
          },
        });
      }),
  };
}

function field(server = slowServer(), validate?: (value: string) => string) {
  return {
    server,
    field: createAutosaveField<string>('gammal', {
      save: server.save,
      validate,
      normalise: (value) => value.trim(),
    }),
  };
}

async function sent(server: ReturnType<typeof slowServer>, count: number) {
  await vi.waitFor(() => {
    expect(server.calls).toHaveLength(count);
  });
  const call = server.calls[count - 1];
  if (call === undefined) {
    throw new Error('Nothing was sent');
  }
  return call;
}

describe('a field that saves itself', () => {
  it('is saved only once the server has answered', async () => {
    const { field: name, server } = field();
    name.edit(' ny ');
    expect(name.getState().phase).toBe('dirty');

    const result = name.commit();
    expect(name.getState()).toMatchObject({ phase: 'saving', draft: 'ny' });
    (await sent(server, 1)).succeed();

    await expect(result).resolves.toBe('saved');
    expect(name.getState()).toMatchObject({ phase: 'clean', draft: 'ny' });
  });

  it('sends nothing when nothing changed', async () => {
    const { field: name, server } = field();
    await expect(name.commit()).resolves.toBe('unchanged');
    name.edit('gammal ');
    await expect(name.commit()).resolves.toBe('unchanged');
    expect(name.getState()).toMatchObject({ phase: 'clean', draft: 'gammal' });
    expect(server.calls).toEqual([]);
  });

  it('keeps what was typed when it could not be saved, and can try again', async () => {
    const { field: name, server } = field();
    name.edit('ny');
    const first = name.commit();
    (await sent(server, 1)).refuse('Servern svarar inte.');
    await expect(first).resolves.toBe('failed');

    // Another field's save brings the whole record back.
    name.adopt('någon annans');
    expect(name.getState()).toMatchObject({
      phase: 'failed',
      draft: 'ny',
      error: 'Servern svarar inte.',
      canRetry: true,
    });

    const second = name.commit();
    (await sent(server, 2)).succeed();
    await expect(second).resolves.toBe('saved');
    expect(name.getState().error).toBeUndefined();
  });

  it('shows what the server made of it', async () => {
    for (const isEarly of [true, false]) {
      const { field: name, server } = field();
      name.edit('ny');
      const result = name.commit();
      const call = await sent(server, 1);
      if (isEarly) {
        name.adopt('NY');
      }
      call.succeed();
      await result;
      if (!isEarly) {
        name.adopt('NY');
      }
      expect(name.getState()).toMatchObject({ phase: 'clean', draft: 'NY' });
    }
  });

  it('is not saved while a newer edit is not', async () => {
    const { field: name, server } = field();
    name.edit('ett');
    void name.commit();
    const first = await sent(server, 1);
    name.edit('två');
    first.succeed();
    await vi.waitFor(() => {
      expect(name.getState()).toMatchObject({ phase: 'dirty', draft: 'två' });
    });

    const second = name.commit();
    expect((await sent(server, 2)).value).toBe('två');
    server.calls[1]?.succeed();
    await second;
    expect(name.getState().phase).toBe('clean');
  });

  it('sends the old value again when it is put back during a save', async () => {
    const { field: name, server } = field();
    name.edit('ny');
    void name.commit();
    await sent(server, 1);
    name.edit('gammal');
    void name.commit();
    expect((await sent(server, 2)).value).toBe('gammal');
  });

  it('does not send the same value twice at once', async () => {
    const { field: name, server } = field();
    name.edit('ny');
    const first = name.commit();
    await sent(server, 1);
    name.edit('ny!');
    name.edit('ny');
    const second = name.commit();
    server.calls[0]?.succeed();
    await expect(Promise.all([first, second])).resolves.toEqual([
      'saved',
      'saved',
    ]);
    expect(server.calls).toHaveLength(1);
    expect(name.getState().phase).toBe('clean');
  });

  it('refuses a value that is not allowed, and one that cannot be read', async () => {
    const { field: name, server } = field(slowServer(), () => 'Inte så.');
    name.edit('fel');
    await expect(name.commit()).resolves.toBe('failed');
    expect(name.getState()).toMatchObject({
      error: 'Inte så.',
      canRetry: false,
    });

    name.edit('12');
    name.markUnreadable();
    await expect(name.commit()).resolves.toBe('failed');
    expect(name.getState()).toMatchObject({ phase: 'failed', draft: '12' });
    expect(server.calls).toEqual([]);
  });

  it('takes the server’s value when what was typed is given up', () => {
    const { field: name } = field();
    name.edit('ny');
    name.adopt('någon annans');
    name.reset();
    expect(name.getState()).toMatchObject({
      phase: 'clean',
      draft: 'någon annans',
    });
    name.adopt('ännu senare');
    expect(name.getState().draft).toBe('ännu senare');
  });
});
