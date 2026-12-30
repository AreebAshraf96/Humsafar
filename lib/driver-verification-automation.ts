import type { VerificationContext } from '@/lib/driver-verification-server';

export type DocumentChecks = {
  state: 'passed' | 'review_required' | 'unavailable';
  ocrConfidence?:number;
  documentTypeStatus?:'recognized'|'unrecognized'|'sample';
  quality?:{licence:{resolutionOk:boolean;sharpnessOk:boolean;lightingOk:boolean};selfie:{resolutionOk:boolean;sharpnessOk:boolean;lightingOk:boolean}};
  expiryDate: string | null;
  expiryStatus: 'valid' | 'expired' | 'ambiguous' | 'unreadable';
  nameStatus: 'consistent' | 'different' | 'unreadable' | 'not_provided';
  licenceNumberPresent: boolean;
  reasons: string[];
};

export type AutomatedVerification = {
  state: 'not_run' | 'needs_review' | 'unavailable' | 'passed' | 'action_required';
  decision?:'approved'|'action_required'|'pending';
  policyVersion?:string;
  authenticityVerified?:boolean;
  manualReviewRequired?:boolean;
  documentChecks?: DocumentChecks;
  reasonCode: string;
  faceMatchStatus: 'match' | 'no_match' | 'no_face' | 'multiple_faces' | 'uncertain' | null;
  faceMatchScore: number | null;
  checkedAt: string;
};

type ModelResponse = {
  faceMatchStatus?: unknown;
  faceMatchScore?: unknown;
  documentChecks?: unknown;
};

function unavailable(reasonCode: string): AutomatedVerification {
  return {
    state: 'unavailable', reasonCode, faceMatchStatus: null, faceMatchScore: null,
    checkedAt: new Date().toISOString(),
  };
}

export async function runAutomatedVerification(
  context: VerificationContext,
  licence: Blob,
  selfie: Blob,
  options: { declaredName?: string } = {},
): Promise<AutomatedVerification> {
  const endpoint = process.env.DRIVER_VERIFICATION_MODEL_URL;
  const secret = process.env.DRIVER_VERIFICATION_MODEL_KEY;
  if (!endpoint || !secret) return unavailable('model_not_configured');

  let url: URL;
  try { url = new URL(endpoint); }
  catch { return unavailable('model_endpoint_invalid'); }
  if (!['http:', 'https:'].includes(url.protocol)) return unavailable('model_endpoint_invalid');
  if (process.env.NODE_ENV === 'production' && url.protocol !== 'https:') return unavailable('model_endpoint_must_use_https');

  const form = new FormData();
  form.set('countryCode', 'PK');
  form.set('region', 'Sindh');
  if (options.declaredName) form.set('declaredName', options.declaredName.slice(0,100));
  form.set('licence', new File([licence], `licence.${licence.type.split('/')[1] || 'jpg'}`, { type: licence.type }));
  form.set('selfie', new File([selfie], `selfie.${selfie.type.split('/')[1] || 'jpg'}`, { type: selfie.type }));

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${secret}` },
      body: form,
      cache: 'no-store', signal: AbortSignal.timeout(45000),
    });
  } catch {
    return unavailable('model_unreachable');
  }
  if (!response.ok) return unavailable('model_request_failed');

  let output: ModelResponse;
  try {
    const text = await response.text();
    if (text.length > 20_000) return unavailable('model_response_invalid');
    output = JSON.parse(text) as ModelResponse;
  } catch {
    return unavailable('model_response_invalid');
  }

  if (!output || typeof output !== 'object' || Array.isArray(output)) return unavailable('model_response_invalid');

  const faceMatchStatus = ['match', 'no_match', 'no_face', 'multiple_faces', 'uncertain'].includes(String(output.faceMatchStatus))
    ? output.faceMatchStatus as AutomatedVerification['faceMatchStatus'] : null;
  const faceMatchScore = typeof output.faceMatchScore === 'number' && Number.isFinite(output.faceMatchScore)
    && output.faceMatchScore >= -1 && output.faceMatchScore <= 1 ? output.faceMatchScore : null;
  if (!faceMatchStatus || (['match', 'no_match'].includes(faceMatchStatus) && faceMatchScore === null) || (['no_face', 'multiple_faces'].includes(faceMatchStatus) && output.faceMatchScore != null)) return unavailable('model_response_invalid');
  const minimumFaceScore = Number(process.env.DRIVER_VERIFICATION_FACE_MIN_SCORE || '0.383');
  const validThreshold = minimumFaceScore >= -1 && minimumFaceScore <= 1;

  let reasonCode = 'face_match_needs_review';
  if (!validThreshold) return unavailable('threshold_configuration_invalid');
  else if (faceMatchStatus === 'match' && faceMatchScore !== null && faceMatchScore >= minimumFaceScore) {
    reasonCode = 'face_match_passed_license_review_required';
  }

  const result:AutomatedVerification={
    state: 'needs_review', reasonCode, faceMatchStatus, faceMatchScore,
    documentChecks: readDocumentChecks(output.documentChecks),
    checkedAt: new Date().toISOString(),
  };
  const decision=automatedDecision(result);
  return {...result,decision:decision.status||'pending',state:decision.status==='approved'?'passed':decision.status==='action_required'?'action_required':'needs_review',reasonCode:decision.status==='approved'?'photo_checks_passed':decision.status==='action_required'?'new_photo_or_details_needed':reasonCode,policyVersion:'photo-checks-v1',authenticityVerified:false};
}

function readDocumentChecks(input: unknown): DocumentChecks | undefined {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return undefined;
  const value = input as Record<string, unknown>;
  if (!['passed','review_required','unavailable'].includes(String(value.state)) || !['valid','expired','ambiguous','unreadable'].includes(String(value.expiryStatus)) || !['consistent','different','unreadable','not_provided'].includes(String(value.nameStatus)) || !Array.isArray(value.reasons)) return undefined;
  return {
    state: value.state as DocumentChecks['state'],
    ocrConfidence:typeof value.ocrConfidence==='number'&&Number.isFinite(value.ocrConfidence)&&value.ocrConfidence>=0&&value.ocrConfidence<=1?value.ocrConfidence:undefined,
    documentTypeStatus:['recognized','unrecognized','sample'].includes(String(value.documentTypeStatus))?value.documentTypeStatus as DocumentChecks['documentTypeStatus']:undefined,
    quality:readQuality(value.quality),
    expiryDate: typeof value.expiryDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.expiryDate) && Number.isFinite(Date.parse(value.expiryDate)) ? value.expiryDate : null,
    expiryStatus: value.expiryStatus as DocumentChecks['expiryStatus'],
    nameStatus: value.nameStatus as DocumentChecks['nameStatus'],
    licenceNumberPresent: value.licenceNumberPresent === true,
    reasons: value.reasons.filter((reason): reason is string => typeof reason === 'string').slice(0,10).map(reason => reason.slice(0,200)),
  };
}

function readQuality(input:unknown):DocumentChecks['quality']{
 if(!input||typeof input!=='object')return undefined;const q=input as Record<string,unknown>;
 const result={} as NonNullable<DocumentChecks['quality']>;
 for(const key of ['licence','selfie'] as const){const value=q[key] as Record<string,unknown>|undefined;if(!value||['resolutionOk','sharpnessOk','lightingOk'].some(field=>typeof value[field]!=='boolean'))return undefined;result[key]={resolutionOk:value.resolutionOk===true,sharpnessOk:value.sharpnessOk===true,lightingOk:value.lightingOk===true}}
 return result;
}
export function automatedDecision(result:AutomatedVerification):{status?:'approved'|'action_required';licence_expiry_date?:string;review_reason?:string;reviewed_at?:string;retention_until?:string}{
 if(result.manualReviewRequired)return {};
 const checks=result.documentChecks;if(!checks||result.state==='unavailable'||checks.state==='unavailable')return {};
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Karachi',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const expiry=checks.expiryDate,parsed=expiry?new Date(expiry+'T12:00:00Z'):null;
 const validDate=!!expiry&&!!parsed&&Number.isFinite(parsed.getTime())&&parsed.toISOString().slice(0,10)===expiry;
 if(!checks.documentTypeStatus||!checks.quality||checks.ocrConfidence===undefined)return {};
 const confidence=Number(process.env.DRIVER_VERIFICATION_OCR_MIN_CONFIDENCE||'0.90'),faceThreshold=Number(process.env.DRIVER_VERIFICATION_FACE_MIN_SCORE||'0.383');
 const quality=checks.quality&&Object.values(checks.quality).every(q=>Object.values(q).every(Boolean));
 const allPass=checks.state==='passed'&&checks.documentTypeStatus==='recognized'&&validDate&&expiry!>=today&&parsed!.getUTCFullYear()<=new Date().getUTCFullYear()+20&&checks.expiryStatus==='valid'&&checks.nameStatus==='consistent'&&checks.licenceNumberPresent&&quality&&Number.isFinite(confidence)&&confidence>=.90&&confidence<=1&&(checks.ocrConfidence??0)>=confidence&&Number.isFinite(faceThreshold)&&faceThreshold>=.383&&faceThreshold<=1&&result.faceMatchStatus==='match'&&result.faceMatchScore!==null&&result.faceMatchScore>=faceThreshold;
 if(allPass&&process.env.DRIVER_VERIFICATION_AUTO_APPROVE!=='false')return {status:'approved',licence_expiry_date:expiry!,review_reason:'Automatic photo and licence-detail checks passed. Issuing-authority authenticity has not been independently verified.',reviewed_at:result.checkedAt,retention_until:new Date(Date.now()+90*86400000).toISOString()};
 let correction='';
 if(checks.documentTypeStatus==='sample')correction='Upload your actual driving licence, not a sample document.';
 else if(checks.documentTypeStatus!=='recognized')correction='Show the complete driving licence, including its heading and issuing region.';
 else if(!Object.values(checks.quality.licence).every(Boolean))correction='The licence photo needs to be sharper and well lit. Show all four edges without glare.';
 else if(!Object.values(checks.quality.selfie).every(Boolean))correction='Take a clear, well-lit selfie with your whole face visible.';
 else if(checks.expiryStatus==='expired')correction='Your licence appears expired. Upload a current licence.';
 else if(checks.expiryStatus!=='valid')correction='We could not read the expiry date clearly. Include its label and the full date in a new photo.';
 else if(checks.nameStatus!=='consistent')correction='The printed name could not be matched. Check your name spelling and make sure the licence name is readable.';
 else if(!checks.licenceNumberPresent)correction='The licence number could not be read. Take a clearer photo of the whole card.';
 else if(checks.ocrConfidence<confidence)correction='The licence text was not read confidently. Hold the card flat and avoid glare.';
 else if(result.faceMatchStatus==='uncertain')correction='The photo comparison was unclear. Take a fresh, well-lit selfie.';
 else if(result.faceMatchStatus==='no_match')correction='The two photos could not be matched. Take a fresh selfie and a clear photo of your own licence.';
 else if(['no_face','multiple_faces'].includes(result.faceMatchStatus||''))correction='Use a licence photo with its portrait visible and a selfie showing only you.';
 if(correction)return {status:'action_required',review_reason:correction};
 return {};
}
