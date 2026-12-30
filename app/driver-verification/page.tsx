'use client';
import {apiFetch} from '@/lib/client-fetch';

import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, CheckCircle2, FileCheck2, ShieldCheck } from 'lucide-react';
import { supabaseConfig, validSession } from '@/lib/supabase-auth';
import Link from 'next/link';
import PhotoInput from './photo-input';
import VerificationNav from '../verification-nav';
import type { AutomatedVerification } from '@/lib/driver-verification-automation';

type Application = {
  automation_available?: boolean; id?: string; status: 'not_submitted' | 'pending' | 'approved' | 'rejected' | 'action_required';
  vehicle_registration_number?: string; review_reason?: string | null; submitted_at?: string; reviewed_at?: string | null;
  automated_result?: AutomatedVerification;
};

const statusLabels: Record<Application['status'], string> = {
  not_submitted: 'Not checked yet', pending: 'Checks need another look', approved: 'Ready to drive', rejected: 'Please check your documents', action_required: 'A change is needed',
};

export default function DriverVerificationPage() {
  const [application, setApplication] = useState<Application>({ status: 'not_submitted' });
  const [registration, setRegistration] = useState('');
  const [declaredName,setDeclaredName]=useState('');
  const [retaking,setRetaking]=useState(false);
  const [consent, setConsent] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [licenceFile,setLicenceFile]=useState<File|null>(null);
  const [selfieFile,setSelfieFile]=useState<File|null>(null);
  const [processingPhotos,setProcessingPhotos]=useState<Record<string,boolean>>({});
  useEffect(() => {
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const session = await validSession();
          if (!session) { location.replace('/auth'); return; }
          const response = await apiFetch('/api/driver-verification', { headers: { Authorization: `Bearer ${session.access_token}` }, cache: 'no-store' });
          const data = await response.json() as Application & { error?: string };
          if (response.status === 401) { location.replace('/auth'); return; }
          if (!response.ok) throw new Error(data.error || 'Could not load verification status.');
          setApplication(data);
          if (data.vehicle_registration_number) setRegistration(data.vehicle_registration_number);
        } catch (error) { setError((error as Error).message); }
        finally { setLoading(false); }
      })();
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(''); setMessage('');
    const form = event.currentTarget;
    const formData = new FormData(form);
    if(application.status!=='action_required'&&(retaking ? !licenceFile&&!selfieFile : !licenceFile||!selfieFile)){setError(retaking?'Take or choose at least one replacement photo.':'Select a licence image and a selfie before submitting.');return;}
    setBusy(true);
    const uploadedPaths: string[] = [];
    try {
      const session = await validSession();
      if (!session) { location.replace('/auth'); return; }
      if(Object.values(processingPhotos).some(Boolean))throw new Error('Wait for the photos to finish processing.');
      if (!consent) throw new Error('Confirm consent before submitting.');
      const send = async (body: BodyInit): Promise<Record<string, unknown>> => {
        const response = await apiFetch('/api/driver-verification', {
          method: 'POST', headers: {
            Authorization: `Bearer ${session.access_token}`,
            ...(typeof body === 'string' ? { 'Content-Type': 'application/json' } : {}),
          }, body,
        },90000);
        const text = await response.text();
        let data: Record<string, unknown> = {};
        try { data = text ? JSON.parse(text) as Record<string, unknown> : {}; }
        catch { data = { error: response.status === 413 ? 'The upload request is too large. Try an image under 5 MB.' : text || 'The server returned an unreadable response.' }; }
        if (!response.ok) throw new Error(typeof data.error === 'string' ? data.error : 'Could not submit your application.');
        return data;
      };
      const { url, anonKey } = supabaseConfig();
      const upload = async (field: 'licence' | 'selfie', file: File) => {
        const extension = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
        const path = `${session.user.id}/${crypto.randomUUID()}/${field}.${extension}`;
        const response = await apiFetch(`${url}/storage/v1/object/driver-verification/${path.split('/').map(encodeURIComponent).join('/')}`, {
          method: 'POST',
          headers: {
            apikey: anonKey, Authorization: `Bearer ${session.access_token}`,
            'Content-Type': file.type, 'x-upsert': 'false',
          },
          body: file,
        });
        const text = await response.text();
        if (!response.ok) {
          let reason = text;
          try { reason = (JSON.parse(text) as { message?: string; error?: string }).message || (JSON.parse(text) as { error?: string }).error || text; } catch { /* Keep the response text. */ }
          throw new Error(reason || `Could not upload the ${field === 'licence' ? 'licence' : 'selfie'} image.`);
        }
        uploadedPaths.push(path);
        return path;
      };

      // Upload photos directly to Storage so large file bodies bypass the app
      // runtime's smaller request-body limit. The bucket and RLS policies still
      // enforce the per-file size, MIME type, and ownership.
      const paths:{licencePath?:string;selfiePath?:string}={};
      if(licenceFile)paths.licencePath=await upload('licence',licenceFile);
      if(selfieFile)paths.selfiePath=await upload('selfie',selfieFile);
      const data = await send(JSON.stringify({
        action: 'submit', ...paths, ...(retaking?{replaceSubmittedAt:application.submitted_at}:{}), registration, declaredName: String(formData.get('declaredName')||''),
      }));
      const submittedApplication = data as unknown as Application;
      setApplication(submittedApplication);
      setRetaking(false);
      setMessage(submittedApplication.status==='approved'?'Your photo checks passed. You’re ready to offer a ride.':submittedApplication.status==='action_required'?submittedApplication.review_reason||'Please follow the guidance below and try again.':'Your photos are saved. Check again or replace an unclear photo below.');
      setLicenceFile(null);setSelfieFile(null);
      form.reset(); setConsent(false);
    } catch (error) {
      setError((error as Error).message);
      if (uploadedPaths.length) {
        try {
          const session = await validSession();
          if (session) await apiFetch('/api/driver-verification', {
            method: 'POST', headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'cleanup', paths: uploadedPaths }),
          });
        } catch { /* A later cleanup can remove any abandoned upload. */ }
      }
    }
    finally { setBusy(false); }
  }

  async function retryAutomation() {
    setBusy(true); setError(''); setMessage('');
    try {
      if(declaredName.trim().length<2)throw new Error('Enter your full name as printed on the licence before running checks.');
      const session = await validSession();
      if (!session) { location.replace('/auth'); return; }
      const response = await apiFetch('/api/driver-verification', {
        method: 'POST',
        headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'retry_automation',declaredName:declaredName.trim() }),
      });
      const text = await response.text();
      let data: Record<string, unknown> = {};
      try { data = text ? JSON.parse(text) as Record<string, unknown> : {}; }
      catch { data = { error: text || 'The server returned an unreadable response.' }; }
      if (!response.ok) throw new Error(typeof data.error === 'string' ? data.error : 'Could not retry automated checks.');
      const updated = data as unknown as Application;
      setApplication(current => ({ ...current, ...updated }));
      setMessage(updated.status==='approved'?'Your checks passed. You can offer a ride now.':updated.status==='action_required'?'Check the reason below, then update your details or replace the unclear photo.':updated.automated_result?.state==='unavailable'?'The checking service is temporarily unavailable. Your photos are saved; try again shortly.':updated.automated_result?.manualReviewRequired?'An earlier review needs a person to confirm it.':'The checks could not reach a decision. Try replacing the unclear photo.');
    } catch (error) { setError((error as Error).message); }
    finally { setBusy(false); }
  }

  const checks=application.automated_result?.documentChecks;
  const needsClearerPhoto=checks?.state==='review_required'&&(['unreadable','ambiguous'].includes(checks.expiryStatus)||checks.nameStatus==='unreadable'||!checks.licenceNumberPresent||checks.reasons.some(reason=>/blurry|too small|too dark|overexposed/i.test(reason)));
  const canSubmit = ['not_submitted','rejected','action_required'].includes(application.status)||(application.status==='pending'&&retaking);
  return <main className="verification-shell">
    <Link className="verification-back" href="/"><ArrowLeft size={17}/> Back to Humsafar</Link>
    <section className="verification-card">
      <VerificationNav/>
      <div className="verification-title"><span><ShieldCheck size={23}/></span><div><p className="eyebrow">DRIVER SAFETY</p><h1>Get ready to drive</h1></div></div>
      <p className="verification-intro">Add your driving licence and a selfie. We’ll read the licence details, check the expiry date and compare the photos. Complete checks can be accepted automatically; if something is unclear, we’ll tell you what to change.</p>
      <div className={`verification-status status-${application.status}`} role="status"><FileCheck2 size={20}/><div><strong>{statusLabels[application.status]}</strong>{application.submitted_at&&<small>Last submitted {new Date(application.submitted_at).toLocaleString('en-PK')}</small>}</div></div>
      {application.automated_result?.manualReviewRequired&&<div className="banner">An earlier document review needs a person to confirm it. Automatic checks are saved, but won’t overwrite that review.</div>}
      {application.automated_result?.state==='unavailable'&&<div className="banner" role="status"><strong>We couldn’t finish checking your photos</strong><p>Your photos are saved. Try “Check again” in a moment. A clearer photo will not fix a service connection problem.</p></div>}
      {checks&&<div className="verification-checklist"><h2>Your checks</h2><div><span>{checks.nameStatus==='consistent'?'✓':'○'}</span><p><strong>Name on licence</strong><small>{checks.nameStatus==='consistent'?'Matches the name you entered':checks.nameStatus==='different'?'Check your spelling against the card':'We need a clearer view of the printed name'}</small></p></div><div><span>{checks.expiryStatus==='valid'?'✓':'○'}</span><p><strong>Licence expiry</strong><small>{checks.expiryDate?`${checks.expiryStatus==='expired'?'Expired':'Read as'} ${new Date(checks.expiryDate+'T12:00:00Z').toLocaleDateString('en-PK',{day:'numeric',month:'long',year:'numeric'})}`:'We need a clear view of the expiry label and date'}</small></p></div><div><span>{checks.licenceNumberPresent?'✓':'○'}</span><p><strong>Licence number</strong><small>{checks.licenceNumberPresent?'Located on the card':'Keep the licence number uncovered'}</small></p></div><div><span>{application.automated_result?.faceMatchStatus==='match'?'✓':'○'}</span><p><strong>Photo comparison</strong><small>{application.automated_result?.faceMatchStatus==='match'?'The submitted photos matched':'Use a clear licence portrait and a fresh selfie showing only you'}</small></p></div></div>}
      {application.status==='pending'&&needsClearerPhoto&&!retaking&&<div className="banner error" role="alert"><strong>Please take another photo</strong><p>Keep the whole licence in the frame, with its text sharp and no glare. You can replace just the unclear photo.</p><button type="button" className="primary" onClick={()=>{setRetaking(true);setError('');setMessage('')}}>Replace a photo</button></div>}
      {application.review_reason&&application.status!=='approved'&& <div className="banner error" role="alert"><strong>What to change</strong><p>{application.review_reason}</p>{application.reviewed_at && <small>Reviewed {new Date(application.reviewed_at).toLocaleString('en-PK')}</small>}</div>}
      {application.status === 'approved' && <div className="banner verification-approved"><CheckCircle2 size={18}/> Your photo checks passed. You can offer a ride now.</div>}
      {loading ? <p className="muted">Loading your status…</p> : canSubmit ? <form className="verification-form" onSubmit={submit}>
        {retaking&&<div className="banner"><strong>Replace unclear photos</strong><p>Take or choose a new licence photo, selfie, or both. Any photo you leave unchanged will be kept.</p><button type="button" className="subtle" onClick={()=>{setRetaking(false);setLicenceFile(null);setSelfieFile(null);setError('')}}>Cancel replacement</button></div>}
        <div className="formgrid">
          {application.status==='action_required'&&<p className="muted span2">Your previous photos are saved. Replace only what needs changing, or correct your name and check again.</p>}
          <PhotoInput id="licence-image" label="Driving licence image" facing="environment" file={licenceFile} onChange={setLicenceFile} onProcessing={active=>setProcessingPhotos(current=>({...current,licence:active}))}/>
          <PhotoInput id="selfie-image" label="Selfie" facing="user" file={selfieFile} onChange={setSelfieFile} onProcessing={active=>setProcessingPhotos(current=>({...current,selfie:active}))}/>
          <label className="field span2">Full name as printed on licence<input name="declaredName" value={declaredName} onChange={event=>setDeclaredName(event.target.value)} autoComplete="name" required minLength={2} maxLength={100}/><small>Use the same spelling and full name shown on the card.</small></label>
          <label className="field span2">Vehicle registration number<input name="vehicleRegistration" required minLength={3} maxLength={20} pattern="[A-Za-z0-9 -]{3,20}" value={registration} onChange={e=>setRegistration(e.target.value.toUpperCase())} placeholder="e.g. ABC-123"/><small>Use the registration number of the vehicle you intend to drive.</small></label>
        </div>
        <label className="verification-consent"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/> I agree to Humsafar securely storing these photos and using them to read licence details, check expiry and compare the photos.</label>
        {error && <p className="banner error" role="alert">{error}</p>}{message && <p className="banner" role="status">{message}</p>}
        <button className="primary" disabled={busy||!consent||Object.values(processingPhotos).some(Boolean)}>{busy?'Uploading securely…':retaking?'Check replacement photos':application.status==='not_submitted'?'Check my documents':'Check documents again'}</button>
      </form> : application.status === 'pending' ? <>
        <p className="muted">Your photos are saved. You can run the checks again or replace a photo.</p>
        {!needsClearerPhoto&&<button type="button" className="outline" onClick={()=>{setRetaking(true);setError('');setMessage('')}}>Replace photos</button>}
        {application.automation_available&& <><label className="field">Full name as printed on licence<input value={declaredName} onChange={event=>setDeclaredName(event.target.value)} autoComplete="name" maxLength={100}/></label><button type="button" className="primary" disabled={busy} onClick={retryAutomation}>{busy ? 'Running automatic checks…' : 'Check again'}</button></>}
        {error && <p className="banner error" role="alert">{error}</p>}{message && <p className="banner" role="status">{message}</p>}
      </> : null}
      <p className="verification-retention">These photo checks do not authenticate government records. Privacy: your documents stay in private storage, are available only to you and authorized reviewers, and are eligible for deletion 90 days after approval or rejection. You can contact Humsafar to request earlier deletion.</p>
    </section>
  </main>;
}
