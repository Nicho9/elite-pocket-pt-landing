import { dayLabel, type Entry, goals, localDate, meals as mealTypes, nextDay, type Profile, type Report, round, summary } from "./diary";

// Adapt Mike/4 to two days. Only compare logged values. The weekly protein-gap
// rule needs five days, and progress claims need prior comparable observations.
export function buildReport(p: Profile, entries: Entry[]): Report {
  const days = [summary(entries, 0), summary(entries, 1)];
  const regular = days.every((d) => new Set(d.food.map((m) => m.time)).size >= 3);
  const training = days.flatMap((d) => d.exercise);
  const hardest = training.slice().sort((a, b) => b.rpe - a.rpe || b.minutes - a.minutes)[0];
  // Several catalogue items recorded together are one eating occasion.
  const meals = days.flatMap((d) =>
    d.food.filter((m, i, rows) => rows.findIndex((x) => x.time === m.time && x.meal === m.meal) === i).map(
      (m) => {
        const items = d.food.filter((x) => x.time === m.time && x.meal === m.meal).flatMap((x) => x.items);
        return {
          ...m,
          items,
          protein: round(items.reduce((s, x) => s + x.protein_g, 0)),
          carbs: round(items.reduce((s, x) => s + x.carbs_g, 0)),
        };
      },
    )
  );
  const ranked = meals.slice().sort((a, b) => b.protein - a.protein);
  const peak = ranked[0], light = ranked[ranked.length - 1];
  const familiar = peak.items.slice().sort((a, b) => b.protein_g - a.protein_g)[0];
  // Store only the evidence needed to render both the diary and its email.
  // A diary submitted immediately covers two recent days with no supplied calendar dates.
  const dates = nextDay(p.start) > localDate(p.zone)
    ? ["Day 1", "Day 2"]
    : days.map((_, i) => dayLabel(nextDay(p.start, i)));
  const activity=training.map(({day,title,time,minutes,rpe})=>({day,title,time,minutes,rpe}));
  const minutes=days[0].minutes+days[1].minutes;
  const nutrients=([
    ["kcal","Energy","kcal"],["protein","Protein","g"],["carbs","Carbs","g"],
    ["fat","Fat","g"],["fibre","Fibre","g"]
  ] as const).map(([key,label,unit])=>{
    const values=days.map(day=>day[key]);
    const [a,b]=values;
    return {label,unit,values,average:a===null||b===null?null:round((a+b)/2)};
  }).filter(row=>row.values.some(n=>n!==null));
  const protein=mealTypes.map(label=>({
    label, values:days.map(day=>{
      const items=day.food.filter(m=>m.meal===label).flatMap(m=>m.items);
      return items.length?round(items.reduce((total,item)=>total+item.protein_g,0)):null;
    })
  })).filter(row=>row.values.some(v=>v!==null));
  const showDistribution=protein.length>1&&days.some(day=>new Set(day.food.map(m=>m.meal)).size>1)&&peak.protein>0;
  const topMeal=protein.reduce((top,row)=>
    Math.max(...row.values.map(n=>n??0))>Math.max(...top.values.map(n=>n??0))?row:top
  );
  const topDay=(topMeal.values[1]??0)>(topMeal.values[0]??0)?1:0;
  const goal=goals[p.goal];
  const focus=p.goal==="muscle-gain"?"supporting strength training and recovery":
    p.goal==="fat-loss"?"finding satisfying meals you can repeat while maintaining training quality":
    "fuelling your more demanding sessions and recovering between them";
  const sections=[{
    heading:"Executive summary",
    body:  "For "+goal.toLowerCase()+", focus on "+focus+". "+
      (!regular?"The food record is brief, so check for missing meals before changing portions.":
      showDistribution&&peak.protein-light.protein>=15?
      "Your "+topMeal.label.toLowerCase()+" entries accounted for "+topMeal.values[topDay]+" g of the "+days[topDay].protein+" g of protein you logged on day "+(topDay+1)+". Try spreading some of that protein across the day.":
      "You recorded "+meals.length+" meals and snacks. Compare how these meals fit around your usual routine.")
  }];
  const gap=round(Math.abs(days[0].kcal-days[1].kcal));
  sections.push({heading:"Your recorded daily average",body:
    "You logged an average of "+nutrients[0].average+" kcal per day. "+
    (gap>0?"Day "+(days[0].kcal>days[1].kcal?"one":"two")+" was higher by "+gap+" kcal. ":"Your recorded energy was the same on both days. ")+
    (gap>0?"Compare the portions and extras you logged on each day before adjusting your intake.":"Keep recording typical days before making changes.")
  });
  const label = (m: Pick<typeof peak, "meal" | "day" | "time">) =>
    m.meal.toLowerCase() + " at " + m.time + " on day " + (m.day + 1);
  const actions: string[] = [];
  if (peak.protein > 0) {
    sections.push({
      heading: "Where your protein came from",
      body: "Your " + label(peak) + " supplied " + peak.protein + " g of protein, including " +
        familiar.protein_g + " g from " + familiar.food_name + " (" + familiar.portion + "). " +
        (peak.protein > light.protein
          ? "Your " + label(light) + " supplied " + light.protein + " g."
          : "Both days included similar amounts per recorded meal."),
    });
    actions.push(
      regular && peak.protein >= light.protein + 15 && familiar.protein_g >= 10
        ? "Next time you have " + familiar.food_name.toLowerCase() + ", save a little for a lighter meal like your " + label(light) +
          ". This gives you another opportunity to support recovery without increasing your daily total."
        : "Use your " + label(peak) +
          " as a reference. When you plan tomorrow’s meals, identify the protein source in each so that you have regular opportunities to support muscle recovery.",
    );
  } else {actions.push(
      "Check that your entries include the portions and protein values from the food labels. There is too little information here to judge your protein intake.",
    );}
  if (hardest) {

    sections.push({
      heading: "Exercise and recovery",
      body: "You logged " + minutes + " minutes across " + training.length +
        (training.length === 1 ? " session. " : " sessions. ") + hardest.title + " took " + hardest.minutes +
        " minutes at an effort of " + hardest.rpe + "/10. " + (hardest.rpe >= 7
          ? "That was one of the more demanding parts of this diary. Pay attention to how you recover before repeating it."
          : "Use that effort rating as a starting point for comparing similar sessions."),
    });
    const mins = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
    const finish = mins(hardest.time) + hardest.minutes;
    const after = meals.find((m) => m.day === hardest.day && mins(m.time) >= finish);
    if (after) {
      sections.at(-1)!.body += " Your first recorded meal after that session was " + label(after) +
        ", with " + after.carbs + " g carbohydrate and " + after.protein + " g protein.";
    }
    actions.push(
      hardest.rpe >= 7 || hardest.minutes >= 60
        ? "Plan a meal with carbohydrate and protein after your next " + hardest.title + " session. " +
          (after ? "Use the portions you logged at " + after.time + " on day " + (after.day + 1) + " as a starting point. " : "") +
          "Carbohydrate helps replace the fuel you used and protein supports muscle repair."
        : "Repeat " + hardest.title +
          " at a similar duration when it fits your routine. Compare how it feels at the same pace or load before increasing the difficulty.",
    );
  } else {
    sections.push({
      heading: "Exercise and recovery",
      body: "There are no recorded sessions to compare with your usual " + p.sessionsPerWeek +
        " sessions per week. These may have been rest days.",
    });
    actions.push(
      p.sessionsPerWeek
        ? "Choose a typical training day next time and record the effort and the meals either side of it. This makes it easier to relate your food choices to training."
        : "Choose a comfortable activity you enjoy and set aside a regular time for it. Keep the first session manageable enough to repeat.",
    );
  }
  if (!regular) {
    actions.push(
      "On the next two typical days, include drinks, cooking oils, sauces and snacks. These can account for a meaningful part of your recorded energy.",
    );
  } else if (p.goal === "fat-loss") {
    actions.push(
      "Note how hungry you feel a couple of hours after your " + label(peak) +
        ". Compare it with another meal before deciding which portions to change.",
    );
  } else {actions.push(
      "Repeat a similar pair of days next week and note how your energy feels. Compare like sessions before judging a change in performance.",
    );}
  return {title:p.name.split(" ")[0]+", your two-day review",dates,goal,nutrients,
    protein:showDistribution?protein:[],activity,minutes,sections,actions:[actions[0],actions[1],actions[2]]};
}
