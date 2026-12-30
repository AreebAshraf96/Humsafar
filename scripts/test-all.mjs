import { spawnSync } from 'node:child_process';
for(const name of ['platform','performance-api','photo-webp','carpool','api','auth','account','push','locations','road-route','live-trip','shared-trip','route-matching','distance-matching','driver-passenger','passenger-progress','journey-routing','route-ranker','verification','review-fixes','verification-api','verification-auto','photo-retake','verification-validation','demo']) {
 const result=spawnSync(process.execPath,[`scripts/test-${name}.mjs`],{stdio:'inherit'});
 if(result.status!==0)process.exit(result.status||1);
}
