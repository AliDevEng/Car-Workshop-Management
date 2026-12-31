import { describe, expect, it } from 'vitest';
import { createOwnWrites } from './own-writes';

describe('the version a waiting write is sent with', () => {
  it('follows the user’s own writes made since it was asked for', () => {
    const writes = createOwnWrites();
    expect(writes.follow('order', 3)).toBe(3);
    writes.record('order', 3, 4);
    writes.record('order', 4, 5);
    expect(writes.follow('order', 3)).toBe(5);
    expect(writes.follow('order', 5)).toBe(5);
    expect(writes.follow('another', 3)).toBe(3);
  });

  it('stops where somebody else has written in between', () => {
    const writes = createOwnWrites();
    writes.record('order', 3, 4);
    // Version 5 was not ours, and this answer brought it along.
    writes.record('order', 4, 6);
    writes.record('order', 6, 7);
    expect(writes.follow('order', 3)).toBe(4);
    // Asked for with that change on screen.
    expect(writes.follow('order', 6)).toBe(7);
  });
});
