"""Manually rebuild licensed plant images. No farm data or runtime network access.

Requires Pillow. Review the generated manifest and contact sheet before shipping.
Only explicitly open photo licenses are accepted; source text is not copied.
"""
from html.parser import HTMLParser
from pathlib import Path
from urllib.request import Request, urlopen
from urllib.parse import urlsplit
import hashlib
import io
import json
import re
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
SPECIES = dict(zip(
    'tomato pepper lettuce carrot potato green-bean cucumber blueberry strawberry asparagus basil marigold apple pear peach plum sweet-cherry pecan sugar-maple'.split(),
    'solanum-lycopersicum capsicum-annuum lactuca-sativa daucus-carota-subsp-sativus solanum-tuberosum phaseolus-vulgaris cucumis-sativus vaccinium-corymbosum fragaria-x-ananassa asparagus-officinalis ocimum-basilicum tagetes-patula malus-domestica pyrus-communis prunus-persica prunus-domestica prunus-avium carya-illinoinensis acer-saccharum'.split()))

class Photos(HTMLParser):
    def __init__(self):
        super().__init__()
        self.images = []
    def handle_starttag(self, tag, attrs):
        value = dict(attrs)
        if tag == 'img' and value.get('data-license'):
            self.images.append(value)

def fetch(url):
    with urlopen(Request(url, headers={'User-Agent': 'HomesteadOS-PlantReference/1.0'}), timeout=30) as response:
        return response.read(20_000_000)

def main():
    output = ROOT / 'public' / 'plant-images'
    output.mkdir(parents=True, exist_ok=True)
    manifest = {}
    sheet = Image.new('RGB', (1000, 5 * 160), '#f5f3ed')
    draw = ImageDraw.Draw(sheet)
    for index, (plant_id, species) in enumerate(SPECIES.items()):
        page = f'https://plants.ces.ncsu.edu/plants/{species}/'
        parser = Photos()
        parser.feed(fetch(page).decode('utf-8'))
        for photo in parser.images:
            license_match = re.search(r'https?://creativecommons.org/(?:licenses/(?:by|by-sa)/[\d.]+|publicdomain/(?:zero|mark)/1.0)/', photo['data-license'])
            if not license_match or not photo.get('data-attrib'):
                continue
            try:
                picture = Image.open(io.BytesIO(fetch(photo['src']))).convert('RGB')
                picture.thumbnail((800, 600))
                target = output / f'{plant_id}.webp'
                picture.save(target, 'WEBP', quality=82)
            except Exception:
                continue
            manifest[plant_id] = {
                'src': f'./plant-images/{plant_id}.webp',
                'alt': photo.get('alt', plant_id),
                'caption': photo.get('data-caption', plant_id),
                'creator': photo['data-attrib'],
                'license': re.sub('<[^>]*>', '', photo['data-license']),
                'licenseUrl': license_match.group(),
                'sourceUrl': page,
                'originalUrl': urlsplit(photo['src'])._replace(query='', fragment='').geturl(),
                'accessedOn': '2026-09-09',
                'changes': 'Resized and converted to WebP; interface may crop the preview.',
                'sha256': hashlib.sha256(target.read_bytes()).hexdigest(),
                'representativeSpecies': species.replace('-', ' '),
            }
            picture.thumbnail((190, 130))
            x, y = (index % 5) * 200, (index // 5) * 160
            sheet.paste(picture, (x, y))
            draw.text((x + 4, y + 135), plant_id, fill='#173c28')
            print(f'{plant_id}: {manifest[plant_id]["license"]}', flush=True)
            break
        else:
            raise RuntimeError(f'No downloadable openly licensed photograph for {plant_id}')
    (ROOT / 'config/agriculture/plant-images.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n', encoding='utf-8', newline='\n')
    sheet.save(output / 'contact-sheet.webp')

if __name__ == '__main__':
    main()
