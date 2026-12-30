'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const applyStart=html.indexOf('function applySettings()');
const applyEnd=html.indexOf('\nfunction bind()',applyStart);
const saveStart=html.indexOf('function settingsSave()');
const saveEnd=html.indexOf('\nfunction validateTrainingEngineSource',saveStart);
assert.ok(applyStart>=0&&applyEnd>applyStart,'applySettings has a stable boundary');
assert.ok(saveStart>=0&&saveEnd>saveStart,'settingsSave has a stable boundary');
const applySource=html.slice(applyStart,applyEnd);
const saveSource=html.slice(saveStart,saveEnd);
const elements=new Map();
const get=id=>{
 if(!elements.has(id))elements.set(id,{id,value:'0.5',checked:false,tagName:'INPUT',defaultValue:'0.5',defaultChecked:false,options:[]});
 return elements.get(id);
};
const context={state:{asset:'SPY',settings:{alphaKey:'persisted-alpha-key',twelveKey:'persisted-twelve-key'}},$:get,save:()=>{}};
vm.createContext(context);
vm.runInContext(applySource+'\n'+saveSource+'\nthis.applySettings=applySettings;this.settingsSave=settingsSave;',context);

context.applySettings();
assert.equal(get('alphaKey').value,'persisted-alpha-key','saved Alpha Vantage key is restored into its password input');
assert.equal(get('twelveKey').value,'persisted-twelve-key','saved Twelve Data key is restored into its password input');

get('alphaKey').value='updated-alpha-key';
get('twelveKey').value='updated-twelve-key';
get('apiKey').value='temporary-generic-key';
context.settingsSave();
assert.equal(context.state.settings.alphaKey,'updated-alpha-key','Alpha Vantage key is included in durable local settings');
assert.equal(context.state.settings.twelveKey,'updated-twelve-key','Twelve Data key is included in durable local settings');
assert.equal(Object.hasOwn(context.state.settings,'apiKey'),false,'generic temporary provider key is not persisted');

assert.match(html,/for\(const id of \['alphaKey','twelveKey'\]\)\$\(id\)\.addEventListener\('change',\(\)=>\{settingsSave\(\);renderMarketHealth\(\)\}\)/,
 'changing either dedicated key persists it and refreshes provider diagnostics');
assert.match(html,/delete backupState\.settings\.alphaKey;delete backupState\.settings\.twelveKey/,
 'portable backups exclude both API keys');
assert.match(html,/localApiKeys=\{alphaKey:state\.settings\?\.alphaKey\|\|'',twelveKey:state\.settings\?\.twelveKey\|\|''\}/,
 'backup restore preserves the locally stored API keys');
assert.match(html,/const syncState=structuredClone\(state\);if\(syncState\.settings\)\{delete syncState\.settings\.alphaKey;delete syncState\.settings\.twelveKey;\}/,
 'server sync excludes both API keys');
assert.doesNotMatch(html,/id=["']alphaTier["']|name=["']alphaTier["']|value=["']premium["']|function=TIME_SERIES_DAILY_ADJUSTED|outputsize=full|adjust=all/i,'no paid-tier selector or premium routing remains');
console.log('Free-only provider configuration: local API-key persistence, restore and backup/sync credential exclusion passed');
