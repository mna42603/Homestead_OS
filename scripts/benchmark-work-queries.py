"""Read-only work-query evidence on an explicitly isolated synthetic scale farm."""
import argparse
import json
import sqlite3
import shutil
import time
import uuid
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument('--profile', choices=['smoke', '100k', '1m', 'large', 'stress'], default='100k')
parser.add_argument('--candidate-index', action='store_true', help='Measure a task index on a disposable copy only')
args = parser.parse_args()
repo = Path(__file__).resolve().parent.parent
config = json.loads((repo / f'artifacts/current-scale-{args.profile}.json').read_text(encoding='utf-8-sig'))
root = Path(config['run']).resolve()
assert root.parent == repo / 'artifacts' and root.name.startswith('scale-')
fixture = json.loads((root / 'fixture.json').read_text(encoding='utf-8-sig'))
assert fixture['syntheticOnly'] is True and fixture['profile'] == args.profile
db = sqlite3.connect('file:' + (root / 'Data/homestead.db').as_posix() + '?mode=ro', uri=True)
farm = db.execute('SELECT farm_context_id FROM data_records LIMIT 1').fetchone()[0]
current = "COALESCE(json_extract(payload_json, '$.archived'), 0) = 0 AND COALESCE(json_extract(payload_json, '$.status'), CASE WHEN json_extract(payload_json, '$.done') = 1 THEN 'completed' ELSE 'open' END) NOT IN ('completed', 'cancelled', 'archived')"
calendar = "COALESCE(json_extract(payload_json, '$.archived'), 0) = 0 AND json_extract(payload_json, '$.startDate') <= ? AND (COALESCE(json_extract(payload_json, '$.recurrence'), 'none') <> 'none' OR MAX(COALESCE(json_extract(payload_json, '$.startDate'), ''), COALESCE(json_extract(payload_json, '$.endDate'), '')) >= ?)"
calendar_tasks = "COALESCE(json_extract(payload_json, '$.archived'), 0) = 0 AND ((json_extract(payload_json, '$.dueDate') >= ? AND json_extract(payload_json, '$.dueDate') <= ?) OR (json_extract(payload_json, '$.dueDate') < ? AND " + current + "))"
search = "lower(payload_json) LIKE lower(?) ESCAPE '\\'"
report = {'profile': args.profile, 'mode': 'read-only SQLite, five warm samples; not browser UAT', 'queries': {}}
for owner, clause, params in [('tasks', current, []), ('calendar', calendar, ['2026-09-25', '2026-09-19']), ('calendarTasks', calendar_tasks, ['2026-09-19', '2026-09-25', '2026-09-19']), ('taskSearch', search, ['%synthetic%'])]:
    owner_name = 'tasks' if owner in ('tasks', 'calendarTasks', 'taskSearch') else owner
    base = "FROM data_records WHERE farm_context_id = ? AND owner = ? AND status = 'active'"
    sql = 'SELECT id, payload_json ' + base + ' AND ' + clause + ' AND id > ? ORDER BY id LIMIT 100'
    values = [farm, owner_name, *params, '']
    samples = []
    for _ in range(5):
        start = time.perf_counter()
        rows = db.execute(sql, values).fetchall()
        samples.append(round((time.perf_counter() - start) * 1000, 3))
    report['queries'][owner] = {
        'ownerRecords': db.execute('SELECT COUNT(*) ' + base, [farm, owner_name]).fetchone()[0],
        'matchingRecords': db.execute('SELECT COUNT(*) ' + base + ' AND ' + clause, [farm, owner_name, *params]).fetchone()[0],
        'firstPageRecords': len(rows),
        'firstPagePayloadBytes': sum(len(row[1].encode('utf-8')) for row in rows),
        'samplesMs': samples,
        'plan': db.execute('EXPLAIN QUERY PLAN ' + sql, values).fetchall(),
    }
if args.candidate_index:
    candidate_path = repo / 'artifacts' / f'work-query-candidate-{uuid.uuid4().hex}.db'
    assert shutil.disk_usage(repo).free > (root / 'Data/homestead.db').stat().st_size * 2 + 1024**3
    copy = sqlite3.connect(str(candidate_path))
    db.backup(copy)
    copy.execute("CREATE INDEX IF NOT EXISTS data_records_current_tasks_page_idx ON data_records(farm_context_id, owner, status, id) WHERE owner = 'tasks' AND status = 'active' AND " + current)
    copy.commit()
    sql = "SELECT id, payload_json FROM data_records WHERE farm_context_id = ? AND owner = ? AND status = 'active' AND " + current + " AND id > ? ORDER BY id LIMIT 100"
    values = [farm, 'tasks', '']
    samples = []
    for _ in range(5):
        start = time.perf_counter()
        rows = copy.execute(sql, values).fetchall()
        samples.append(round((time.perf_counter() - start) * 1000, 3))
    assert rows == db.execute(sql, values).fetchall()
    report['candidateTaskIndex'] = {'samplesMs': samples, 'sameRows': True, 'plan': copy.execute('EXPLAIN QUERY PLAN ' + sql, values).fetchall()}
    copy.execute("CREATE INDEX IF NOT EXISTS data_records_calendar_window_page_idx ON data_records(farm_context_id, owner, status, id, json_extract(payload_json, '$.startDate'), COALESCE(json_extract(payload_json, '$.recurrence'), 'none'), MAX(COALESCE(json_extract(payload_json, '$.startDate'), ''), COALESCE(json_extract(payload_json, '$.endDate'), ''))) WHERE owner = 'calendar' AND status = 'active' AND COALESCE(json_extract(payload_json, '$.archived'), 0) = 0")
    copy.commit()
    sql = "SELECT id, payload_json FROM data_records WHERE farm_context_id = ? AND owner = ? AND status = 'active' AND " + calendar + " AND id > ? ORDER BY id LIMIT 100"
    report['candidateCalendarIndex'] = []
    populated_date = db.execute("SELECT MAX(json_extract(payload_json, '$.startDate')) FROM data_records WHERE farm_context_id = ? AND owner = 'calendar' AND status = 'active'", [farm]).fetchone()[0]
    for through, start_date in [('2026-09-25', '2026-09-19'), (populated_date, populated_date)]:
        values = [farm, 'calendar', through, start_date, '']
        samples = []
        for _ in range(5):
            start = time.perf_counter()
            rows = copy.execute(sql, values).fetchall()
            samples.append(round((time.perf_counter() - start) * 1000, 3))
        baseline = []
        for _ in range(5):
            start = time.perf_counter()
            prior_rows = db.execute(sql, values).fetchall()
            baseline.append(round((time.perf_counter() - start) * 1000, 3))
        assert rows == prior_rows
        if through == populated_date:
            assert rows, 'The populated Calendar benchmark must contain events'
        report['candidateCalendarIndex'].append({'from': start_date, 'through': through, 'rows': len(rows), 'beforeMs': baseline, 'samplesMs': samples, 'sameRows': True, 'plan': copy.execute('EXPLAIN QUERY PLAN ' + sql, values).fetchall()})
    copy.close()
    candidate_path.unlink()
db.close()
(root / 'work-query-baseline.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
print(json.dumps(report))
