/**
 * Reads settings from environment variables and checks them ONCE at startup.
 *
 * Why: if FAMILY_CODE is missing we want the server to refuse to start with a clear
 * message, not to quietly let anyone in. Secrets come only from the environment
 * (the git-ignored .env file locally, the Render dashboard in production) and are
 * never written in the code.
 */
import { z } from 'zod';
import { normalizeFamilyCode } from '@fgn/shared';

/** "a, b ,c" -> ["a", "b", "c"] (empty items removed). */
const commaList = z
  .string()
  .default('')
  .transform((value) =>
    value
      .split(',')
      .map((item) => item.trim())
      .filter((item) => item.length > 0),
  );

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  // SERVER_PORT wins when set (our .env sets it locally). Hosting platforms like Render
  // only set PORT, so that is the fallback. Using our own name avoids clashing with any
  // other tool that happens to set PORT on your laptop (e.g. for the website dev server).
  SERVER_PORT: z.coerce.number().int().min(1).max(65535).optional(),
  PORT: z.coerce.number().int().min(1).max(65535).default(2567),
  FAMILY_CODE: z
    .string({ error: 'FAMILY_CODE is missing. Copy .env.example to .env and set it.' })
    .min(6, 'FAMILY_CODE must be at least 6 characters.')
    .refine((code) => code !== 'change-me', 'FAMILY_CODE is still the placeholder "change-me".'),
  ADMIN_NICKNAMES: commaList,
  CLIENT_ORIGINS: commaList,
});

export interface Config {
  env: 'development' | 'production' | 'test';
  port: number;
  /** Stored already normalised, so comparisons ignore case/spaces/dashes. */
  familyCode: string;
  adminNicknames: string[];
  clientOrigins: string[];
}

/** Turn raw environment variables into a checked Config, or throw a readable error. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const result = EnvSchema.safeParse(env);
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new Error(`Server settings are invalid:\n${problems}`);
  }
  const parsed = result.data;
  return {
    env: parsed.NODE_ENV,
    port: parsed.SERVER_PORT ?? parsed.PORT,
    familyCode: normalizeFamilyCode(parsed.FAMILY_CODE),
    adminNicknames: parsed.ADMIN_NICKNAMES,
    clientOrigins: parsed.CLIENT_ORIGINS,
  };
}
