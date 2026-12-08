// Local punishment trap stays inert on loopback and private LAN hosts.
import './native-host.mjs';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const root=resolve(import.meta.dirname,'..');
const source=readFileSync(resolve(root,'native-engine.mjs'),'utf8').replaceAll('"./client/build/','"../client/build/');
const file=resolve(root,'var/local-trap-engine.mjs');
writeFileSync(file,source+'\nexport const localTrapQA={disabled:localLoopbackNoTrap,deployment:localDeploymentHost,flag:Ea,restore:s6,reset:()=>{Ch=false;is.length=0},current:()=>Ch,spring:Is.prototype.springTrap};\n');
const {localTrapQA:q}=await import(pathToFileURL(file));
for(const host of ['127.0.0.1','localhost','[::1]','192.168.0.103','10.0.0.5','172.16.1.1','macbook.local']){
  location.hostname=host;q.reset();assert.equal(q.disabled(),true,host);assert.equal(q.deployment(),true,host);
  q.flag('headless');q.restore();assert.equal(q.current(),false,host);
  const game={trapAt:-1,trapShotAt:-1};q.spring.call(game);assert.deepEqual(game,{trapAt:-1,trapShotAt:-1});
}
for(const host of ['example.invalid','8.8.8.8','ro-survivors.com']){
  location.hostname=host;q.reset();assert.equal(q.disabled(),false,host);assert.equal(q.deployment(),false,host);
  q.flag('headless');assert.equal(q.current(),true,host);
}
console.log('PASS: loopback/LAN detection/restore/direct trap are inert; public hosts keep the gate');
process.exit(0);
