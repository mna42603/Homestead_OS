"""Bundle the reviewed, fictional-record deck as a same-origin app resource."""
from pathlib import Path
import re
repo=Path(__file__).resolve().parent.parent
source=repo/'artifacts/monday-customer-presentation/output/Homestead-OS-Customer-Presentation.html'
text=source.read_text(encoding='utf-8')
text=re.sub(r'http://127\.0\.0\.1:\d+/#', '/#', text)
text=text.replace('Open this in the demo', 'Open in Homestead OS')
text=text.replace('target="homestead-demo"', 'target="homestead-app" rel="noopener"')
# Screenshots remain explicitly fictional; live links now refer to this installation.
text=text.replace('Links use host loopback; sign in before presenting.', 'Live links open this installation. Use sample records for demonstrations.')
text=text.replace('The default loopback address works on the host only.', 'The default host-only address works on the host only.')
assert 'http://127.0.0.1:' not in text
assert 'private-login' not in text
destination=repo/'public/presentation/index.html'
destination.parent.mkdir(parents=True,exist_ok=True)
destination.write_text(text,encoding='utf-8')
print('Bundled reviewed presentation with same-origin app links.')
