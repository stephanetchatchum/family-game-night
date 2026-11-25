import { describe, expect, it } from 'vitest';
import { loadConfig } from './config.js';

const validEnv = {
  FAMILY_CODE: 'TEST-CODE-123',
  ADMIN_NICKNAMES: 'Alice, Bob ,,Carol',
  CLIENT_ORIGINS: 'http://localhost:5173',
};

describe('loadConfig', () => {
  it('parses a valid environment', () => {
    const config = loadConfig(validEnv);
    expect(config.port).toBe(2567);
    expect(config.adminNicknames).toEqual(['Alice', 'Bob', 'Carol']);
    expect(config.familyCode).toBe('TESTCODE123'); // normalised
  });

  it('refuses to start without a family code', () => {
    expect(() => loadConfig({})).toThrow(/FAMILY_CODE/);
  });

  it('refuses the placeholder family code', () => {
    expect(() => loadConfig({ ...validEnv, FAMILY_CODE: 'change-me' })).toThrow(/placeholder/);
  });

  it('prefers SERVER_PORT over PORT, and falls back to PORT (Render)', () => {
    expect(loadConfig({ ...validEnv, PORT: '5173', SERVER_PORT: '2567' }).port).toBe(2567);
    expect(loadConfig({ ...validEnv, PORT: '10000' }).port).toBe(10000);
  });

  it('rejects a non-numeric port', () => {
    expect(() => loadConfig({ ...validEnv, PORT: 'abc' })).toThrow(/PORT/);
  });
});
