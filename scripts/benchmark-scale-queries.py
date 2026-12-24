"""Benchmark an isolated scale database copy; never modifies a running farm."""
import argparse, json, sqlite3, time, uuid
from pathlib import Path
repo=Path(__file__).resolve().parent.parent
parser=argparse.ArgumentParser()
parser.add_argument('--profile',choices=['smoke','100k','1m','large','stress'],default='100k')
profile=parser.parse_args().profile
config=json.loads((repo/f'artifacts/current-scale-{profile}.json').read_text(encoding='utf-8-sig'))
run=Path(config['run']).resolve()
assert run.parent==repo/'artifacts' and run.name.startswith('scale-')
source=run/'Data/homestead.db'
destination=repo/'artifacts'/('query-benchmark-'+uuid.uuid4().hex+'.db')
a=sqlite3.connect('file:'+source.as_posix()+'?mode=ro',uri=True)
b=sqlite3.connect(destination);a.backup(b);a.close()
# Only the disposable copy loses indexes to reproduce the prior query plan.
b.executescript('DROP INDEX IF EXISTS data_records_owner_page_idx; DROP INDEX IF EXISTS data_records_type_page_idx;')
farm=b.execute('select farm_context_id from data_records limit 1').fetchone()[0]
old='SELECT * FROM data_records WHERE farm_context_id=? AND (? IS NULL OR owner=?) AND (? IS NULL OR record_type=?) AND status=? AND id>? ORDER BY id LIMIT ?'
new='SELECT * FROM data_records WHERE farm_context_id=? AND owner=? AND status=? AND id>? ORDER BY id LIMIT ?'
def measure(sql,args):
 times=[]
 for _ in range(5):
  start=time.perf_counter();rows=b.execute(sql,args).fetchall();times.append(round((time.perf_counter()-start)*1000,3))
 return {'plan':b.execute('EXPLAIN QUERY PLAN '+sql,args).fetchall(),'rows':len(rows),'samplesMs':times}
oldargs=(farm,'garden','garden',None,None,'active','',500)
report={'profile':profile,'databaseRecords':b.execute('select count(*) from data_records').fetchone()[0],'before':measure(old,oldargs)}
b.executescript((repo/'migrations/0017_record_pagination.sql').read_text(encoding='utf-8-sig'))
report['after']=measure(new,(farm,'garden','active','',500))
assert [r[0] for r in b.execute(old,oldargs)]==[r[0] for r in b.execute(new,(farm,'garden','active','',500))]
report['sameRecordIds']=True
b.close()
(repo/f'artifacts/scale-query-benchmark-{profile}.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
print(json.dumps(report))
