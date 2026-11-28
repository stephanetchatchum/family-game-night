/**
 * The family code. It starts as FAMILY_CODE from the settings (.env / Render), and
 * an admin can change it from the admin page, which saves it in the database.
 * The saved one wins from then on, so changing it doesn't need a redeploy.
 */
import { normalizeFamilyCode } from '@fgn/shared';
import { secretsMatch } from '../accounts/secrets.js';
import type { Queryable } from '../db/db.js';

const KEY = 'family_code';

export class FamilyCode {
  private cached: { normalized: string; display: string } | null = null;

  constructor(
    private readonly db: Queryable,
    private readonly fromSettings: string,
  ) {}

  /** The current code, as the admins typed it. */
  async current(): Promise<string> {
    return (await this.load()).display;
  }

  /** Does what a cousin typed match? Forgives case, spaces and dash style. */
  async matches(typed: string): Promise<boolean> {
    return secretsMatch(normalizeFamilyCode(typed), (await this.load()).normalized);
  }

  async change(newCode: string): Promise<void> {
    const display = newCode.trim();
    await this.db.query(
      `INSERT INTO settings (key, value, updated_at) VALUES ($1, $2, now())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
      [KEY, display],
    );
    this.cached = { normalized: normalizeFamilyCode(display), display };
  }

  private async load() {
    if (!this.cached) {
      const { rows } = await this.db.query<{ value: string }>(
        'SELECT value FROM settings WHERE key = $1',
        [KEY],
      );
      const display = rows[0]?.value ?? this.fromSettings;
      this.cached = { normalized: normalizeFamilyCode(display), display };
    }
    return this.cached;
  }
}
