'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const version=read('VERSION').trim();
test('npm package and lockfile versions match the application release',()=>{
 const packageJson=JSON.parse(read('package.json'));
 const packageLock=JSON.parse(read('package-lock.json'));
 assert.equal(packageJson.version,version,'test runtime package version follows the current app release');
 assert.equal(packageLock.version,version,'npm lockfile root version follows the current app release');
 assert.equal(packageLock.packages[''].version,version,'npm lockfile root package metadata matches package.json');
});

test('VERSION matches app and documentation',()=>{
 assert.match(version,/^\d+\.\d+\.\d+$/);
 assert.equal(read('index.html').match(/APP_VERSION\s*=\s*'([^']+)'/)[1],version);
 assert.match(read('README.md'),new RegExp('^# QuantTrend '+version.replace(/\./g,'\\.')+'\\s*$','m'));
});

test('local bridge and relay identify the same release',()=>{
 assert.match(read('quanttrend_bridge.py'),/VERSION = _read_version\(\)/);
 assert.ok(read('relay.php').includes('QuantTrend/'+version));
 assert.match(read('Dockerfile'),/VERSION backup\.html/);
});
