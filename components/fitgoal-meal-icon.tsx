import { mealIconKind } from "@/lib/meal-icon"

function Sunrise({x=0,y=0}:{x?:number;y?:number}){
  return <g transform={`translate(${x} ${y})`}>
    <path d="M12 9.5 A4.7 4.7 0 0 1 21.4 9.5Z" fill="currentColor" strokeWidth="1"/>
    <path d="M16.7 1.2 V3.1 M9 4.2 11 6 M24.4 4.2 22.4 6 M7.6 9.5 H9.8 M23.6 9.5 H25.8"/>
  </g>
}
function Moon({x=0,y=0}:{x?:number;y?:number}){
  return <path transform={`translate(${x} ${y})`} d="M22.2 2.2 A5 5 0 1 0 28.8 9.2 A5.1 5.1 0 0 1 22.2 2.2Z" fill="currentColor" stroke="none"/>
}
function Plate({night=false}:{night?:boolean}){
  return <>
    <circle cx="15.4" cy={night?18.2:16.5} r="8.4"/>
    <path d={night?"M10.2 17.6 Q11.5 13.1 16.1 12.6":"M10.2 16 Q11.5 11.5 16.1 11"} strokeWidth="1.35"/>
    <path d="M2.6 8.7 V13.3 Q2.6 16 5.2 16 Q7.8 16 7.8 13.3 V8.7 M5.2 8.7 V27.1"/>
    <path d="M28.5 27.1 V8.8 Q25.5 9.2 25.5 15.7 H28.5" fill="currentColor" strokeWidth="1.5"/>
    {night&&<Moon x={-1.2} y={-1.2}/>}
  </>
}
export default function FitGoalMealIcon({name}:{name:unknown}){
  const kind=mealIconKind(name)
  return <svg viewBox="0 0 32 32" width="30" height="30" className="block h-[30px] w-[30px] shrink-0" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" data-meal-icon={kind}>
    {kind==="breakfast"?<>
      <Sunrise x={3} y={-0.5}/>
      <path d="M4.5 16.2 H20.8 V19.7 Q20.6 27 12.7 27 Q4.9 27 4.5 19.7Z M20.8 17.4 H23.2 Q27 17.4 25.6 21.4 Q24.6 23.4 20 23.4 M3.4 28 H23.4"/>
      <path d="M7.9 13.7 Q6.7 12.1 8 10.8 T8.1 7.7 M12.1 13.7 Q10.9 12.1 12.2 10.8 T12.3 7.7 M16 13.7 Q14.8 12.1 16.1 10.8" strokeWidth="1.3"/>
    </>:kind==="morning-snack"?<>
      <path d="M15.9 12.1 C11.5 8.1 5.4 10.1 5.2 16.7 C5 22.8 10.5 28.8 14.2 27.6 Q16 26.6 17.9 27.6 C22 28.8 27 22.8 26.8 16.7 C26.6 10.1 20.4 8.1 15.9 12.1Z M16 11 Q16 7 13.3 4.9"/>
      <path d="M16.6 8.2 Q16.7 2.7 26.1 3.1 Q24.5 9.9 16.6 8.2Z" fill="currentColor" stroke="none"/>
      <path d="M9.2 16 Q9.5 14 11.3 13.7" strokeWidth="1.3"/>
    </>:kind==="lunch"?<Plate/>:kind==="dinner"?<Plate night/>:kind==="afternoon-snack"?<>
      <Sunrise x={3.7} y={-0.5}/>
      <path d="M4.4 17.7 Q5.9 12.5 15.8 12.5 Q25.6 12.5 27.2 17.7Z M4 19.7 Q7.3 18 9.7 20.4 Q12.2 22.7 15 20.1 Q17.9 17.9 20.6 20.2 Q23.2 22.4 27.7 19.7 M4.4 23 H27.2 Q25.6 27.8 21.4 27.8 H10.1 Q5.8 27.8 4.4 23Z"/>
    </>:kind==="supper"?<>
      <Moon x={-1} y={0}/>
      <path d="M4.5 17.3 H26.5 Q25.6 26.8 15.5 27 Q5.4 26.8 4.5 17.3Z M9.5 28 H21.5 M5.4 14.2 Q10.3 11.7 15.6 14.2" />
      <path d="M6.5 3.8 V7.4 M4.7 5.6 H8.3 M13.1 6.8 V9.1 M12 8 H14.2" strokeWidth="1.2"/>
    </>:kind==="pre-workout"||kind==="post-workout"?<>
      <circle cx="13" cy="19" r="8.6"/><path d="M8.2 18.4 Q9.4 14.2 13.5 13.9 M2 28 H24.2"/>
      {kind==="pre-workout"?<path d="M24.6 2 19.8 9.5 H25.4 L21.9 17 30 7.1 H24.9 L27.2 2Z" fill="currentColor" stroke="none"/>:<path d="M21.4 6.7 24.5 10 30 3.6" strokeWidth="2.3"/>}
    </>:<>
      <Plate/>
    </>}
  </svg>
}
