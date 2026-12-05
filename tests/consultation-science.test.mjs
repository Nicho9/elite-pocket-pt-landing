import test from "node:test";
import assert from "node:assert/strict";
import {loadConsultation} from "../scripts/load-consultation-module.mjs";
const s=loadConsultation("science"),c=loadConsultation("contracts"),f=loadConsultation("fixtures"),r=loadConsultation("report"),e=loadConsultation("email");
// Future paid-service calculation fixture; deliberately absent from consultation assessments.
const futurePrescription=()=>({...f.newSyntheticAssessment(),nutrition:{basis:"measured",activityFactor:1.5,calorieAdjustment:-300,prescribedKcal:2400,mode:"grams",protein:160,carbohydrate:260,fat:80,nutritionNotes:"",trainingNotes:"",lifestyleNotes:"",followUp:""}});
const fresh=()=>f.newSyntheticAssessment();const near=(actual,expected,tolerance=1e-8)=>assert.ok(Math.abs(actual-expected)<tolerance,`${actual} != ${expected}`);
test("confirmed commercial defaults and independent delivery requirements",()=>{assert.equal(c.consultationService.standardPriceFils,49900);assert.equal(c.consultationService.appointmentMinutes,40);assert.equal(c.consultationService.recordingMinutes,30);assert.equal(c.consultationService.deliverables.length,3);});
for(const [sex,age,weight,height,sum,expected] of [["male",30,80,180,100,[1.0653532,14.634639479188686,11.70771158335095,68.29228841664905,24.691358024691358,1780,1853.632,2002.430345166279]],["female",35,65,165,140,[1.0377268,27.00415947627063,17.55270365957591,47.44729634042409,23.87511478420569,1345.25,1408.268,1543.84051948933]]]){
 test(`independent decimal fixture: ${sex}`,()=>{const a=fresh();Object.assign(a.body,{sex,age,weightKg:weight,heightCm:height});for(const site of c.skinfoldSites)a.body.skinfolds[site]=[sum/7,sum/7];const result=s.bodyComposition(a.body);assert.deepEqual(Array.from(result.errors),[]);const b=result.value,p=s.predictions(a.body,b.fatFreeKg).value;[b.density,b.bodyFatPercent,b.fatKg,b.fatFreeKg,b.bmi,p.mifflin,p.harris,p.cunningham].forEach((v,i)=>near(v,expected[i]));near(b.sumMm,sum);near(b.fmi+b.ffmi,b.bmi);near(b.waistHip,82/98);near(b.waistHeight,82/height);});
}
test("published Roza-Shizgal example",()=>{const a=fresh();Object.assign(a.body,{age:50,weightKg:70,heightCm:170});near(s.predictions(a.body,null).value.harris,1558.132);});
for(const [readings,value] of [[[10,12],11],[[10,12.01,10.4],10.2],[[10,10,10],10],[[10,11,null],10.5]])test(`representative ${JSON.stringify(readings)}`,()=>{const original=structuredClone(readings);near(s.representative(readings).value.mm,value);assert.deepEqual(readings,original);});
for(const readings of [[],[10],[null,10],[0,1],[-1,2],[NaN,10],[Infinity,10],[10,12.01],[10,14,18],[10,12,14]])test(`repeat/incomplete/ambiguous ${String(readings)}`,()=>assert.equal(s.representative(readings).value,null));
test("caliper range is explicit and not silently clamped",()=>{assert.equal(s.representative([60,60],50).value,null);assert.equal(s.representative([10,10],0).value,null);near(s.representative([60,60]).value.mm,60);});
for(const field of ["age","weightKg","heightCm"])for(const value of [null,0,-1,NaN,Infinity])test(`body rejects ${field}=${value}`,()=>{const a=fresh();a.body[field]=value;assert.equal(s.bodyComposition(a.body).value,null);assert.equal(s.predictions(a.body,null).value,null);});
for(const [sex,age] of [["male",17],["male",62],["female",17],["female",56]])test(`JP7 population ${sex} ${age}`,()=>{const a=fresh();a.body.sex=sex;a.body.age=age;assert.equal(s.bodyComposition(a.body).value,null);});
for(const [sex,age] of [["male",18],["male",61],["female",18],["female",55]])test(`JP7 supported age boundary ${sex} ${age}`,()=>{const a=fresh();a.body.sex=sex;a.body.age=age;assert.ok(s.bodyComposition(a.body).value);});
test("missing site and invalid ratios do not become zero",()=>{const a=fresh();a.body.skinfolds.thigh=[null,null];assert.equal(s.bodyComposition(a.body).value,null);const b=fresh().body;b.waistCm=null;b.hipCm=null;assert.equal(s.bodyComposition(b).value.waistHip,null);b.waistCm=0;assert.equal(s.bodyComposition(b).value,null);});
test("invalid calculated values and reversed quadratic branch are rejected",()=>{const a=fresh();for(const site of c.skinfoldSites)a.body.skinfolds[site]=[100,100];assert.equal(s.bodyComposition(a.body).value,null);for(const site of c.skinfoldSites)a.body.skinfolds[site]=[.001,.001];assert.equal(s.bodyComposition(a.body).value,null);});
test("female over-40 caution and Cunningham uncertainty",()=>{const a=fresh();a.body.sex="female";a.body.age=41;assert.ok(s.bodyComposition(a.body).warnings.some(x=>x.includes("40")));assert.equal(s.predictions(a.body,null).value.cunningham,null);assert.equal(s.predictions(a.body,81).value,null);});
for(const [birth,date,expected] of [["1996-06-15","2026-06-14",29],["1996-06-15","2026-06-15",30],["2000-02-29","2026-02-28",25],["2000-02-29","2026-03-01",26]])test(`age ${birth} ${date}`,()=>assert.equal(s.ageOn(birth,date).value,expected));
for(const [birth,date] of [["2026-02-30","2026-03-01"],["2027-01-01","2026-01-01"],["","2026-01-01"],["2000-01-01","bad"]])test(`invalid dates ${birth} ${date}`,()=>assert.equal(s.ageOn(birth,date).value,null));
test("valid synthetic resting window uses only analysis-window average",()=>{const a=fresh();near(s.deviceRmr(a.metabolic).value,1800);a.metabolic.device.averageKcalMin=99;a.metabolic.device.peakKcalMin=200;a.metabolic.device.peakVo2=100;near(s.deviceRmr(a.metabolic).value,1800);});
for(const [field,value] of [["type","practice"],["type","exercise"],["actualDurationSeconds",66],["actualDurationSeconds",null],["analysisStartSeconds",299],["analysisEndSeconds",899],["analysisEndSeconds",1801],["analysisAverageKcalMin",null],["analysisAverageKcalMin",0],["analysisAverageKcalMin",Infinity],["preparationConfirmed",false],["calibrationConfirmed",false],["qualityReviewed",false],["conditions",""],["protocolVersion","unknown"]])test(`RMR quality gate ${field}=${value}`,()=>{const a=fresh();a.metabolic[field]=value;assert.equal(s.deviceRmr(a.metabolic).value,null);});
for(const [field,value] of [["source","unavailable"],["reference",""],["vo2CvPercent",10.01],["vco2CvPercent",null],["vo2CvPercent",-1],["vco2CvPercent",Infinity]])test(`evidence gate ${field}=${value}`,()=>{const a=fresh();a.metabolic.evidence[field]=value;assert.equal(s.deviceRmr(a.metabolic).value,null);});
test("CV boundary and no substrate normalisation",()=>{const a=fresh();a.metabolic.evidence.vo2CvPercent=10;a.metabolic.evidence.vco2CvPercent=10;assert.ok(s.deviceRmr(a.metabolic).value);const snapshot=r.buildSyntheticReport(a);assert.equal(snapshot.device.fatPercent,54);assert.equal(snapshot.device.carbPercent,37);assert.equal(snapshot.device.fatPercent+snapshot.device.carbPercent,91);});
test("signed absolute and percentage differences use prediction denominator",()=>{const x=s.compareEnergy(1800,2000);near(x.signed,-200);near(x.absolute,200);near(x.percentage,-10);assert.equal(s.compareEnergy(null,2000),null);assert.equal(s.compareEnergy(1800,0),null);});
test("nutrition 4/4/9 arithmetic and g/kg",()=>{const a=futurePrescription(),p=s.predictions(a.body,68).value;const n=s.nutrition(a.nutrition,p,1800,80).value;near(n.tdee,2700);near(n.adjusted,2400);near(n.macroKcal,2400);near(n.proteinPercent+n.carbohydratePercent+n.fatPercent,100);assert.equal(n.consistent,true);Object.assign(a.nutrition,{mode:"grams_per_kg",protein:2,carbohydrate:3.25,fat:1});near(s.nutrition(a.nutrition,p,1800,80).value.macroKcal,2400);});
test("unverified measured basis does not silently fall back",()=>{const a=futurePrescription(),p=s.predictions(a.body,68).value;assert.equal(s.nutrition(a.nutrition,p,null,80).value,null);a.nutrition.basis="mifflin";assert.ok(s.nutrition(a.nutrition,p,null,80).value);});
for(const [field,value] of [["protein",null],["fat",-1],["carbohydrate",Infinity],["activityFactor",0],["activityFactor",4],["prescribedKcal",0],["calorieAdjustment",-99999]])test(`nutrition invalid ${field}=${value}`,()=>{const a=futurePrescription();a.nutrition[field]=value;assert.equal(s.nutrition(a.nutrition,null,1800,80).value,null);});
test("inconsistent prescription is retained and flagged",()=>{const a=futurePrescription();a.nutrition.prescribedKcal=2200;const x=s.nutrition(a.nutrition,null,1800,80);assert.equal(x.value.prescribed,2200);assert.equal(x.value.discrepancy,200);assert.equal(x.value.consistent,false);assert.ok(x.warnings.length);});
for(const [kind,value,expected] of [["standard",0,49900],["complimentary",0,0],["percentage",20,39920],["fixed",9900,40000],["custom",60000,60000]])test(`quote ${kind}`,()=>{const q=s.priceQuote(49900,{kind,value}).value;assert.equal(q.standardPriceFils,49900);assert.equal(q.finalPriceFils,expected);assert.equal(q.paymentStatus,expected===0?"not_required":"unpaid");});
for(const [kind,value] of [["percentage",101],["fixed",50000],["custom",-1],["fixed",.5],["custom",Infinity],["unknown",0]])test(`invalid quote ${kind} ${value}`,()=>assert.equal(s.priceQuote(49900,{kind,value}).value,null));
test("report projection excludes all private notes and rejects genuine records",()=>{const a=fresh();assert.doesNotMatch(JSON.stringify(r.buildSyntheticReport(a)),/PRIVATE ADMINISTRATOR NOTE|Synthetic quality review/);a.assessmentId="real-client-assessment";assert.throws(()=>r.buildSyntheticReport(a),/synthetic/);});
test("report raw measurements are copied, not shared with editor",()=>{const a=fresh(),report=r.buildSyntheticReport(a);a.body.skinfolds.chest[0]=999;assert.notEqual(report.raw.skinfolds.chest[0],999);});
test("email sensitive data and marketing require separate permission",()=>{const report=r.buildSyntheticReport(fresh());const html=e.renderResultsEmail(report,{sensitiveSummary:false,encryptedAttachment:false,marketing:false});assert.doesNotMatch(html,/Estimated body fat:|Coach-prescribed intake:|Explore the app<|<script|tracking\.gif/);const summary=e.renderResultsEmail(report,{sensitiveSummary:true,encryptedAttachment:true,marketing:true});assert.match(summary,/Estimated body fat:/);assert.match(summary,/No file is attached/);report.name='<script>alert("x")</script>';assert.doesNotMatch(e.renderResultsEmail(report,{}),/<script>/);});
test("historical version mismatches are not silently compared",()=>{const a=fresh(),b=fresh();assert.equal(s.compatibleHistory(a,b),true);b.versions.body="future";assert.equal(s.compatibleHistory(a,b),false);});
test("overflowing derived body indices and RMR are rejected",()=>{const a=fresh();a.body.heightCm=Number.MIN_VALUE;assert.equal(s.bodyComposition(a.body).value,null);a.metabolic.analysisAverageKcalMin=Number.MAX_VALUE;assert.equal(s.deviceRmr(a.metabolic).value,null);assert.equal(s.compareEnergy(Number.MAX_VALUE,Number.MIN_VALUE),null);near(s.representative([Number.MAX_VALUE,Number.MAX_VALUE]).value.mm,Number.MAX_VALUE,1);});
test("optional vitals validate only present values",()=>{const a=fresh();a.body.restingHeartRate=-1;assert.equal(s.bodyComposition(a.body).value,null);a.body.restingHeartRate=null;a.body.systolic=80;a.body.diastolic=90;assert.equal(s.bodyComposition(a.body).value,null);a.body.systolic=null;a.body.diastolic=null;assert.ok(s.bodyComposition(a.body).value);});
test("raw device validation reports issues without changing observations",()=>{const d=fresh().metabolic.device;d.fatPercent=120;d.carbPercent=37;d.breathCount=1.2;d.peakVo2=-1;const original=structuredClone(d);assert.equal(s.deviceMeasurementIssues(d).length,3);assert.deepEqual(structuredClone(d),original);const a=fresh();assert.equal(s.deviceMeasurementIssues(a.metabolic.device).length,0);});
test("report cannot silently relabel historical calculation versions",()=>{const a=fresh();a.versions.body="unknown";assert.throws(()=>r.buildSyntheticReport(a),/Unknown calculation version/);});
test("skinfold sum survives missing demographics and unsupported body-fat population",()=>{const a=fresh();a.body.heightCm=null;a.body.weightKg=null;a.body.age=80;const report=r.buildSyntheticReport(a);assert.equal(report.body.value,null);near(report.skinfold.value.sumMm,100);near(report.skinfold.value.representatives.chest,12);a.body.skinfolds.thigh=[null,null];assert.equal(s.sumSkinfolds(a.body.skinfolds).value,null);});


function calibreSession(){
  const a=fresh();
  return {
    ...a.metabolic,
    protocolVersion:"calibre-resting-estimate-v2",
    actualDurationSeconds:1800,
    analysisStartSeconds:0,
    analysisEndSeconds:1800,
    analysisAverageKcalMin:1.25,
    evidence:{
      source:"device_window_report",
      reference:"SYNTHETIC CALIBRE SESSION",
      vo2CvPercent:null,
      vco2CvPercent:null
    }
  };
}

test("Calibre v2 accepts reviewed resting estimates without CV data",()=>{
  const r=s.deviceRmr(calibreSession());
  assert.equal(r.value,1800);
  assert.equal(r.errors.length,0);
  assert.ok(r.warnings.includes(
    "Calibre-derived RMR estimate; independent steady-state validation is not established."
  ));
});

for(const [field,value] of [
  ["type","practice"],
  ["type","exercise"],
  ["actualDurationSeconds",66],
  ["actualDurationSeconds",1799],
  ["measuredAt",""],
  ["analysisStartSeconds",-1],
  ["analysisEndSeconds",299],
  ["analysisEndSeconds",1801],
  ["analysisAverageKcalMin",null],
  ["analysisAverageKcalMin",0],
  ["analysisAverageKcalMin",Infinity],
  ["preparationConfirmed",false],
  ["calibrationConfirmed",false],
  ["qualityReviewed",false],
  ["preparation",""],
  ["conditions",""],
  ["calibration",""]
]){
  test(`Calibre v2 rejects ${field}=${value}`,()=>{
    const session=calibreSession();
    session[field]=value;
    assert.equal(s.deviceRmr(session).value,null);
  });
}

test("Calibre v2 rejects missing recording evidence",()=>{
  const session=calibreSession();
  session.evidence.reference="";
  assert.equal(s.deviceRmr(session).value,null);
});

test("Calibre v2 supports a selected plateau",()=>{
  const session=calibreSession();
  session.analysisStartSeconds=600;
  session.analysisEndSeconds=1800;
  session.analysisAverageKcalMin=1.4;
  assert.ok(Math.abs(s.deviceRmr(session).value-2016)<1e-8);
});


test("Calibre accepts shorter reviewed recordings",()=>{
  for(const duration of [600,900,1200,1799]){
    const session=calibreSession();
    session.actualDurationSeconds=duration;
    session.analysisEndSeconds=duration;
    assert.equal(s.deviceRmr(session).value,1800);
  }
});

test("Calibre rejects recordings below ten minutes",()=>{
  const session=calibreSession();
  session.actualDurationSeconds=599;
  session.analysisEndSeconds=599;
  assert.equal(s.deviceRmr(session).value,null);
});

test("Shorter Calibre recordings still require quality review",()=>{
  const session=calibreSession();
  session.actualDurationSeconds=1200;
  session.analysisEndSeconds=1200;
  session.qualityReviewed=false;
  assert.equal(s.deviceRmr(session).value,null);
});
