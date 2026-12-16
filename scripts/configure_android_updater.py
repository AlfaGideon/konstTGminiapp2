"""Install the native updater into the generated (untracked) Capacitor Android project."""
from pathlib import Path
import re
import shutil

root = Path(__file__).resolve().parent.parent
android = root / 'android/app/src/main'
source = root / 'native/android-updater/ru/sborka/constructor'
java = android / 'java/ru/sborka/constructor'
java.mkdir(parents=True, exist_ok=True)
for file in source.glob('*.java'):
    shutil.copy2(file, java / file.name)
manifest = android / 'AndroidManifest.xml'
text = manifest.read_text()
if 'android.permission.REQUEST_INSTALL_PACKAGES' not in text:
    text, count = re.subn(r'(<manifest\b[^>]*>)', r'\1\n    <uses-permission android:name="android.permission.REQUEST_INSTALL_PACKAGES" />', text, count=1)
    if count != 1:
        raise RuntimeError('Could not configure APK install permission')
if 'android.intent.action.INSTALL_PACKAGE' not in text:
    queries = '''
    <queries>
        <intent>
            <action android:name="android.intent.action.INSTALL_PACKAGE" />
            <data android:scheme="content" android:mimeType="application/vnd.android.package-archive" />
        </intent>
    </queries>
'''
    text = text.replace('<application', queries + '\n    <application', 1)
manifest.write_text(text)
