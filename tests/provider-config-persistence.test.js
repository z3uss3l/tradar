'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const applyStart=html.indexOf('function applySettings()');
const applyEnd=html.indexOf('\\nfunction bind()',applyStart);
const saveStart=html.indexOf('function settingsSave()');
const saveEnd=html.indexOf('\\nfunction validateTrainingEngineSource',saveStart);
assert.ok(applyStart>=0&&applyEnd>applyStart,'applySettings has a stable boundary');
assert.ok(saveStart>=0&&saveEnd>saveStart,'settingsSave has a stable boundary');
const applySource=html.slice(applyStart,applyEnd);
const saveSource=html.slice(saveStart,saveEnd);
const elements=new Map();
const requested=[];
const get=id=>{
 requested.push(id);
 if(!elements.has(id))elements.set(id,{id,value:'0.5',checked:false,tagName:'INPUT',defaultValue:'0.5',defaultChecked:false,options:[]});
 return elements.get(id);
};
const context={state:{asset:'SPY',settings:{alphaTier:'premium'}},$:get,save:()=>{}};
vm.createContext(context);
vm.runInContext(applySource+'\\n'+saveSource+'\\nthis.applySettings=applySettings;this.settingsSave=settingsSave;',context);

context.applySettings();
assert.equal(requested.includes('alphaTier'),false,'legacy paid-tier setting is ignored and no selector is accessed');
context.settingsSave();
assert.equal(Object.hasOwn(context.state.settings,'alphaTier'),false,'paid-tier state is not persisted');
assert.equal(Object.hasOwn(context.state.settings,'alphaKey'),false,'Alpha Vantage API key is never persisted');
assert.equal(Object.hasOwn(context.state.settings,'twelveKey'),false,'Twelve Data API key is never persisted');
assert.equal(Object.hasOwn(context.state.settings,'apiKey'),false,'generic provider API key is never persisted');
assert.doesNotMatch(html,/id="alphaTier"|alphaTier|TIME_SERIES_DAILY_ADJUSTED|Premium/,'UI and settings contain no paid-tier controls or endpoint');
console.log('Free-only provider configuration, legacy tier removal and API-key exclusion: passed');
