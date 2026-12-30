import {readFileSync as read,writeFileSync as write,existsSync,cpSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
process.chdir(fileURLToPath(new URL('.',import.meta.url)));
const target = process.argv[2];
assert.ok(['android','ios'].includes(target),'Expected android or ios');
const metadata = JSON.parse(read('../public/version.json'));
const config = JSON.parse(read('../capacitor.config.json'));
const {version,versionCode:build} = metadata;
assert.match(version,/^\d+\.\d+\.\d+$/);
assert.ok(Number.isSafeInteger(build) && build > 0 && build <= 2100000000);
assert.equal(build,metadata.ipaBuildNumber);
assert.equal(metadata.apkPackageId,config.android.packageId);
assert.equal(metadata.ipaBundleId,config.ios.bundleId);
assert.equal(config.android.versionCode,build);
assert.equal(config.android.versionName,version);
assert.equal(config.ios.version,version);
assert.equal(config.ios.buildNumber,String(build));
const appId = (target === 'ios' ? metadata.ipaBundleId : metadata.apkPackageId) + '.qa';
assert.match(appId,/^ir\.minadental\.(app|ios)\.qa$/);
assert.ok(!existsSync(target) && !existsSync('www'),'Use a clean build directory');
for (const file of ['index.html','manifest.webmanifest','sw.js']) assert.ok(read('../dist/'+file).length);
cpSync('../dist','www',{recursive:true});
write('capacitor.config.json',JSON.stringify({
  appId,appName:'مینادنتال آزمایشی',webDir:'www',
  server:{androidScheme:'https',cleartext:false},
  android:{allowMixedContent:false,webContentsDebuggingEnabled:false},
  ios:{allowsLinkPreview:false}
},null,2));
execFileSync('node_modules/.bin/cap',['add',target],{stdio:'inherit'});
function replace(path,pattern,expected,value) {
  const before=read(path,'utf8');
  assert.equal([...before.matchAll(pattern)].length,expected,path);
  write(path,before.replace(pattern,value));
}
if (target === 'android') {
  const gradle='android/app/build.gradle';
  replace(gradle,/versionCode 1\b/g,1,'versionCode '+build);
  replace(gradle,/versionName "1\.0"/g,1,'versionName "' + version + '"');
  replace('android/app/src/main/AndroidManifest.xml',/android:allowBackup="true"/g,1,
    'android:allowBackup="false" android:usesCleartextTraffic="false"');
} else {
  const project='ios/App/App.xcodeproj/project.pbxproj';
  replace(project,/CURRENT_PROJECT_VERSION = 1;/g,2,'CURRENT_PROJECT_VERSION = '+build+';');
  replace(project,/MARKETING_VERSION = 1\.0;/g,2,'MARKETING_VERSION = '+version+';');
}
const web = target==='ios'?'ios/App/App/public':'android/app/src/main/assets/public';
assert.deepEqual(read(web+'/index.html'),read('../dist/index.html'));
write('identity.json',JSON.stringify({target,appId,build,version,qa:true},null,2));
console.log('Prepared QA project',target,appId,build);
