export type AccountProfile={name:string;gender:string;phone:string};
export const profileGenders=[['Not specified','Prefer not to say'],['Woman','Woman'],['Man','Man'],['Non-binary','Non-binary']] as const;
export function accountDestination(value:string|null){
 if(!value||!value.startsWith('/')||value.startsWith('//')||/[\\\u0000-\u001f]/.test(value))return '/';
 try{const u=new URL(value,'https://humsafar.invalid');if(u.origin!=='https://humsafar.invalid'||u.pathname!=='/')return '/';
  if(/^#trip=[A-Za-z0-9_-]{1,128}$/.test(u.hash))return '/'+u.hash;
  const chat=u.searchParams.get('chat');if(chat&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(chat))return '/?chat='+chat;
  const view=u.searchParams.get('view');if(view&&['driver','profile','trips'].includes(view))return '/?view='+view;
 }catch{/* Unrecognized destinations return to the booking screen. */}
 return '/';
}
export function normalizeProfile(value:AccountProfile):AccountProfile{
 const name=value.name.trim();if(!name||name.length>60)throw new Error('Enter a display name of up to 60 characters.');
 let phone=value.phone.replace(/[\s()\-]/g,'');if(/^0\d{10}$/.test(phone))phone='+92'+phone.slice(1);else if(/^92\d{10}$/.test(phone))phone='+'+phone;else if(/^0092\d{10}$/.test(phone))phone='+'+phone.slice(2);
 if(phone&&!/^\+92\d{10}$/.test(phone))throw new Error('Use a Pakistani number, such as 0300 1234567 or +923001234567.');
 if(!profileGenders.some(([g])=>g===value.gender))throw new Error('Choose a gender option or “Prefer not to say”.');
 return {name,phone,gender:value.gender};
}
export function friendlyAuthError(error:unknown){
 const text=error instanceof Error?error.message:'Could not complete that request. Please try again.';
 if(/invalid login credentials|invalid_credentials/i.test(text))return 'That email and password don’t match. Check them and try again.';
 if(/email.*not.*confirm|email_not_confirmed/i.test(text))return 'Confirm your email using the link in your inbox, then sign in.';
 if(/rate.?limit|too many|over_email_send_rate_limit/i.test(text))return 'Too many attempts. Wait a moment, then try again.';
 if(/supabase is not configured/i.test(text))return 'Sign-in is unavailable right now. Please try again later.';
 if(/fetch|network|abort|timeout|timed out|load failed/i.test(text))return 'We couldn’t connect. Check your connection and try again.';
 return text.slice(0,250);
}
