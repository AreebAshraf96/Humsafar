'use client';
import {useEffect,useState} from 'react';
import {apiFetch} from '@/lib/client-fetch';
import {validSession} from '@/lib/supabase-auth';
import type {AccountProfile} from '@/lib/account';
import ProfileScreen,{type AccountInfo} from './profile-screen';
type Props={userId:string;profile:AccountProfile|null;busy:boolean;error:string;onSave:(profile:AccountProfile)=>Promise<boolean>;onNotifications:()=>Promise<boolean>;onPassword:()=>void;onSignOut:()=>Promise<void>;onDriver:()=>void;onBack:()=>void};
export default function AccountPanel(p:Props){
 const [account,setAccount]=useState<AccountInfo>({email:'',confirmed:false,driverStatus:'not_submitted',driverLoading:true});
 useEffect(()=>{let active=true,controller:AbortController|undefined;
  async function load(){controller?.abort();const request=new AbortController();controller=request;
   try{const session=await validSession();if(!active||request.signal.aborted)return;if(!session||session.user.id!==p.userId)throw new Error('Session changed');
    const identity={email:session.user.email||'',confirmed:!!session.user.email_confirmed_at};setAccount(value=>({...value,...identity}));
    const response=await apiFetch('/api/driver-verification',{signal:request.signal,headers:{Authorization:`Bearer ${session.access_token}`},cache:'no-store'});const data=await response.json() as {status?:string};if(!response.ok)throw new Error('Checks unavailable');
    if(active&&!request.signal.aborted)setAccount({...identity,driverStatus:data.status||'not_submitted',driverLoading:false,driverError:false});
   }catch{if(active&&!request.signal.aborted)setAccount(value=>({...value,driverLoading:false,driverError:true}))}
  }
  const timer=setTimeout(()=>void load(),0);const focus=()=>void load();window.addEventListener('focus',focus);
  return()=>{active=false;clearTimeout(timer);controller?.abort();window.removeEventListener('focus',focus)};
 },[p.userId]);
 return <ProfileScreen {...p} account={account}/>;
}
