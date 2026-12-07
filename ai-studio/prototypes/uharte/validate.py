from pathlib import Path
import subprocess
root=Path(__file__).parent
html=(root/'index.html').read_text()
assert '<title>UHARTE' in html
assert 'three@0.128.0' in html and './game.js' in html
assert 'SORGINKERIA' in html and 'HITZ EGIN' in html and 'SAIHESTU' in html and 'JAUZIA' in html
subprocess.run(['node','--check',str(root/'game.js')],check=True)
print('UHARTE static validation: PASS')
