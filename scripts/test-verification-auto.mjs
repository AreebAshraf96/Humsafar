import assert from 'node:assert/strict';
import {loadTs} from './testing/load-ts.mjs';
const {automatedDecision,runAutomatedVerification}=await loadTs('lib/driver-verification-automation.ts');
const original={...process.env},realFetch=globalThis.fetch;
const quality={licence:{resolutionOk:true,sharpnessOk:true,lightingOk:true},selfie:{resolutionOk:true,sharpnessOk:true,lightingOk:true}};
const future=new Date(Date.now()+365*86400000).toISOString().slice(0,10);
const good={state:'needs_review',reasonCode:'',faceMatchStatus:'match',faceMatchScore:.8,checkedAt:new Date().toISOString(),documentChecks:{state:'passed',expiryDate:future,expiryStatus:'valid',nameStatus:'consistent',licenceNumberPresent:true,documentTypeStatus:'recognized',ocrConfidence:.98,quality,reasons:['Checks passed']}};
try{
 process.env.DRIVER_VERIFICATION_AUTO_APPROVE='true';process.env.DRIVER_VERIFICATION_OCR_MIN_CONFIDENCE='.90';process.env.DRIVER_VERIFICATION_FACE_MIN_SCORE='.383';
 let decision=automatedDecision(good);assert.equal(decision.status,'approved');assert.equal(decision.licence_expiry_date,future);assert.ok(decision.retention_until);
 const changed=patch=>({...good,documentChecks:{...good.documentChecks,...patch}});
 for(const value of [changed({expiryDate:'2020-01-01',expiryStatus:'expired'}),changed({expiryDate:null,expiryStatus:'unreadable'}),changed({nameStatus:'different'}),changed({licenceNumberPresent:false}),changed({documentTypeStatus:'sample'}),changed({ocrConfidence:.88}),changed({quality:{...quality,selfie:{...quality.selfie,sharpnessOk:false}}}),{...good,faceMatchStatus:'no_face',faceMatchScore:null},{...good,faceMatchStatus:'no_match',faceMatchScore:.1}])assert.equal(automatedDecision(value).status,'action_required');
 assert.equal(automatedDecision({...good,manualReviewRequired:true}).status,undefined,'Automation must not override an earlier human review');
 assert.equal(automatedDecision(changed({expiryDate:'2030-02-31'})).status,undefined,'Invalid dates never approve');
 assert.equal(automatedDecision({...good,state:'unavailable'}).status,undefined);
 assert.equal(automatedDecision(changed({quality:undefined})).status,undefined,'Old or incomplete model protocol cannot approve');
 assert.equal(automatedDecision({...good,faceMatchScore:.2}).status,undefined,'Face status alone cannot bypass threshold');
 process.env.DRIVER_VERIFICATION_AUTO_APPROVE='false';assert.equal(automatedDecision(good).status,undefined);process.env.DRIVER_VERIFICATION_AUTO_APPROVE='true';
 process.env.DRIVER_VERIFICATION_MODEL_URL='https://model.invalid/verify';process.env.DRIVER_VERIFICATION_MODEL_KEY='test-model-key';
 globalThis.fetch=async()=>Response.json({faceMatchStatus:'match',faceMatchScore:.8,documentChecks:good.documentChecks});
 const result=await runAutomatedVerification({},new Blob(['fixture']),new Blob(['fixture']),{declaredName:'Alex Sample'});assert.equal(result.decision,'approved');assert.equal(result.state,'passed');assert.equal(result.authenticityVerified,false);assert.equal(result.policyVersion,'photo-checks-v1');
 console.log('Automatic photo-check policy passed: complete checks accepted; expired, mismatched, sample, blurry and unreadable photos need correction; missing evidence and human reviews fail closed.');
}finally{globalThis.fetch=realFetch;for(const key of Object.keys(process.env))if(!(key in original))delete process.env[key];Object.assign(process.env,original)}
