const { buildPoolConfig } = require('../../src/db/pool');

describe('FreshMart V2 Database Pool Configuration', () => {
  test('parses DATABASE_URL connection string including connect_timeout', () => {
    jest.resetModules();
    process.env.DATABASE_URL = 'postgresql://postgres@localhost:5432/FreshMart-V2?connect_timeout=10';
    const { buildPoolConfig: freshBuild } = require('../../src/db/pool');
    const cfg = freshBuild();

    expect(cfg.host).toBe('localhost');
    expect(cfg.port).toBe(5432);
    expect(cfg.database).toBe('FreshMart-V2');
    expect(cfg.user).toBe('postgres');
    expect(cfg.connectionTimeoutMillis).toBe(10000);
    delete process.env.DATABASE_URL;
  });

  test('buildPoolConfig returns a valid pg pool object', () => {
    const cfg = buildPoolConfig();
    expect(typeof cfg.max).toBe('number');
    expect(typeof cfg.password).toBe('string');
  });
});
