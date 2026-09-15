// Test-only: the harness stops its isolated service before staging restart state.
import { resolve, relative } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
const path = resolve(process.argv[2] ?? '');
const scoped = relative(process.cwd(), path).replaceAll('\\', '/');
if (!/^artifacts\/recovery-transfer-[a-f0-9]{32}\/Source Data\/homestead\.db$/.test(scoped)) throw new Error('An isolated recovery fixture database is required.');
const db = new DatabaseSync(path);
try {
  if (db.prepare("SELECT COUNT(*) AS count FROM users WHERE username='acceptance_owner'").get().count !== 1 || !db.prepare("SELECT 1 FROM data_records WHERE json_extract(payload_json,'$.id')='acceptance-fence'").get()) throw new Error('Synthetic fixture identity is missing.');
  const row = db.prepare("SELECT id FROM restore_runs WHERE status='complete' AND safety_backup_path IS NOT NULL ORDER BY created_at DESC LIMIT 1").get();
  if (!row) throw new Error('A completed restore with a verified safety backup is required.');
  db.prepare("UPDATE restore_runs SET status='applying',report_json=NULL,completed_at=NULL WHERE id=?").run(row.id);
} finally { db.close(); }
