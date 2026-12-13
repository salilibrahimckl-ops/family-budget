# Applied in CI after `npx cap add android`: icons, splash, permissions, version, native code.
import os, re, shutil, sys, glob
run = int(sys.argv[1]) if len(sys.argv) > 1 else 1
res = 'android/app/src/main/res'
for d in glob.glob('assets/android/*'):
    dst = os.path.join(res, os.path.basename(d)); os.makedirs(dst, exist_ok=True)
    for f in os.listdir(d): shutil.copy(os.path.join(d, f), os.path.join(dst, f))
for d in glob.glob(res + '/drawable*'):
    if os.path.exists(d + '/splash.png'): shutil.copy('assets/android/drawable/splash.png', d + '/splash.png')
bg = res + '/values/ic_launcher_background.xml'
open(bg, 'w').write('<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#B05CC8</color>\n</resources>\n')
m = 'android/app/src/main/AndroidManifest.xml'; s = open(m).read()
for p in ['android.permission.RECORD_AUDIO', 'android.permission.MODIFY_AUDIO_SETTINGS', 'android.permission.VIBRATE', 'android.permission.REQUEST_INSTALL_PACKAGES']:
    if p not in s: s = s.replace('</manifest>', f'    <uses-permission android:name="{p}" />\n</manifest>')
s = s.replace('android:name=".MainActivity"', 'android:name=".MainActivity"\n            android:screenOrientation="portrait"', 1) if 'screenOrientation' not in s else s
open(m, 'w').write(s)
vg = 'android/variables.gradle'
if os.path.exists(vg):
    v = open(vg).read(); v = re.sub(r'minSdkVersion = \d+', 'minSdkVersion = 24', v); open(vg, 'w').write(v)
g = 'android/app/build.gradle'; t = open(g).read()
t = re.sub(r'versionCode \d+', f'versionCode {100 + run}', t); t = re.sub(r'versionName "[^"]*"', f'versionName "1.0.{run}"', t)
open(g, 'w').write(t)
jd = 'android/app/src/main/java/com/salil/kalikkalam'
os.makedirs(jd, exist_ok=True)
for jf in ['ApkInstallerPlugin.java', 'MainActivity.java']: shutil.copy('native/' + jf, os.path.join(jd, jf))
fp = res + '/xml/file_paths.xml'
if os.path.exists(fp):
    x = open(fp).read()
    if '<cache-path' not in x: x = x.replace('</paths>', '    <cache-path name="cache" path="." />\n</paths>'); open(fp, 'w').write(x)
print('patched android, versionCode', 100 + run)
