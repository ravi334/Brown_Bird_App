# SunDesk: Android and hosting

## Install the APK on a phone (testing)
1. Copy SunDesk.apk to the phone and open it.
2. Allow your file manager or browser to install unknown apps, then tap Install.

## Host the web app
Upload the CONTENTS of SunDesk-web.zip to any HTTPS static host (Netlify, Cloudflare Pages, GitHub Pages).
Netlify: unzip, then drag the folder onto https://app.netlify.com/drop and claim the site with a free account.
On an Android phone open the address in Chrome, then menu > Add to Home screen / Install app.

## Google Play (not yet built or tested)
1. Open the gradle-project folder in Android Studio and let it sync.
2. Decide the final package name (applicationId) BEFORE the first upload. It cannot change later.
3. Build > Generate Signed Bundle (AAB), using sundesk-release.jks, alias sundesk.
4. In Play Console add the listing, privacy policy and data safety form, run the closed test, then apply for production.
Increase versionCode for every new upload.

## Data, logins and roles
Without cloud setup each phone and browser keeps its own records. For shared data with logins, roles and organisations, see SETUP.md.

## Rebuild from source
In source/: python3 build.py, then python3 mobile/make_web.py <node_modules path>
(npm: @supabase/supabase-js@2.45.4 jspdf@2.5.1 @fontsource/ibm-plex-sans@5.1.0 @fontsource/ibm-plex-mono@5.1.0 @fontsource/barlow-semi-condensed@5.1.0; pip: pillow),
then mobile/build_apk.sh <keystore> <password-file>.
source/tests needs local PostgreSQL 16 and PostgREST 12; paths in the test scripts may need editing.
