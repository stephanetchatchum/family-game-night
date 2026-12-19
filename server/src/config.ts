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

/** An optional setting where an empty value ("NAME=" in .env) means "not set". */
const optionalNonEmpty = <T extends z.ZodTypeAny>(schema: T) =>
  z.preprocess((value) => (value === '' ? undefined : value), schema.optional());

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
  // Who gets the testing tools (test bots, practice chase). They must also be an admin.
  TESTER_NICKNAMES: commaList,
  // Admin nicknames are reserved: signing up as one also needs this code, so a cousin
  // can't grab "Stephane" first and become admin. If unset, nobody can claim them.
  ADMIN_SETUP_CODE: optionalNonEmpty(
    z.string().min(8, 'ADMIN_SETUP_CODE must be at least 8 characters.'),
  ),
  CLIENT_ORIGINS: commaList,
  // Production: Neon's connection string. Unset locally: we use PGlite, saved in DATA_DIR.
  DATABASE_URL: optionalNonEmpty(z.string().url('DATABASE_URL must be a postgres:// address.')),
  DATA_DIR: z.string().default('.data/pglite'),
  // How many proxies sit in front of the server (Render has 1). Needed to see each
  // cousin's real IP address for login rate limits. Use 0 if there's no proxy.
  TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(1),
  // Voice chat (LiveKit Cloud). All three are needed; without them voice is switched off.
  LIVEKIT_URL: optionalNonEmpty(
    z
      .string()
      .regex(/^wss?:\/\//, 'LIVEKIT_URL must start with wss:// (e.g. wss://xyz.livekit.cloud).'),
  ),
  LIVEKIT_API_KEY: optionalNonEmpty(z.string()),
  LIVEKIT_API_SECRET: optionalNonEmpty(z.string()),
});

export interface Config {
  env: 'development' | 'production' | 'test';
  port: number;
  /** Stored already normalised, so comparisons ignore case/spaces/dashes. */
  familyCode: string;
  /** The family code exactly as written in the settings (shown to admins). */
  familyCodeDisplay: string;
  adminNicknames: string[];
  /** Admins who also get the testing tools. */
  testerNicknames: string[];
  adminSetupCode: string | null;
  clientOrigins: string[];
  databaseUrl: string | null;
  /** PGlite folder, or null to keep the database in memory (tests). */
  dataDir: string | null;
  trustProxy: number;
  /** Null when voice isn't configured. */
  livekit: { url: string; apiKey: string; apiSecret: string } | null;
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
    familyCodeDisplay: parsed.FAMILY_CODE.trim(),
    adminNicknames: parsed.ADMIN_NICKNAMES,
    testerNicknames: parsed.TESTER_NICKNAMES.length ? parsed.TESTER_NICKNAMES : ['Stephane'],
    adminSetupCode: parsed.ADMIN_SETUP_CODE ?? null,
    clientOrigins: parsed.CLIENT_ORIGINS,
    databaseUrl: parsed.DATABASE_URL ?? null,
    dataDir: parsed.NODE_ENV === 'test' ? null : parsed.DATA_DIR,
    trustProxy: parsed.TRUST_PROXY,
    livekit:
      parsed.LIVEKIT_URL && parsed.LIVEKIT_API_KEY && parsed.LIVEKIT_API_SECRET
        ? {
            url: parsed.LIVEKIT_URL,
            apiKey: parsed.LIVEKIT_API_KEY,
            apiSecret: parsed.LIVEKIT_API_SECRET,
          }
        : null,
  };
}
