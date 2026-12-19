"""Build an offline, attributed reference catalog from pinned public snapshots.

Run with --input-dir pointing to downloaded openplantdb.json, openfarm.json,
varieties.csv and their *-LICENSE files. No downloaded code is executed.
Unreviewed records never replace active agricultural scheduling authorities.
"""
import argparse
import csv
import hashlib
import io
import json
from pathlib import Path
import re
import tarfile
import uuid

ROOT = Path(__file__).resolve().parents[1]
VERSION = '2026.09.09.2'
SNAPSHOT_SHA256 = {
    'openplantdb': '2eb910fafa611f641eb7854b0daad37b3cabadeb9787ea2d17757ce6f975f88b',
    'openfarm': '203050c7a2be7ab1c4c165ee4edb42aaebcb13d183bd53540a2bf3482363caec',
    'varieties': '8f12d89729b3fb2bf14d2d702ce4247296423a2831c5fd8002162ad4e84ef770',
    'usda': '2a08310dfc2fd33dd441e935ed169ab680bcea367e7bb5fb6c11d450d0c0d0bf',
}
SOURCES = {
    'openplantdb': {'name': 'OpenPlantDB', 'url': 'https://github.com/cwfrazier1/openplantdb', 'version': 'dfd35eab267df771865cfc1609153cd69681a994', 'license': 'CC0-1.0', 'licenseUrl': 'https://creativecommons.org/publicdomain/zero/1.0/', 'status': 'Community/editorial ranges; not independently reviewed for this homestead.'},
    'openfarm': {'name': 'OpenFarm Crops Rescue', 'url': 'https://github.com/thefullnacho/openfarm-crops-rescue', 'version': '754cfd75da007c17a628eca812632f326dc7cf10', 'license': 'CC0-1.0', 'licenseUrl': 'https://creativecommons.org/publicdomain/zero/1.0/', 'status': 'Legacy community records; dates and claims may be incomplete.'},
    'varieties': {'name': 'Wind River Greens Plant Database', 'url': 'https://github.com/bripatch/plant-variety-database', 'version': '06c4ba1dab8dc3e65a4daf933da48da7dc1d1261', 'license': 'CC BY 4.0', 'licenseUrl': 'https://creativecommons.org/licenses/by/4.0/', 'status': 'Factual names and numeric ranges only; third-party seed-catalog prose and images excluded. Maturity basis unknown.'},
    'homestead-bootstrap': {'name': 'Homestead cultivated plant bootstrap', 'url': '', 'version': '0.1.0', 'license': 'Internal project data', 'licenseUrl': '', 'status': '192 existing staged concepts; regional and variety review required. Candidate sources are not verified evidence.'},
}

def interval(low, high):
    if isinstance(low, (int, float)) and isinstance(high, (int, float)) and 0 <= low <= high < 50000:
        return [low, high]
    return None

def numeric_range(value):
    match = re.fullmatch(r'\s*(\d+(?:\.\d+)?)(?:\s*[-–]\s*(\d+(?:\.\d+)?))?\s*', value or '')
    return interval(float(match[1]), float(match[2] or match[1])) if match else None

def record(source, key, name, scientific, category):
    return {'id': 'reference-plant:' + str(uuid.uuid5(uuid.NAMESPACE_URL, f'homestead-reference:{source}:{key}')), 'sourceId': source, 'sourceRecordId': key, 'name': name, 'scientificName': scientific or '', 'category': category or 'other', 'germinationDays': None, 'maturityDays': None, 'maturityBasis': 'unknown', 'plantingAnchor': None, 'plantingOffsetWeeks': None, 'sourceReferences': []}

def main():
    parser = argparse.ArgumentParser(); parser.add_argument('--input-dir', required=True); args = parser.parse_args()
    folder = Path(args.input_dir); rows = []
    for source, suffix in [('openplantdb', '.json'), ('openfarm', '.json'), ('varieties', '.csv')]:
        raw = (folder / (source + suffix)).read_bytes()
        if hashlib.sha256(raw).hexdigest() != SNAPSHOT_SHA256[source]:
            raise ValueError(f'The {source} snapshot differs from the pinned version; review and version the import first.')
        SOURCES[source]['sha256'] = hashlib.sha256(raw).hexdigest()
        if source == 'openplantdb':
            for p in json.loads(raw):
                for field in ['days_to_germination', 'days_to_maturity', 'germination_soil_temp_f', 'spacing_in']:
                    p[field] = p.get(field) or {'min': None, 'max': None}
                r = record(source, p['slug'], p['common_name'], p['scientific_name'], p['category'])
                r.update(germinationDays=interval(p['days_to_germination']['min'], p['days_to_germination']['max']), maturityDays=interval(p['days_to_maturity']['min'], p['days_to_maturity']['max']), maturityBasis=p['maturity_from'], germinationTemperatureF=interval(p['germination_soil_temp_f']['min'], p['germination_soil_temp_f']['max']), plantingAnchor=p['planting']['anchor'], plantingOffsetWeeks=[p['planting']['weeks_from_anchor']['min'], p['planting']['weeks_from_anchor']['max']], plantingNote=p['planting'].get('note', ''), growingNotes=p['directions'], season=p['season'], propagation=p['sow_method'], sun=p['sun'], water=p['water'], frostTolerance=p['frost_tolerance'], spacingIn=interval(p['spacing_in']['min'], p['spacing_in']['max']), sourceReferences=p.get('sources', []), sourceUrl=SOURCES[source]['url'] + '/blob/' + SOURCES[source]['version'] + '/data/plants.json')
                rows.append(r)
                for origin, target in [('height_in', 'heightIn'), ('spread_in', 'spreadIn'), ('usda_zones', 'hardinessZones')]:
                    value = p.get(origin) or {}; r[target] = interval(value.get('min'), value.get('max'))
                r['subcategory'] = p.get('subcategory', '')
        elif source == 'openfarm':
            for p in json.loads(raw):
                r = record(source, p['slug'], p['name'], p.get('binomialName'), 'legacy-crop')
                r.update(growingNotes=p.get('description', ''), propagation=p.get('sowingMethod', ''), sun=p.get('sun', ''), sourceUrl=p.get('source', {}).get('waybackUrl', SOURCES[source]['url']), sourceReferences=[f"Archived OpenFarm capture: {p.get('source', {}).get('captured', 'unknown')}"])
                for origin, target in [('heightCm', 'heightCm'), ('spreadCm', 'spreadCm'), ('rowSpacingCm', 'rowSpacingCm')]:
                    r[target] = interval(p.get(origin), p.get(origin))
                rows.append(r)
        else:
            for p in csv.DictReader(io.StringIO(raw.decode('utf-8'))):
                r = record(source, p['id'], p['name'], p['scientific_name'], p['category'])
                r.update(germinationDays=numeric_range(p['days_to_germination']), maturityDays=numeric_range(p['days_to_harvest']), sourceUrl=p['url'], sourceReferences=[p['source_database']], growingNotes='Cultivar record. Confirm the seed packet and maturity starting point before scheduling. Third-party descriptive text has not been imported.')
                r.update(heightText=p['plant_height'], spacingText=p['plant_spacing'], soilPh=numeric_range(p['soil_ph']))
                rows.append(r)
        license_text = (folder / (source + '-LICENSE')).read_text(encoding='utf-8')
        if ('CC0' not in license_text if source != 'varieties' else 'CC BY 4.0' not in license_text):
            raise ValueError(f'License verification failed for {source}')
        license_target = ROOT / 'config/agriculture/public-catalog-licenses' / (source + '.txt')
        license_target.parent.mkdir(parents=True, exist_ok=True); license_target.write_text(license_text, encoding='utf-8', newline='\n')
    base = ROOT / 'config/agriculture/catalog-packages/plant-catalog/0.1.0'
    manifest = json.loads((base / 'package-manifest.json').read_text(encoding='utf-8')); chunks = []
    for segment in manifest['segments']:
        path = base / segment['path']; raw = path.read_bytes() if segment['encoding'] == 'binary' else bytes(json.loads(path.read_text(encoding='utf-8'))['bytes'])
        assert hashlib.sha256(raw).hexdigest() == segment['sha256']; chunks.append(raw)
    raw = b''.join(chunks); assert hashlib.sha256(raw).hexdigest() == manifest['archiveSha256']
    SOURCES['homestead-bootstrap']['sha256'] = hashlib.sha256(raw).hexdigest()
    archive = tarfile.open(fileobj=io.BytesIO(raw), mode='r:xz')
    staged = json.load(archive.extractfile('homestead_os_plant_catalog_v0_1/data/plant_catalog.json'))
    for p in staged['records']:
        r = record('homestead-bootstrap', p['id'], p['names']['primary_common_name'], p['taxon']['scientific_name'], 'cover-crop' if any('cover' in x for x in p['categories']) else p['categories'][0])
        prop = p.get('propagation', {}); prod = p.get('production', {})
        r.update(germinationDays=interval(prop.get('germination_days_min'), prop.get('germination_days_max')), maturityDays=interval(prod.get('days_to_first_harvest_min'), prod.get('days_to_first_harvest_max')), growingNotes=p.get('notes', ''), season=p.get('lifecycle', ''), sourceReferences=['Homestead editorial bootstrap; external candidate evidence not yet imported.'])
        soil = p.get('soil', {}); spacing = p.get('spacing', {})
        r.update(soilPh=interval(soil.get('ph_min'), soil.get('ph_max')), hardeningDays=interval(prop.get('hardening_days_min'), prop.get('hardening_days_max')), seedStartLeadWeeks=interval(prop.get('seed_start_weeks_before_transplant_min'), prop.get('seed_start_weeks_before_transplant_max')), heightCm=interval(spacing.get('mature_height_cm'), spacing.get('mature_height_cm')), spreadCm=interval(spacing.get('mature_spread_cm'), spacing.get('mature_spread_cm')), rowSpacingCm=interval(spacing.get('row_spacing_cm'), spacing.get('row_spacing_cm')), pollination=prod.get('pollination', ''))
        rows.append(r)
    assert len({r['id'] for r in rows}) == len(rows)
    rows.sort(key=lambda p: (p['name'].casefold(), p['sourceId'], p['sourceRecordId']))
    for key, source in SOURCES.items():
        selected = [r for r in rows if r['sourceId'] == key]
        source.update(count=len(selected), germinationCount=sum(r['germinationDays'] is not None for r in selected), maturityCount=sum(r['maturityDays'] is not None for r in selected), frostOffsetCount=sum(r['plantingAnchor'] in ['first_frost', 'last_frost'] for r in selected), accessedOn='2026-09-09')
    raw = (folder / 'usda-checklist.csv').read_bytes()
    if hashlib.sha256(raw).hexdigest() != SNAPSHOT_SHA256['usda']:
        raise ValueError('USDA checklist changed; review and version the new snapshot before importing.')
    checklist = list(csv.DictReader(io.StringIO(raw.decode('utf-8-sig'))))
    taxa = {}; aliases = {}
    for p in checklist:
        symbol = p['Symbol']
        if p['Synonym Symbol']:
            aliases.setdefault(symbol, []).append(p['Scientific Name with Author'])
        else:
            taxa[symbol] = [str(uuid.uuid5(uuid.NAMESPACE_URL, f'homestead-usda:{symbol}')), symbol, p['Common Name'] or p['Scientific Name with Author'], p['Scientific Name with Author'], p['Family'], []]
    for symbol, names in aliases.items():
        if symbol in taxa: taxa[symbol][5] = sorted(set(names))
    taxonomy = sorted(taxa.values(), key=lambda p: p[2].casefold())
    (ROOT / 'config/agriculture/usda-plant-taxonomy.json').write_text(json.dumps(taxonomy, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8', newline='\n')
    SOURCES['usda'] = {'name': 'USDA NRCS PLANTS', 'url': 'https://plants.sc.egov.usda.gov/downloads', 'version': VERSION, 'license': 'Public plant data', 'licenseUrl': 'https://plants.sc.egov.usda.gov/DocumentLibrary/Pdf/PLANTS_Help_Document_2022.pdf', 'status': 'Taxonomy only. No germination, growth, harvest, or frost offsets in this checklist.', 'sha256': hashlib.sha256(raw).hexdigest(), 'count': len(taxonomy), 'checklistRows': len(checklist), 'synonymCount': sum(len(r[5]) for r in taxonomy), 'germinationCount': 0, 'maturityCount': 0, 'frostOffsetCount': 0, 'accessedOn': '2026-09-09'}
    out = ROOT / 'config/agriculture/public-plant-catalog.json'
    out.write_text(json.dumps(rows, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8', newline='\n')
    (ROOT / 'config/agriculture/public-plant-sources.json').write_text(json.dumps({'version': VERSION, 'recordCount': len(rows), 'coverCropCount': sum(r['category'] == 'cover-crop' for r in rows), 'sources': SOURCES}, ensure_ascii=False, indent=2) + '\n', encoding='utf-8', newline='\n')
    print(f'{len(rows)} source records; {sum(r["category"] == "cover-crop" for r in rows)} cover-crop records; {out.stat().st_size} bytes')
    print(json.dumps(SOURCES, indent=2))

if __name__ == '__main__': main()
