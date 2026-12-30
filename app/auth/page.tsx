'use client';
import {useEffect,useState,type FormEvent} from 'react';
import {authRequest,saveSession,validSession,type SupabaseSession} from '@/lib/supabase-auth';
import {disableNotifications} from '@/lib/notification-subscriptions';
import {accountDestination,friendlyAuthError} from '@/lib/account';
import AuthScreen,{type AuthMode,type AuthSuccess} from './auth-screen';
function destination(){const next=sessionStorage.getItem('humsafar.returnTo');sessionStorage.removeItem('humsafar.returnTo');return accountDestination(next)}
export default function AuthPage(){
 const [mode,setMode]=useState<AuthMode>('login'),[email,setEmail]=useState(''),[notice,setNotice]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[booting,setBooting]=useState(true),[success,setSuccess]=useState<AuthSuccess>(null);
 useEffect(()=>{let active=true;async function initialize(){
  try{
   const params=new URLSearchParams(location.search);
   if(params.has('logout')){
    try{const session=await validSession();const results=await Promise.allSettled([disableNotifications(),session?authRequest('logout',{},session.access_token):Promise.resolve()]);if(results.some(r=>r.status==='rejected'))throw new Error('Cleanup incomplete');if(active)setNotice('You’re signed out. See you on your next journey.')}
    catch{if(active)setError('Signed out on this device. If notifications could not be removed, turn them off in your browser settings.')}
    finally{saveSession(null);if(active)history.replaceState(null,'','/auth')}
    return;
   }
   const requested=params.get('mode');if(requested==='signup'||requested==='recover')setMode(requested);
   if(requested==='recover'){const session=await validSession();if(active&&session?.user.email)setEmail(session.user.email)}
   const hash=new URLSearchParams(location.hash.slice(1));const accessToken=hash.get('access_token'),refreshToken=hash.get('refresh_token');
   if(hash.get('error_description')){history.replaceState(null,'',location.pathname+location.search);throw new Error(hash.get('error_description')!)}
   if(!accessToken||!refreshToken)return;
   try{const user=await authRequest('user',undefined,accessToken);if(!active)return;
    const session:SupabaseSession={access_token:accessToken,refresh_token:refreshToken,user:user as SupabaseSession['user'],expires_at:Number(hash.get('expires_at'))||Math.floor(Date.now()/1000)+Number(hash.get('expires_in')||3600)};
    await disableNotifications();if(!active)return;saveSession(session);if(user.email)setEmail(user.email as string);
    if(hash.get('type')==='recovery'){setMode('update');setNotice('Your reset link is confirmed. Choose your new password below.')}
    else if(user.email_confirmed_at){setMode('login');setSuccess('verified');setNotice('Your email is confirmed. You’re ready to find a seat or share a ride.')}
    else setNotice('Your link is confirmed. You can now sign in.');
   }finally{if(active)history.replaceState(null,'',location.pathname+location.search)}
  }catch(e){if(active)setError(friendlyAuthError(e))}finally{if(active)setBooting(false)}
 }const timer=setTimeout(()=>void initialize(),0);return()=>{active=false;clearTimeout(timer)}},[]);
 function changeMode(value:AuthMode){if(busy||booting)return;setMode(value);setError('');setNotice('');setSuccess(null)}
 async function submit(event:FormEvent<HTMLFormElement>){event.preventDefault();if(busy||booting)return;const password=String(new FormData(event.currentTarget).get('password')||'');setBusy(true);setError('');setNotice('');
  try{
   if(mode==='signup'){await authRequest(`signup?redirect_to=${encodeURIComponent(location.origin+'/auth')}`,{email:email.trim(),password});setSuccess('signup');setNotice('Open the confirmation link we sent to finish setting up your account.');}
   else if(mode==='recover'){await authRequest(`recover?redirect_to=${encodeURIComponent(location.origin+'/auth')}`,{email:email.trim()});setSuccess('recover');setNotice('If an account uses this address, you’ll receive a password reset link shortly.');}
   else if(mode==='update'){const session=await validSession();if(!session)throw new Error('Open the password reset link from your email first.');await authRequest('user',{password},session.access_token,'PUT');setSuccess('updated');setNotice('Your new password is saved. You can continue to Humsafar.');}
   else{const session=await authRequest<SupabaseSession>('token?grant_type=password',{email:email.trim(),password});if(!session.user.email_confirmed_at){saveSession(null);throw new Error('Confirm your email using the link in your inbox, then sign in.')}await disableNotifications();saveSession(session);location.assign(destination());}
  }catch(e){setError(friendlyAuthError(e))}finally{setBusy(false)}
 }
 return <AuthScreen mode={mode} email={email} busy={busy||booting} error={error} notice={notice} success={success} onEmail={setEmail} onMode={changeMode} onSubmit={submit} onContinue={()=>location.assign(destination())}/>;
}
