import assert from 'node:assert/strict';
import {loadTs} from './testing/load-ts.mjs';
import {readFileSync,mkdtempSync,writeFileSync,unlinkSync,rmdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
const model=JSON.parse(readFileSync('lib/route-ranking-model.json','utf8'));
const ranker=await loadTs('lib/route-ranker.ts',{model});
const match={score:3000.003,detourMetres:3000,detourSeconds:180,pickupAccessMetres:100,dropoffAccessMetres:200,pickupAlongRouteMetres:2000,pickupAt:'2050-01-01T00:00:00Z',dropoffAt:'2050-01-01T00:20:00Z'};
assert.equal(ranker.rankMatch(match),match.score,'Untrained model must use transparent route-cost ranking');
assert.deepEqual(ranker.rankingFeatures(match),[3,.1,.2,2]);
const folder=mkdtempSync(join(tmpdir(),'humsafar-ranker-test-')),input=join(folder,'unit-test-fixture.json'),output=join(folder,'unit-test-only-model.json');
try{
 writeFileSync(input,'[]');let run=spawnSync(process.execPath,['scripts/train-route-ranker.mjs',input,output],{encoding:'utf8'});assert.notEqual(run.status,0);assert.match(run.stderr,/60 real labelled/);
 // Synthetic fixtures verify the trainer only; the result is deleted and is
 // never installed as the app's model or reported as real-world performance.
 const rows=Array.from({length:120},(_,i)=>({group:'fixture-'+Math.floor(i/6),at:new Date(Date.UTC(2050,0,1,0,i)).toISOString(),detourKm:i%2?5:.1,pickupAccessKm:i%2?1.5:.1,dropoffAccessKm:i%2?1:.1,pickupAlongRouteKm:2,accepted:i%2?0:1}));
 writeFileSync(input,JSON.stringify(rows));run=spawnSync(process.execPath,['scripts/train-route-ranker.mjs',input,output],{encoding:'utf8',timeout:30000});assert.equal(run.status,0,run.stderr);
 const trained=JSON.parse(readFileSync(output,'utf8'));assert.equal(trained.trained,true);assert.ok(trained.metrics.logLoss<trained.metrics.baselineLogLoss);assert.ok(trained.metrics.heldoutRideGroups>=2);
 const scorer=await loadTs('lib/route-ranker.ts',{model:trained});assert.ok(Number.isFinite(scorer.rankMatch(match)));assert.ok(scorer.rankMatch(match)>=match.score-1e-10&&scorer.rankMatch(match)<=match.score);
 console.log('ML ranker checks passed: honest untrained fallback, sample guard, grouped holdout, logistic fit on labelled unit-test fixtures, bounded scoring and no test model installed.');
}finally{for(const path of [input,output])try{unlinkSync(path)}catch{}rmdirSync(folder)}
