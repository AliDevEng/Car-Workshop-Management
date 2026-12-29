import { describe, expect, it } from 'vitest';
import { isUnknownServicePath } from './service-paths';
import { services } from './services';

describe('isUnknownServicePath', () => {
  it.each(services.map((service) => service.slug))(
    'lets the real service %s through',
    (slug) => {
      expect(isUnknownServicePath(`/tjanster/${slug}`)).toBe(false);
      expect(isUnknownServicePath(`/tjanster/${slug}/`)).toBe(false);
    },
  );

  it('refuses a slug that is not a service', () => {
    expect(isUnknownServicePath('/tjanster/finns-inte')).toBe(true);
    expect(isUnknownServicePath('/tjanster/finns-inte/')).toBe(true);
  });

  it('is exact: a different case is a different slug', () => {
    expect(isUnknownServicePath('/tjanster/Bilservice')).toBe(true);
  });

  it('treats a malformed escape as unknown instead of throwing', () => {
    expect(isUnknownServicePath('/tjanster/%E0%A4%A')).toBe(true);
  });

  it('has no opinion about other paths', () => {
    expect(isUnknownServicePath('/')).toBe(false);
    expect(isUnknownServicePath('/tjanster')).toBe(false);
    expect(isUnknownServicePath('/tjanster/bilservice/extra')).toBe(false);
    expect(isUnknownServicePath('/om-oss')).toBe(false);
    expect(isUnknownServicePath('/admin/kunder')).toBe(false);
  });
});
