import { Dumbbell } from "lucide-react"
import { workoutMuscleIcon, type FigureGender, type FigureView, type MuscleIconSpec, type MuscleRegion } from "@/lib/workout-muscle-icon"

// Original, deliberately stylized sports silhouettes. A single accent color is
// inherited from the same themed icon tile as other FitGoal pictograms.
const upperOutline: Record<FigureGender,string> = {
  male:"M19.5 13.4 Q19.5 16 16.5 17 L10.5 19 Q6 20 5.8 25 L3.4 35 2.6 43.5 Q2.6 45.2 4.5 45.6 L7.2 43 9.3 34.2 11.6 28.7 13.7 39.5 13.4 46 H34.6 L34.3 39.5 36.4 28.7 38.7 34.2 40.8 43 43.5 45.6 Q45.4 45.2 45.4 43.5 L44.6 35 42.2 25 Q42 20 37.5 19 L31.5 17 Q28.5 16 28.5 13.4",
  female:"M20 13.4 Q20 16 17 17.4 L12.1 19.4 Q8.2 20.2 7.8 25.3 L5 36 3.4 43.2 Q3.1 45.3 5.3 45.6 L8.3 43 10.6 34.5 13.3 28.5 Q14.9 35 16.5 39.5 L13.8 46 H34.2 L31.5 39.5 Q33.1 35 34.7 28.5 L37.4 34.5 39.7 43 42.7 45.6 Q44.9 45.3 44.6 43.2 L43 36 40.2 25.3 Q39.8 20.2 35.9 19.4 L31 17.4 Q28 16 28 13.4",
  neutral:"M19.7 13.4 Q19.7 16 16.7 17.2 L11.3 19.1 Q7 20.2 6.8 25 L4.3 35 3.2 43.3 Q3 45.3 5 45.6 L7.9 43 10 34.2 12.5 28.7 15.2 39.5 14.4 46 H33.6 L32.8 39.5 35.5 28.7 38 34.2 40.1 43 43 45.6 Q45 45.3 44.8 43.3 L43.7 35 41.2 25 Q41 20.2 36.7 19.1 L31.3 17.2 Q28.3 16 28.3 13.4",
}
const lowerOutline: Record<FigureGender,string> = {
  male:"M13 2.8 Q24 4.2 35 2.8 Q37.5 9 37.9 15 Q38.2 21.5 34.5 28 L33 34 32.3 42.8 34.5 45.5 Q34.7 46.4 32.7 46.4 H27.4 Q25.8 46.4 25.8 44.8 L25.7 36.4 Q25 31.1 24 24 Q23 31.1 22.3 36.4 L22.2 44.8 Q22.2 46.4 20.6 46.4 H15.3 Q13.3 46.4 13.5 45.5 L15.7 42.8 15 34 13.5 28 Q9.8 21.5 10.1 15 Q10.5 9 13 2.8Z",
  female:"M15 2.8 Q24 4.1 33 2.8 Q39.5 9 40.1 15.8 Q39.7 22.2 35.8 28.2 L33.2 34.5 32.5 42.5 34.5 45.4 Q34.8 46.4 32.7 46.4 H27.7 Q26.2 46.4 26.2 45 L26 36.2 Q25 30 24 23.4 Q23 30 22 36.2 L21.8 45 Q21.8 46.4 20.3 46.4 H15.3 Q13.2 46.4 13.5 45.4 L15.5 42.5 14.8 34.5 12.2 28.2 Q8.3 22.2 7.9 15.8 Q8.5 9 15 2.8Z",
  neutral:"M14 2.8 Q24 4.1 34 2.8 Q38.2 9 38.8 15.2 Q38.7 21.7 35.2 28 L33.1 34.2 32.4 42.7 34.5 45.5 Q34.7 46.4 32.7 46.4 H27.5 Q26 46.4 26 44.8 L25.8 36.4 Q25 30.8 24 23.7 Q23 30.8 22.2 36.4 L22 44.8 Q22 46.4 20.5 46.4 H15.3 Q13.3 46.4 13.5 45.5 L15.6 42.7 14.9 34.2 12.8 28 Q9.3 21.7 9.2 15.2 Q9.8 9 14 2.8Z",
}
type RegionProps={region:MuscleRegion;selected:ReadonlySet<MuscleRegion>;paths:readonly string[];scale?:string}
function Pair({region,selected,paths,scale}:RegionProps){
  const highlighted=selected.has(region)
  return <g data-region={region} data-highlighted={highlighted?"true":"false"} fill="currentColor" stroke="none" opacity={highlighted?1:.14}>
    <g transform={scale}>{paths.map(d=><path key={d} d={d}/>)}</g>
    <g transform={`translate(48 0) scale(-1 1)${scale?" "+scale:""}`}>{paths.map(d=><path key={d} d={d}/>)}</g>
  </g>
}
function UpperFigure({gender,view,selected}:{gender:FigureGender;view:FigureView;selected:ReadonlySet<MuscleRegion>}){
  const narrower=gender==="female"?"translate(2.2 0) scale(.91 1)":gender==="neutral"?"translate(1.2 0) scale(.95 1)":undefined
  return <g fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinejoin="round" strokeLinecap="round">
    <path d={upperOutline[gender]}/>
    {gender==="female"&&<path d="M18.5 11.6 Q16 6 20 3.2 Q23 1.1 26.9 2.1 Q31.2 3.8 29.5 10.6 Q30.6 14.1 32.1 17 M19.9 3.2 Q17.7 2 16.8 5 Q14.9 8.5 15.8 12.6 L14.6 16.6" strokeWidth="1.05"/>}
    <path d="M19.6 13.8 Q17.8 11.2 18.1 7.8 Q18.2 3.5 24 3.1 Q29.8 3.5 29.9 7.8 Q30.2 11.2 28.4 13.8 Q24 16.6 19.6 13.8Z"/>
    <Pair region="shoulders" selected={selected} scale={narrower} paths={["M8 21 Q10.1 18.9 14.2 19.5 L13.2 22.7 10.1 27.1 Q7.8 25.4 8 21Z"]}/>
    {view==="front"?<>
      <Pair region="chest" selected={selected} paths={["M13.4 21.5 Q17.8 19.8 23.1 21.8 L23.1 28 Q18.2 30 13.1 27.2 Q12.2 24.2 13.4 21.5Z"]}/>
      <Pair region="back" selected={selected} paths={["M12.2 29 Q13 30.7 15.9 31.5 L15.3 36.2 12.9 32.8Z"]}/>
      <Pair region="biceps" selected={selected} scale={narrower} paths={["M10.4 26.3 Q12.1 28.1 10.6 31.8 L8.5 36 Q6.9 36.2 7.1 34.5 L8.8 28.5Z"]}/>
      <Pair region="triceps" selected={selected} scale={narrower} paths={["M6.8 25.6 L8.6 27.1 6.7 33.7 5.4 35.4 4.9 34.3Z"]}/>
      <Pair region="core" selected={selected} paths={["M18.3 30.8 Q20.8 30.6 23 31.3 V34 H18.1Z","M18.2 35 H23 V38.2 H18.5Z","M18.8 39.2 H23 V44.2 L19.5 42.6Z","M15.7 32.1 L17.4 33.9 17 41.8 15.9 38.2Z"]}/>
    </>:<>
      <Pair region="back" selected={selected} paths={["M17.4 18.2 L23.1 17.1 V25.5 L15.2 22.5Z","M13.4 25 Q17.4 25.9 23.1 28.4 V39.8 Q17.3 37.1 14.7 32.9Z"]}/>
      <Pair region="triceps" selected={selected} scale={narrower} paths={["M8.4 25.5 Q11.7 26.8 10.5 31.1 L8.5 35.2 Q7.1 36.4 6.6 34.7 L7 29.5Z"]}/>
      <Pair region="biceps" selected={selected} scale={narrower} paths={["M6.8 26.3 L8 27.8 6.3 34.2 5.3 34.7 5.1 33.3Z"]}/>
      <Pair region="core" selected={selected} paths={["M17.5 39.1 L23.1 41 V44.6 H16.9Z"]}/>
      <path d="M24 17.5 V39.5" opacity=".65"/>
    </>}
    <Pair region="forearms" selected={selected} scale={narrower} paths={["M5.1 36.7 L7.7 36.1 6.2 41.9 3.9 42.6Z"]}/>
  </g>
}
function LowerFigure({gender,view,selected}:{gender:FigureGender;view:FigureView;selected:ReadonlySet<MuscleRegion>}){
  const wider=gender==="female"?"translate(-1.2 0) scale(1.05 1)":undefined
  return <g fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinejoin="round" strokeLinecap="round">
    <path d={lowerOutline[gender]}/>
    {view==="front"?<>
      <Pair region="quadriceps" selected={selected} scale={wider} paths={["M13.5 8.5 Q18.1 7.8 22.5 10.1 L22.3 23.5 Q20.9 28.2 18.2 29 Q14.9 26.5 12.9 20.5 Q11.9 14.2 13.5 8.5Z"]}/>
      <Pair region="glutes" selected={selected} scale={wider} paths={["M12.2 6.5 L13.6 8.4 Q11.5 12.3 12.3 17.9 L10.8 15.2 Q10.7 10.8 12.2 6.5Z"]}/>
      <Pair region="adductors" selected={selected} paths={["M22.8 12.3 19.6 16.7 20.2 25 23.1 21.4Z"]}/>
      <Pair region="calves" selected={selected} paths={["M16.8 29.9 Q20.2 31 21 33.9 L20 41.9 17.5 42.2Z"]}/>
    </>:<>
      <Pair region="glutes" selected={selected} scale={wider} paths={["M12.5 6.6 Q17.7 4.4 23.1 7.3 V13 Q22 17.8 17 17.3 Q11.3 16.4 11.9 11.3Z"]}/>
      <Pair region="hamstrings" selected={selected} scale={wider} paths={["M13.5 18 Q18.9 19.4 22.4 15.4 L22.3 23.7 Q20.9 28 18.8 28.8 Q15.3 26.6 13.5 18Z"]}/>
      <Pair region="calves" selected={selected} paths={["M16.1 30 Q18.9 29.2 21.1 32.6 Q21.5 38.3 19.9 42.3 H17.5 Q16 36.7 16.1 30Z"]}/>
      <Pair region="adductors" selected={selected} paths={["M22.8 16.7 L20.2 19.2 20.7 25.7 23.1 21.3Z"]}/>
      <path d="M24 4.6 V14.7" opacity=".65"/>
    </>}
    <Pair region="hips" selected={selected} scale={wider} paths={["M11.9 7.2 L13.8 8.1 11.8 17.4 10.8 14Z"]}/>
    <path d="M15.2 29 Q17.1 30.3 19.1 29.4 M28.9 29.4 Q30.9 30.3 32.8 29" opacity=".55"/>
  </g>
}
export function MuscleDiagram({spec}:{spec:Exclude<MuscleIconSpec,{kind:"fallback"}>}) {
  const selected=new Set<MuscleRegion>(spec.regions)
  return <svg viewBox="0 0 48 48" width="42" height="42" fill="none" className="block h-[42px] w-[42px] shrink-0" aria-hidden="true" focusable="false" data-muscle-icon={spec.kind} data-figure={spec.gender} data-view={spec.view} data-part={spec.part} data-muscles={spec.regions.join(",")}>
    {spec.part==="upper"?<UpperFigure gender={spec.gender} view={spec.view} selected={selected}/>:spec.part==="lower"?<LowerFigure gender={spec.gender} view={spec.view} selected={selected}/>:<>
      <g transform="translate(12 0) scale(.5)"><UpperFigure gender={spec.gender} view={spec.view} selected={selected}/></g>
      <g transform="translate(12 23) scale(.5)"><LowerFigure gender={spec.gender} view={spec.view} selected={selected}/></g>
      {spec.kind==="cardio"&&<path d="M24 14.7 C20 12 15.8 16.3 24 22.1 C32.2 16.3 28 12 24 14.7Z" fill="currentColor" stroke="none"/>}
    </>}
  </svg>
}
export default function WorkoutMuscleIcon({day,gender}:{day:Parameters<typeof workoutMuscleIcon>[0];gender:unknown}){
  const spec=workoutMuscleIcon(day,gender)
  return spec.kind==="fallback"?<Dumbbell className="h-5 w-5" aria-hidden="true" data-muscle-icon="fallback"/>:<MuscleDiagram spec={spec}/>
}
