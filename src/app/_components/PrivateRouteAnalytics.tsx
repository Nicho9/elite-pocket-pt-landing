"use client";
import {Analytics} from '@vercel/analytics/react';
export default function PrivateRouteAnalytics(){return <Analytics beforeSend={event=>{const path=new URL(event.url).pathname;return /^\/(admin\/consultations|account\/consultations|consultations\/register)(\/|$)/.test(path)?null:event;}}/>;}
