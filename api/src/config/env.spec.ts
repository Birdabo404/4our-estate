import 'reflect-metadata';

import { validateEnv } from './env.js';

const base = {
  DATABASE_URL: 'postgresql://estate:estate@localhost:5432/estate',
  JWT_SECRET: 'test-jwt-secret-estate',
};

describe('validateEnv', () => {
  it('defaults SWAGGER_ENABLED to true', () => {
    expect(validateEnv(base).SWAGGER_ENABLED).toBe(true);
  });

  it('reads the string false as false', () => {
    expect(
      validateEnv({ ...base, SWAGGER_ENABLED: 'false' }).SWAGGER_ENABLED,
    ).toBe(false);
    expect(validateEnv({ ...base, SWAGGER_ENABLED: '0' }).SWAGGER_ENABLED).toBe(
      false,
    );
  });

  it('reads the string true as true', () => {
    expect(
      validateEnv({ ...base, SWAGGER_ENABLED: 'true' }).SWAGGER_ENABLED,
    ).toBe(true);
    expect(validateEnv({ ...base, SWAGGER_ENABLED: '1' }).SWAGGER_ENABLED).toBe(
      true,
    );
  });

  it('rejects a swagger flag that is not true or false', () => {
    expect(() => validateEnv({ ...base, SWAGGER_ENABLED: 'maybe' })).toThrow(
      /SWAGGER_ENABLED/,
    );
  });

  it('defaults CORS_ORIGIN to the local Next.js origin', () => {
    expect(validateEnv(base).CORS_ORIGIN).toEqual(['http://localhost:3000']);
  });

  it('splits a comma-separated CORS_ORIGIN and drops trailing slashes', () => {
    expect(
      validateEnv({
        ...base,
        CORS_ORIGIN:
          'https://4our-estate.vercel.app/, http://localhost:3000 ,https://4our-estate.vercel.app',
      }).CORS_ORIGIN,
    ).toEqual(['https://4our-estate.vercel.app', 'http://localhost:3000']);
  });

  it('rejects a CORS_ORIGIN entry that is not an http(s) origin', () => {
    expect(() =>
      validateEnv({ ...base, CORS_ORIGIN: 'https://ok.example, not a url' }),
    ).toThrow(/CORS_ORIGIN/);
    expect(() =>
      validateEnv({ ...base, CORS_ORIGIN: 'ftp://files.example' }),
    ).toThrow(/CORS_ORIGIN/);
  });

  it('trusts the proxy in production and on Render, Railway, or Fly.io', () => {
    expect(validateEnv(base).TRUST_PROXY).toBe(false);
    expect(validateEnv({ ...base, NODE_ENV: 'production' }).TRUST_PROXY).toBe(true);
    expect(validateEnv({ ...base, RENDER: 'true' }).TRUST_PROXY).toBe(true);
    expect(validateEnv({ ...base, RAILWAY_ENVIRONMENT: 'production' }).TRUST_PROXY).toBe(true);
    expect(validateEnv({ ...base, FLY_APP_NAME: '4our-estate-api' }).TRUST_PROXY).toBe(true);
  });

  it('lets TRUST_PROXY override the platform default', () => {
    expect(
      validateEnv({ ...base, NODE_ENV: 'production', TRUST_PROXY: 'false' }).TRUST_PROXY,
    ).toBe(false);
    expect(validateEnv({ ...base, TRUST_PROXY: 'true' }).TRUST_PROXY).toBe(true);
  });
});
