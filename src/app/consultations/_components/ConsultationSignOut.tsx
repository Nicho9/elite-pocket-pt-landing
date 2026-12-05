"use client";
import {useState} from 'react';
import {createBrowserSupabaseClient} from '../../../lib/supabaseClient';
import {clearConsultationMemory} from '../../../lib/consultations/client';
import styles from '../../admin/consultations/Consultation.module.css';
export default function ConsultationSignOut(){const [error,setError]=useState('');return <><button className={styles.button} onClick={async()=>{const {error}=await createBrowserSupabaseClient().auth.signOut();if(error)setError('Sign-out failed. Please retry.');else clearConsultationMemory();}}>Sign out of this account</button>{error&&<p role="alert">{error}</p>}</>;}
