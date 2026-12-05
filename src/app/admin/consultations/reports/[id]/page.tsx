import ApprovedReport from '../../_components/ApprovedReport';
export default async function ReportPage({params}:{params:Promise<{id:string}>}){const {id}=await params;return <ApprovedReport id={id}/>;}
