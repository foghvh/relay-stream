import { describe, expect, it } from 'vitest';
import { z } from 'zod';

describe('shared setup', () => {
  it('loads the shared validation dependency', () => {
    expect(z.string().parse('relay')).toBe('relay');
  });
});
