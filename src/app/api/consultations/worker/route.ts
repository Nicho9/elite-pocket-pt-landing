import {timingSafeEqual} from 'node:crypto';
import {consultationRuntime} from '../../../../lib/consultations/runtime';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const maxDuration=60;
/** Optional scheduled drain. Admin release/retry also drains the same durable outbox. */
export async function POST(request:Request){
  const secret=process.env.CONSULTATION_WORKER_SECRET,token=request.headers.get('authorization')?.replace(/^Bearer /,'');
  if(!secret||secret.length<32||!token||Buffer.byteLength(secret)!==Buffer.byteLength(token)||!timingSafeEqual(Buffer.from(secret),Buffer.from(token)))return new Response(null,{status:401,headers:{'Cache-Control':'no-store'}});
  try{await consultationRuntime().delivery.drain();return new Response(null,{status:204,headers:{'Cache-Control':'no-store'}});}catch{return new Response(null,{status:503,headers:{'Cache-Control':'no-store'}});}
}
export const GET=POST;
