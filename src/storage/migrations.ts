import { SCHEMA_VERSION } from '../shared/constants';
import { t } from '../shared/i18n';
import { getMeta, setMeta } from './repositories';

/**
 * Forward-only storage migrations. Each migration takes the store from version
 * N to N+1. On failure we preserve data and report so the caller can pause jobs
 * and offer a local export (spec 6.10). Version 1 is the initial schema, so the
 * table is currently empty but the machinery is ready for future changes.
 */

type Migration = () => Promise<void>;

const MIGRATIONS: Record<number, Migration> = {
  // 1: () => migrateV1toV2(),
};

export interface MigrationOutcome {
  ok: boolean;
  from: number;
  to: number;
  error?: string;
}

export async function runMigrations(): Promise<MigrationOutcome> {
  const meta = await getMeta();
  const from = meta.schemaVersion ?? SCHEMA_VERSION;

  if (from === SCHEMA_VERSION) {
    return { ok: true, from, to: SCHEMA_VERSION };
  }
  if (from > SCHEMA_VERSION) {
    // Downgrade: refuse to touch data written by a newer version.
    return {
      ok: false,
      from,
      to: SCHEMA_VERSION,
      error: t('migrationNewerVersion'),
    };
  }

  try {
    for (let v = from; v < SCHEMA_VERSION; v++) {
      const migrate = MIGRATIONS[v];
      if (migrate) await migrate();
    }
    await setMeta({ ...meta, schemaVersion: SCHEMA_VERSION, lastMigratedAt: Date.now() });
    return { ok: true, from, to: SCHEMA_VERSION };
  } catch (e) {
    return { ok: false, from, to: SCHEMA_VERSION, error: (e as Error).message };
  }
}
