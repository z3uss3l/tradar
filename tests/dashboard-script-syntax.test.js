'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const html=fs.readFileSync('index.html','utf8');
test('Alle Inline-JavaScript-Blöcke im Dashboard sind syntaktisch gültig',()=>{
 const scripts=[...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
 assert.ok(scripts.length>0,'Keine Script-Blöcke gefunden');
 let checked=0;
 for(let i=0;i<scripts.length;i++){
  const attrs=scripts[i][1],source=scripts[i][2];
  if(/\bsrc\s*=/.test(attrs)||/application\/(?:ld\+)?json/i.test(attrs)||!source.trim())continue;
  assert.doesNotThrow(()=>new vm.Script(source,{filename:'index.html:inline-script-'+(i+1)}),'Inline-Script '+(i+1)+' muss parsebar sein');
  checked++;
 }
 assert.ok(checked>=10,'Unerwartet wenige Inline-Scripts geprüft: '+checked);
});
test('Asset-Wirkungsmatrix begrenzt PHP-Last und verwendet ein eigenes Timeout',()=>{
 assert.match(html,/const matrixChunkSize=40,matrixChunks=Math\.ceil\(items\.length\/matrixChunkSize\)/);
 assert.match(html,/items\.slice\(i,i\+matrixChunkSize\),as_of_publication:true\},epoch,60000\)/);
 assert.match(html,/eventApi\(action,payload,epoch=networkEpoch,timeoutMs=30000\)/);
 assert.match(html,/trackNetworkController\(timeoutMs\)/);
});
test('Lokale JavaScript-Assets des Dashboards sind im Container vorhanden',()=>{
 const docker=fs.readFileSync('Dockerfile','utf8');
 const refs=[...html.matchAll(/<script\b[^>]*src=["']([^"']+)["'][^>]*>/gi)].map(x=>x[1]).filter(x=>x.startsWith('./')).map(x=>x.slice(2));
 for(const path of refs){
  assert.ok(fs.existsSync(path),'Dashboard referenziert fehlendes Asset: '+path);
  assert.ok(docker.includes(path),'Container muss '+path+' ausliefern');
 }
});
