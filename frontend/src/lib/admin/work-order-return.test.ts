import { beforeEach, describe, expect, it } from 'vitest';
import { readListPlace, rememberListPlace } from './work-order-return';

const place = { userId: 'u1', search: '?status=ALL', scrollTop: 420 };

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
    corrupt: (value: string) => {
      for (const key of values.keys()) {
        values.set(key, value);
      }
    },
  };
}

describe('the place in the order list', () => {
  let storage: ReturnType<typeof memoryStorage>;

  beforeEach(() => {
    storage = memoryStorage();
  });

  it('is remembered for the user who was there', () => {
    expect(readListPlace(storage, 'u1')).toBeNull();
    rememberListPlace(storage, place);
    expect(readListPlace(storage, 'u1')).toEqual(place);
    expect(readListPlace(storage, 'u2')).toBeNull();
  });

  it.each([
    '{',
    '{"userId":"u1"}',
    '{"userId":"u1","search":"/x","scrollTop":0}',
  ])('is nowhere when what is stored is %s', (value) => {
    rememberListPlace(storage, place);
    storage.corrupt(value);
    expect(readListPlace(storage, 'u1')).toBeNull();
  });

  it('survives a browser that refuses storage', () => {
    const refusing = {
      getItem: () => {
        throw new Error('refused');
      },
      setItem: () => {
        throw new Error('refused');
      },
    };
    expect(() => {
      rememberListPlace(refusing, place);
    }).not.toThrow();
    expect(readListPlace(refusing, 'u1')).toBeNull();
  });
});
