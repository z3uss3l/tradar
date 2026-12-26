'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const version=read('VERSION').trim();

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
