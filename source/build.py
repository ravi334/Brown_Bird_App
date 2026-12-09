import pathlib
r=pathlib.Path(__file__).parent; s=r/'src'
css=(s/'style.css').read_text()
js='\n'.join((s/f).read_text() for f in ['core.js','sales.js','design.js','delivery.js','money.js','calc.js'])
assert '</script' not in js
body=f'''<title>SunDesk Solar Operations</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap">
<style>
{css}</style>
<div id="app"><nav aria-label="Sections"><div class="logo"><i></i>SunDesk</div><button type="button" class="menu-btn">Menu</button><div class="links" id="links"></div></nav><div class="work"><main id="main"></main></div></div>
<dialog id="dlg"></dialog><div id="toast" role="status" hidden></div>
<script src="https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js"></script>
<script>
{js}</script>
'''
(r/'sundesk.html').write_text(body)
(r/'dist').mkdir(exist_ok=True)
(r/'dist'/'SunDesk.html').write_text('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><style>body{margin:0}[hidden]{display:none!important}</style></head><body>\n'+body+'</body></html>\n')
print(len(body))
