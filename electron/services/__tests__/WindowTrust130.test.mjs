import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { isTrustedAppUrl, protectAppWindow } from '../../../dist-electron/electron/utils/windowTrust.js';
const root = path.resolve('fixture with spaces');
test('privileged page URL grants only exact renderer entry and explicit development origin', () => {
 assert.equal(isTrustedAppUrl(pathToFileURL(path.join(root,'dist/index.html')).href+'?window=launcher', root, false), true);
 for (const url of ['https://example.com','http://localhost:5180.evil.invalid/','http://localhost:5180/other','http://user@localhost:5180/','file:///etc/passwd','javascript:alert(1)','data:text/html,hello']) assert.equal(isTrustedAppUrl(url,root,true),false,url);
 assert.equal(isTrustedAppUrl('http://localhost:5180/?window=launcher',root,true),true);
 assert.equal(isTrustedAppUrl('http://localhost:5180/',root,false),false);
});
test('privileged windows deny popups, remote navigation, redirects and webviews', () => {
 const events={}; let popup;
 protectAppWindow({getURL:()=>pathToFileURL(path.join(root,'dist/index.html')).href,setWindowOpenHandler:f=>popup=f,on:(key,fn)=>events[key]=fn},root,false);
 assert.equal(popup().action,'deny');
 for(const name of ['will-navigate','will-redirect','will-attach-webview']) {
  let denied=false;events[name]({preventDefault:()=>{denied=true}},'https://example.com');assert.equal(denied,true,name);
 }
});

test('public capture navigation remains available without granting app identity',()=>{
 const events={};protectAppWindow({getURL:()=> 'https://public.example',setWindowOpenHandler:()=>{},on:(key,fn)=>events[key]=fn},root,false);
 let denied=false;events['will-redirect']({preventDefault:()=>{denied=true}},'https://public.example/redirect');assert.equal(denied,false);
 events['did-start-navigation']({},pathToFileURL(path.join(root,'dist/index.html')).href);
 events['will-redirect']({preventDefault:()=>{denied=true}},'https://public.example');assert.equal(denied,true);
});
