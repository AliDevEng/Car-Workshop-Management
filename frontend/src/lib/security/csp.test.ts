import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import {
  buildContentSecurityPolicy,
  generateNonce,
  RUNTIME_STYLE_HASHES,
} from './csp';

/** Splits a policy into `directive -> sources`, so tests read a directive, not a substring. */
function parse(policy: string): Map<string, readonly string[]> {
  const directives = new Map<string, readonly string[]>();
  for (const part of policy.split(';')) {
    const [name, ...sources] = part.trim().split(/\s+/);
    if (name !== undefined && name !== '') {
      directives.set(name, sources);
    }
  }
  return directives;
}

describe('generateNonce', () => {
  it('is base64 of 16 random bytes', () => {
    const nonce = generateNonce();
    expect(nonce).toMatch(/^[A-Za-z0-9+/]{22}==$/);
  });

  it('is different on every call', () => {
    const nonces = new Set(Array.from({ length: 200 }, () => generateNonce()));
    expect(nonces.size).toBe(200);
  });
});

describe('buildContentSecurityPolicy (production)', () => {
  const policy = parse(
    buildContentSecurityPolicy({ nonce: 'abc123==', isDevelopment: false }),
  );

  it('allows scripts only from this origin and the nonce', () => {
    expect(policy.get('script-src')).toEqual([
      "'self'",
      "'nonce-abc123=='",
      "'strict-dynamic'",
    ]);
  });

  it('never allows unsafe-eval or unsafe-inline for scripts', () => {
    const scripts = policy.get('script-src') ?? [];
    expect(scripts).not.toContain("'unsafe-eval'");
    expect(scripts).not.toContain("'unsafe-inline'");
  });

  it('allows style elements only from this origin and the nonce', () => {
    expect(policy.get('style-src')).toEqual([
      "'self'",
      "'nonce-abc123=='",
      ...RUNTIME_STYLE_HASHES,
    ]);
  });

  it('permits inline style attributes, and nothing broader', () => {
    // React serialises `style={{…}}` as an attribute in server-rendered HTML,
    // which a nonce cannot cover. Attributes cannot run script.
    expect(policy.get('style-src-attr')).toEqual(["'unsafe-inline'"]);
  });

  it('sends the browser nowhere it should not go', () => {
    expect(policy.get('default-src')).toEqual(["'self'"]);
    expect(policy.get('connect-src')).toEqual(["'self'"]);
    expect(policy.get('object-src')).toEqual(["'none'"]);
    expect(policy.get('base-uri')).toEqual(["'self'"]);
    expect(policy.get('form-action')).toEqual(["'self'"]);
    expect(policy.get('frame-ancestors')).toEqual(["'none'"]);
  });

  it('lets the PDF preview frame a blob: URL and nothing external', () => {
    expect(policy.get('frame-src')).toEqual(["'self'", 'blob:']);
  });

  it('does not name any external host', () => {
    const everySource = [...policy.values()].flat();
    expect(everySource.filter((source) => source.includes('//'))).toEqual([]);
    expect(everySource).not.toContain('*');
  });

  it('does not set upgrade-insecure-requests (HSTS at the proxy covers it)', () => {
    expect(policy.has('upgrade-insecure-requests')).toBe(false);
  });
});

describe('buildContentSecurityPolicy (development)', () => {
  const policy = parse(
    buildContentSecurityPolicy({ nonce: 'abc123==', isDevelopment: true }),
  );

  it('adds unsafe-eval, which React uses for server stack traces', () => {
    expect(policy.get('script-src')).toContain("'unsafe-eval'");
  });

  it('allows inline styles, which the dev CSS pipeline injects', () => {
    expect(policy.get('style-src')).toContain("'unsafe-inline'");
  });
});

describe('RUNTIME_STYLE_HASHES', () => {
  it("covers the stylesheet Sonner injects, so toasts are not unstyled in production", async () => {
    // Sonner writes its CSS when the module is first imported, and only if a
    // `document` exists. Give it one that records the text instead of a DOM.
    const injected: string[] = [];
    const appendTarget = { appendChild: () => undefined };
    vi.stubGlobal('document', {
      head: appendTarget,
      getElementsByTagName: () => [appendTarget],
      createTextNode: (text: string) => ({ text }),
      createElement: () => ({
        styleSheet: null,
        appendChild: (node: { text: string }) => {
          injected.push(node.text);
        },
      }),
    });

    try {
      await import('sonner');
    } finally {
      vi.unstubAllGlobals();
    }

    expect(injected).toHaveLength(1);
    const hashes = injected.map(
      (css) =>
        `'sha256-${createHash('sha256').update(css, 'utf8').digest('base64')}'`,
    );
    expect(RUNTIME_STYLE_HASHES).toEqual(expect.arrayContaining(hashes));
  });

  it('names the empty stylesheet Chrome checks before Sonner fills it', () => {
    const empty = `'sha256-${createHash('sha256').update('').digest('base64')}'`;
    expect(RUNTIME_STYLE_HASHES).toContain(empty);
  });
});
