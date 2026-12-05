import ClientReport from './ClientReport';
export const metadata={title:'Your private consultation report',robots:{index:false,follow:false},referrer:'no-referrer'};
export default async function Page({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<{view?:string}>}){const {id}=await params,{view}=await searchParams;return <ClientReport id={id} pdf={view==='pdf'}/>;}
