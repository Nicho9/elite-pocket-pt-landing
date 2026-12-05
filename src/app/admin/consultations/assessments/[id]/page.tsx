import ConnectedAssessmentStudio from '../../_components/ConnectedAssessmentStudio';
export default async function AssessmentPage({params}:{params:Promise<{id:string}>}){const {id}=await params;return <ConnectedAssessmentStudio key={id} assessmentId={id}/>;}
