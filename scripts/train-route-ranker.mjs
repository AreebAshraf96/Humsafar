import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
const input=process.argv[2],output=process.argv[3];
if(!input||!output)throw new Error('Usage: node scripts/train-route-ranker.mjs labelled-samples.json output-model.json');
const parsed=JSON.parse(readFileSync(resolve(input),'utf8')),rows=Array.isArray(parsed)?parsed:parsed.rows;
if(!Array.isArray(rows)||rows.length<60)throw new Error('At least 60 real labelled outcomes are needed. No synthetic training data is supplied.');
const names=['detourMinutes','pickupOffsetKm','dropoffOffsetKm','journeyMinutes'];
const samples=rows.map(r=>{const x=names.map(n=>r[n]);if(x.some(n=>typeof n!=='number'||!Number.isFinite(n)||n<0)||![0,1].includes(r.accepted)||typeof r.group!=='string'||!r.group||!Number.isFinite(Date.parse(r.at)))throw new Error('Each row requires the four non-negative numeric features, accepted (0/1), an anonymized ride group and ISO at timestamp.');return {x,y:r.accepted,group:r.group,at:r.at}}).sort((a,b)=>a.at.localeCompare(b.at));
// Keep every observation from a ride on the same side of the split.
const groups=[...new Set(samples.map(s=>s.group))];if(groups.length<12)throw new Error('Need observations from at least 12 distinct rides.');
const heldGroups=new Set(groups.slice(Math.floor(groups.length*.8))),train=samples.filter(s=>!heldGroups.has(s.group)),test=samples.filter(s=>heldGroups.has(s.group));
if(train.filter(s=>s.y===1).length<15||train.filter(s=>s.y===0).length<15||test.length<10||new Set(test.map(s=>s.y)).size!==2)throw new Error('Need both accepted and declined examples in the training and held-out ride groups.');
const mean=names.map((_,i)=>train.reduce((a,s)=>a+s.x[i],0)/train.length),scale=mean.map((m,i)=>Math.max(.01,Math.sqrt(train.reduce((a,s)=>a+(s.x[i]-m)**2,0)/train.length)));
const normal=s=>s.x.map((v,i)=>(v-mean[i])/scale[i]),weights=[0,0,0,0];let intercept=0;
const sigmoid=z=>1/(1+Math.exp(-Math.max(-30,Math.min(30,z))));
for(let epoch=0;epoch<2000;epoch++){const gradient=[0,0,0,0];let bias=0;for(const s of train){const x=normal(s),error=sigmoid(intercept+x.reduce((a,v,i)=>a+v*weights[i],0))-s.y;bias+=error;for(let i=0;i<4;i++)gradient[i]+=error*x[i]}intercept-=.05*bias/train.length;for(let i=0;i<4;i++)weights[i]-=.05*(gradient[i]/train.length+.01*weights[i])}
const loss=pred=>-test.reduce((a,s)=>{const p=Math.max(1e-8,Math.min(1-1e-8,pred(s)));return a+s.y*Math.log(p)+(1-s.y)*Math.log(1-p)},0)/test.length;
const prevalence=train.reduce((a,s)=>a+s.y,0)/train.length,baseline=loss(()=>prevalence),heldout=loss(s=>sigmoid(intercept+normal(s).reduce((a,v,i)=>a+v*weights[i],0)));
if(heldout>=baseline)throw new Error(`Model not exported: held-out log loss ${heldout.toFixed(4)} did not beat constant baseline ${baseline.toFixed(4)}.`);
const model={version:'acceptance-logistic-'+new Date().toISOString(),trained:true,features:names,mean,scale,weights,intercept,metrics:{trainingRows:train.length,heldoutRows:test.length,heldoutRideGroups:heldGroups.size,logLoss:heldout,baselineLogLoss:baseline}};
writeFileSync(resolve(output),JSON.stringify(model,null,2)+'\n');console.log(`Exported validated model to ${resolve(output)}. Held-out loss ${heldout.toFixed(4)} vs baseline ${baseline.toFixed(4)}. Review it before replacing lib/route-ranking-model.json.`);
