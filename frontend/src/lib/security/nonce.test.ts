import { describe, expect, it } from 'vitest';
import { readPageNonce } from './nonce';

describe('readPageNonce', () => {
  it('returns the nonce the root layout published', () => {
    expect(readPageNonce({ __webpack_nonce__: 'abc123==' })).toBe('abc123==');
  });

  it('is undefined where nothing was published, such as the server', () => {
    expect(readPageNonce({})).toBeUndefined();
    expect(readPageNonce(globalThis)).toBeUndefined();
  });

  it('ignores a value that is not a usable nonce', () => {
    expect(readPageNonce({ __webpack_nonce__: '' })).toBeUndefined();
    expect(readPageNonce({ __webpack_nonce__: 42 })).toBeUndefined();
  });
});
