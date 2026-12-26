'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

const source=fs.readFileSync(require('node:path').join(__dirname,'..','index.html'),'utf8');
const csvStart=source.indexOf('function csvValue(');
const csvEnd=source.indexOf('function parseGenericBars(',csvStart);
const numericStart=source.indexOf('function numeric(v){');
assert.ok(csvStart>=0&&csvEnd>csvStart&&numericStart>=0,'CSV and numeric parser functions must exist in the dashboard source');
const numericEnd=source.indexOf('\n',numericStart);
const parserSource=source.slice(csvStart,csvEnd)+source.slice(numericStart,numericEnd)+'\n({csv,numeric})';
const parser=vm.runInNewContext(parserSource);

test('German semicolon CSV keeps decimal comma and dot thousands grouping',()=>{
 const rows=parser.csv('date;open;high;low;close;volume\n2026-01-01;1.234,56;1.235,56;1.233,56;1.234,56;1000');
 assert.equal(parser.numeric(rows[0].close),1234.56);
 assert.equal(parser.numeric(rows[0].high),1235.56);
 assert.equal(parser.numeric(rows[0].low),1233.56);
});

test('US semicolon CSV normalizes comma thousands and decimal point',()=>{
 const rows=parser.csv('date;open;high;low;close;volume\n2026-01-01;1,234.56;1,235.56;1,233.56;1,234.56;1000');
 assert.equal(parser.numeric(rows[0].close),1234.56);
 assert.equal(parser.numeric(rows[0].high),1235.56);
 assert.equal(parser.numeric(rows[0].low),1233.56);
});

test('US comma CSV requires quoted thousands-grouped numeric fields and parses them',()=>{
 const rows=parser.csv('date,open,high,low,close,volume\n2026-01-01,"1,234.56","1,235.56","1,233.56","1,234.56",1000');
 assert.equal(parser.numeric(rows[0].close),1234.56);
 assert.equal(parser.numeric(rows[0].high),1235.56);
});

test('ambiguous and malformed values are not silently reinterpreted as US numbers',()=>{
 assert.equal(parser.numeric(parser.csv('date;close\n2026-01-01;1,234')[0].close),1.234);
 assert.throws(()=>parser.numeric('1,23.456'),/Numerischer Messwert/);
});
