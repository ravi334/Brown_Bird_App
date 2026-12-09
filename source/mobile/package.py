"""Builds the release zips. Run after build.py, make_web.py and build_apk.sh."""
import pathlib, re, shutil, zipfile
M = pathlib.Path(__file__).parent; R = M.parent; G = M/'gradle-project'; O = M/'release'
app = G/'app/src/main'
for sub, src in (('java', M/'android/java'), ('res', M/'android/res'), ('assets', M/'web')):
    shutil.rmtree(app/sub, ignore_errors=True); shutil.copytree(src, app/sub)
x = (M/'android/AndroidManifest.xml').read_text()
x = re.sub(r'\s+(package|android:versionCode|android:versionName)="[^"]*"', '', x)
x = re.sub(r'\s*<uses-sdk[^>]*/>', '', x)
x = x.replace('<application', '<application android:enableOnBackInvokedCallback="false"', 1)
(app/'AndroidManifest.xml').write_text(x)
g = (G/'app/build.gradle').read_text()
g = re.sub(r'versionCode \d+', 'versionCode 5', g); g = re.sub(r"versionName '[^']*'", "versionName '2.2'", g)
(G/'app/build.gradle').write_text(g)
for n in ('SunDesk.apk', 'SunDesk-fresh.apk'): shutil.copy(M/'out'/n, O/n)
def add(z, base, prefix=''):
    for f in sorted(base.rglob('*')):
        if f.is_file() and '__pycache__' not in f.parts: z.write(f, prefix + f.relative_to(base).as_posix())
with zipfile.ZipFile(O/'SunDesk-web.zip', 'w', zipfile.ZIP_DEFLATED) as z: add(z, M/'web')
with zipfile.ZipFile(O/'SunDesk-project.zip', 'w', zipfile.ZIP_DEFLATED) as z:
    z.write(R/'SETUP.md', 'SETUP.md'); z.write(R/'README.md', 'README.md'); add(z, R/'cloud', 'cloud/'); add(z, G, 'gradle-project/')
    add(z, R/'src', 'source/src/'); z.write(R/'build.py', 'source/build.py'); add(z, R/'cloud', 'source/cloud/'); add(z, R/'tests', 'source/tests/')
    for n in ('make_web.py', 'build_apk.sh', 'package.py'): z.write(M/n, 'source/mobile/' + n)
    add(z, M/'android', 'source/mobile/android/')
