import { plainToInstance, Type } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsString,
  Max,
  Min,
  MinLength,
  validateSync,
} from 'class-validator';

function flag(value: unknown, fallback: boolean): unknown {
  if (value === undefined || value === null || value === '') return fallback;
  if (value === true || value === false) return value;
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (normalized === 'true' || normalized === '1') return true;
    if (normalized === 'false' || normalized === '0') return false;
  }
  return value;
}

/** Render, Railway, and Fly.io terminate TLS at a proxy and forward the client address. */
function behindProxy(config: Record<string, unknown>): boolean {
  return (
    config.NODE_ENV === 'production' ||
    config.RENDER === 'true' ||
    Boolean(config.RAILWAY_ENVIRONMENT) ||
    Boolean(config.FLY_APP_NAME)
  );
}

function origins(raw: string): string[] | null {
  const list: string[] = [];
  for (const entry of raw.split(',')) {
    const trimmed = entry.trim();
    if (!trimmed) continue;
    let url: URL;
    try {
      url = new URL(trimmed);
    } catch {
      return null;
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    if (!list.includes(url.origin)) list.push(url.origin);
  }
  return list.length > 0 ? list : null;
}

class EnvironmentVariables {
  @IsString()
  DATABASE_URL!: string;

  @IsString()
  @MinLength(16, { message: 'JWT_SECRET must be at least 16 characters.' })
  JWT_SECRET!: string;

  @IsString()
  @MinLength(1)
  JWT_EXPIRES_IN = '7d';

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  PORT = 4000;

  @IsString()
  CORS_ORIGIN = 'http://localhost:3000';

  @IsString()
  PUBLIC_API_ORIGIN = 'http://localhost:4000';

  @IsBoolean()
  SWAGGER_ENABLED = true;

  @IsBoolean()
  TRUST_PROXY = false;
}

export type AppEnv = {
  DATABASE_URL: string;
  JWT_SECRET: string;
  JWT_EXPIRES_IN: string;
  PORT: number;
  /** Every browser origin allowed to call the API with credentials. */
  CORS_ORIGIN: string[];
  PUBLIC_API_ORIGIN: string;
  SWAGGER_ENABLED: boolean;
  TRUST_PROXY: boolean;
};

export function validateEnv(config: Record<string, unknown>): AppEnv {
  const candidate = {
    ...config,
    JWT_EXPIRES_IN: config.JWT_EXPIRES_IN || '7d',
    PORT: config.PORT || 4000,
    CORS_ORIGIN: config.CORS_ORIGIN || 'http://localhost:3000',
    PUBLIC_API_ORIGIN: config.PUBLIC_API_ORIGIN || 'http://localhost:4000',
    SWAGGER_ENABLED: flag(config.SWAGGER_ENABLED, true),
    TRUST_PROXY: flag(config.TRUST_PROXY, behindProxy(config)),
  };
  const validated = plainToInstance(EnvironmentVariables, candidate, {
    enableImplicitConversion: true,
  });
  const errors = validateSync(validated, { skipMissingProperties: false });
  const details = errors.map(
    (error) =>
      `${error.property}: ${Object.values(error.constraints ?? {}).join(', ')}`,
  );
  const corsOrigins = origins(validated.CORS_ORIGIN);
  if (!corsOrigins) {
    details.push(
      'CORS_ORIGIN: list one or more http(s) origins separated by commas.',
    );
  }
  if (details.length > 0 || !corsOrigins) {
    throw new Error(`Invalid environment. ${details.join('; ')}`);
  }
  return {
    DATABASE_URL: validated.DATABASE_URL,
    JWT_SECRET: validated.JWT_SECRET,
    JWT_EXPIRES_IN: validated.JWT_EXPIRES_IN,
    PORT: validated.PORT,
    CORS_ORIGIN: corsOrigins,
    PUBLIC_API_ORIGIN: validated.PUBLIC_API_ORIGIN.replace(/\/$/, ''),
    SWAGGER_ENABLED: validated.SWAGGER_ENABLED,
    TRUST_PROXY: validated.TRUST_PROXY,
  };
}
