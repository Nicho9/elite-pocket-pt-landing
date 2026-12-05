import {createClient} from '@supabase/supabase-js';
import {consultationRpc} from './server';
import type {RegistrationDependencies,RegistrationResult} from './registration';

export function consultationRegistrationRuntime():RegistrationDependencies{
  return {async register(input){
    const url=process.env.SB_URL||process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key=process.env.SB_SERVICE_ROLE_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY;
    if(!url||!key)throw new Error('Registration unavailable');
    const worker=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
    // This service-only RPC enforces cutover, token/email binding, expiry, revocation
    // and transactional idempotency. No Auth, app-profile or subscription calls.
    return await consultationRpc(worker,'register_without_account',{
      p_command:input.command,p_token:input.token,p_email:input.email,
      p_profile:input.profile,p_consents:input.consents,
    }) as RegistrationResult;
  }};
}
