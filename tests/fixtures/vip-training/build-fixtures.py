"""Build anonymous editor fixtures from retained public exercise contracts, never client data."""
from pathlib import Path
import json,gzip,uuid,hashlib
ROOT=Path(__file__).resolve().parents[4]
MOBILE=ROOT/'elite_pocket_pt_frontend'
FL=MOBILE/'test/fixtures/functional_longevity_v4_coaching_implementation_20261107/monostructural_production_pin_fix_20261115/package/data/executable_payload.json'
FAT=MOBILE/'test/fixtures/fat_loss_v2/generated_contracts.json.gz'
OWNER='00000000-0000-4000-8000-000000000003'
PROFILE='00000000-0000-4000-8000-000000000005'
ENROLL='00000000-0000-4000-8000-000000000006'
def uid(key): return str(uuid.uuid5(uuid.NAMESPACE_DNS,'vip-synthetic-'+key))
def snapshot(kind):
 return dict(profile=dict(id=PROFILE,program_type=kind,total_weeks=12,days_per_week=6,difficulty='advanced',goal='performance'),enrollment=dict(workout_generator_profile_id=PROFILE,program_name='Synthetic '+kind,start_date='2026-11-01',training_days=['mon','tue','wed','thu','fri','sat']),exercises=[],conditioning=[],version='a'*32,editable=False,manual=False,reason='This specialised programme is read-only. Its versioned prescription contract must be supported explicitly.',locked=[dict(week_number=1,session_number=s,reason='Workout activity is already recorded') for s in range(1,7)])
def library(p):
 return dict(id=p['exercise_id'],name=p['exercise_name'],display_name=None,load_prescription_type='bodyweight',exercise_family=None,movement_pattern=None,bilateral_unilateral=None,instructions=p.get('instructions'),video_url=None,thumbnail_url=None)
def row(kind,s,b,rx,exercise=True):
 w=s.get('week',s.get('week_number'));d=s.get('session',s.get('session_number'))
 r=dict(id=uid(f'{kind}-{w}-{d}-{b[0]}-{b[1]}'),workout_generator_profile_id=PROFILE,user_email='avery@example.test',program_type=kind,week_number=w,session_number=d,phase_name=s.get('phase',s.get('phase_name')),session_goal=s['session_goal'],block_order=b[0],exercise_order=b[1],block_type=b[2],block_name=b[3],prescription_json=rx,resolved=rx)
 if exercise:r.update(exercise_id=rx['exercise_id'],exercise_name=rx['exercise_name'],load_prescription_type='warmup' if b[2]=='warmup' else 'rpe_only',library=library(rx))
 else:r.update(piece_name='Conditioning',format_type=rx['format'],load_prescription_type='conditioning_piece')
 return r
fl=snapshot('functional_longevity')
source=json.loads(FL.read_text())
for s in source['sessions']:
 if (s['level'],s['total_weeks'],s['days_per_week'])!=('advanced',12,6):continue
 writer=dict(writer_version=4,working_contract_version=2,conditioning_contract_version=2,prescription_schema_version=2,owner_id=OWNER,profile_id=PROFILE,enrollment_id=ENROLL,application_contract='fl_application_v1',ruleset_id=uid('ruleset'),ruleset_version=1)
 meta={k:s[k] for k in ['week','session','phase','session_goal','admission_requirements']}
 for p in s['preparation']:
  rx={**p,'_fl_writer':writer,'_fl_session':meta}; fl['exercises'].append(row('functional_longevity',s,(1,p['movement_order'],'warmup','Preparation'),rx))
 for p in s['working']:
  rx={**p,'_fl_writer':writer,'_fl_session':meta};fl['exercises'].append(row('functional_longevity',s,(p['block_order'],p['exercise_order'],p['block_type'],p['slot_key']),rx))
 c=s.get('conditioning')
 if c:
  rx={**c['prescription'],'_fl_writer':writer,'_fl_session':meta}; fl['conditioning'].append(row('functional_longevity',s,(c['block_order'],1,'conditioning','Conditioning'),rx,False))
fat=snapshot('fat_loss'); all_fat=json.load(gzip.open(FAT,'rt'))
f=next(f for f in all_fat if f['configuration']=='advanced_6d_12w')
for s in f['contract']['sessions']:
 for b in s['blocks']:
  if b['block_type']=='conditioning':fat['conditioning'].append(row('fat_loss',s,(b['block_order'],1,b['block_type'],'Conditioning'),b['prescription'],False))
  else:
   for p in b['exercises']:fat['exercises'].append(row('fat_loss',s,(b['block_order'],p['exercise_order'],b['block_type'],b['block_type'].title()),p))
formats={}
for f in all_fat:
 for s in f['contract']['sessions']:
  for b in s['blocks']:
   if b['block_type']=='conditioning':formats.setdefault(b['prescription']['format'],row('fat_loss',s,(b['block_order'],1,'conditioning','Conditioning'),b['prescription'],False))
data=dict(fl=fl,fat=fat,fat_formats=list(formats.values()),sources={str(p.relative_to(MOBILE)):hashlib.sha256(p.read_bytes()).hexdigest() for p in [FL,FAT]})
p=Path(__file__).with_name('typed-programmes.json.gz')
with p.open('wb') as stream:
 with gzip.GzipFile(filename='',mode='wb',fileobj=stream,mtime=0) as out:out.write(json.dumps(data,separators=(',',':')).encode())
print('Synthetic fixtures:',len(fl['exercises']),len(fl['conditioning']),len(fat['exercises']),len(formats),'formats;',p.stat().st_size,'gzip bytes')
