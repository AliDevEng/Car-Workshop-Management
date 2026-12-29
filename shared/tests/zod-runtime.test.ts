import { z } from 'zod';
import { afterEach, describe, expect, it } from 'vitest';
import { disableZodJitInBrowsers } from '../src/zod-runtime.js';

describe('disableZodJitInBrowsers', () => {
  afterEach(() => {
    z.config({ jitless: false });
  });

  it('does nothing when imported in Node (observes the import-time state)', () => {
    expect(z.config().jitless).not.toBe(true);
  });

  it('turns code generation off where a document exists', () => {
    disableZodJitInBrowsers({ document: {} });
    expect(z.config().jitless).toBe(true);
  });

  it('leaves the fast path on for a server, where there is no document', () => {
    disableZodJitInBrowsers({});
    expect(z.config().jitless).not.toBe(true);
  });
});
