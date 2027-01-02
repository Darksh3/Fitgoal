"use client"

import { useState, useEffect, useRef, type KeyboardEvent, type PointerEvent, type CSSProperties } from "react"
import styles from "./premium-controls.module.css"

const months = ["Janeiro","Fevereiro","Março","Abril","Maio","Junho","Julho","Agosto","Setembro","Outubro","Novembro","Dezembro"]
const LB = 2.20462
export function ageFromBirthDate(year:number, month:number, day:number, today=new Date()):number {
  const d = new Date(year,month-1,day)
  if(d.getFullYear()!==year || d.getMonth()!==month-1 || d.getDate()!==day) return 0
  const age=today.getFullYear()-year-Number(today.getMonth()+1<month || (today.getMonth()+1===month && today.getDate()<day))
  return age>=16 && age<=80 ? age : 0
}
function decimal(raw:string):string {return raw.trim().replace(",",".")}
function validDecimal(raw:string):boolean {return /^\d+(?:\.\d*)?$|^\.\d+$/.test(raw)}
export function normalizeHeightInput(raw:string,unit:"cm"|"m"="cm"):string {
  const n=decimal(raw)
  if(!validDecimal(n))return ""
  const num=Number(n), isMeters=unit==="m" || num<=2.5
  const cm=isMeters?Number((num*100).toFixed(10)):num
  return cm>=50 && cm<=250 ? isMeters?String(cm):n : ""
}
export function canonicalWeightInput(raw:string,unit:"kg"|"lb"="kg"):string {
  const n=decimal(raw)
  if(!validDecimal(n))return ""
  const num=Number(n), factor=unit==="lb"?LB:1
  if(num<factor || num>500*factor)return ""
  const kg=num/factor
  return unit==="lb"?String(kg):n
}

function Wheel({field,label,values,value,onChange}:{field:string,label:string,values:{name:string,value:number}[],value:number,onChange:(n:number)=>void}){
 const ref=useRef<HTMLDivElement>(null)
 const scrollTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined)
 useEffect(()=>{const i=values.findIndex(o=>o.value===value);const el=ref.current; if(i>=0&&el)el.scrollTop=i*(el.querySelector<HTMLElement>(".wheel-item")?.offsetHeight||44);return()=>clearTimeout(scrollTimer.current)},[value,values.length])
 return <div className={"birth-wheel wheel-"+field} ref={ref} role="listbox" aria-label={label} aria-activedescendant={"dob-"+field+"-"+value} tabIndex={0}
 onScroll={e=>{const el=e.currentTarget;clearTimeout(scrollTimer.current);scrollTimer.current=setTimeout(()=>{const row=el.querySelector<HTMLElement>(".wheel-item")?.offsetHeight||44;const i=Math.round(el.scrollTop/row);const v=values[i]?.value;if(v!==undefined&&v!==value)onChange(v)},100)}}
 onKeyDown={e=>{const direction=e.key==="ArrowUp"?-1:e.key==="ArrowDown"?1:e.key==="PageUp"?-5:e.key==="PageDown"?5:0;if(direction||e.key==="Home"||e.key==="End"){e.preventDefault();const i=values.findIndex(o=>o.value===value);onChange(values[e.key==="Home"?0:e.key==="End"?values.length-1:Math.max(0,Math.min(values.length-1,i+direction))].value)}}}>
 {values.map(o=><button type="button" tabIndex={-1} role="option" id={"dob-"+field+"-"+o.value} aria-selected={o.value===value} className={"wheel-item"+(o.value===value?" selected":"")} key={o.value} onClick={()=>onChange(o.value)}>{o.name}</button>)}</div>
}
export function AgeWheel({age,onAge}:{age:number,onAge:(n:number)=>void}){
 const now=new Date(),initialAge=age>=16&&age<=80?age:28
 const [month,setMonth]=useState(now.getMonth()+1),[year,setYear]=useState(now.getFullYear()-initialAge)
 const [day,setDay]=useState(Math.min(now.getDate(),new Date(year,month,0).getDate()))
 const [manual,setManual]=useState(age>=16&&age<=80?String(age):"")
 const maxDay=new Date(year,month,0).getDate()
 function pick(y:number,m:number,d:number){d=Math.min(d,new Date(y,m,0).getDate());setYear(y);setMonth(m);setDay(d);const result=ageFromBirthDate(y,m,d);setManual(result?String(result):"");onAge(result)}
 const years=Array.from({length:66},(_,i)=>({name:String(now.getFullYear()-16-i),value:now.getFullYear()-16-i}))
 return <div className="age-picker"><div className="age-wheel-labels"><span>DIA</span><span>MÊS</span><span>ANO</span></div><div className="age-wheel-frame"><div className="wheel-highlight"/>
 <Wheel field="day" label="Dia" values={Array.from({length:maxDay},(_,i)=>({value:i+1,name:String(i+1).padStart(2,"0")}))} value={day} onChange={v=>pick(year,month,v)}/>
 <Wheel field="month" label="Mês" values={months.map((name,i)=>({name,value:i+1}))} value={month} onChange={v=>pick(year,v,day)}/>
 <Wheel field="year" label="Ano" values={years} value={year} onChange={v=>pick(v,month,day)}/>
 </div><div className="age-result"><span>IDADE CALCULADA</span><strong className={styles.ageInline}>
 <input aria-label="Idade em anos (16 a 80)" inputMode="numeric" value={manual} placeholder="—" onChange={e=>{const v=e.target.value.replace(/\D/g,"");setManual(v);const n=Number(v);onAge(n>=16&&n<=80?n:0);if(n>=16&&n<=80){setYear(now.getFullYear()-n);setMonth(now.getMonth()+1);setDay(Math.min(now.getDate(),new Date(now.getFullYear()-n,now.getMonth()+1,0).getDate()))}}}/>
 {manual&&<span> anos</span>}</strong><small>{age>=16&&age<=80?"Somente a idade será utilizada.":"Ajuste a roleta ou confirme a data selecionada."}</small></div><button className="secondary age-use-wheel" type="button" onClick={()=>pick(year,month,day)}>Usar data selecionada</button></div>
}
function UnitToggle({units,unit,onChange}:{units:string[],unit:string,onChange:(v:string)=>void}){return <div className="mini-unit height-unit-toggle">{units.map(v=><button type="button" className={unit===v?"on":""} aria-pressed={unit===v} key={v} onClick={()=>onChange(v)}>{v}</button>)}</div>}
export function HeightRuler({height,gender,onHeight}:{height:string,gender?:string,onHeight:(v:string)=>void}){
 const [unit,setUnit]=useState<"cm"|"m">("cm")
 const [raw,setRaw]=useState(height||"")
 const cm=Number(height)||0,val=Math.max(50,Math.min(210,cm||170))
 function changeUnit(v:string){const next=v as "cm"|"m";setUnit(next);setRaw(cm?next==="m"?String(cm/100):height:"")}
 function change(rawValue:string){setRaw(rawValue);onHeight(normalizeHeightInput(rawValue,unit))}
 function choose(n:number){change(unit==="m"?String(n/100):String(n))}
 const female=gender==="female"||gender==="feminino"||gender==="mulher"
 return <div className="screen-height"><section className="height-ruler-card"><div className="height-top"><div><div className="height-kicker">ALTURA</div><strong>{cm?unit==="m"?String(cm/100):height:"—"}</strong> <span>{unit}</span></div><UnitToggle units={["cm","m"]} unit={unit} onChange={changeUnit}/></div>
 <div className="height-scene" style={{"--height-pct":val/210*100+"%"} as CSSProperties}><div className="height-person"><div className="height-person-art"><img draggable={false} alt="" className="height-model" src={female?"/images/wbody.webp":"/images/body.webp"}/></div><div className="height-marker"><span>{Math.round(val)} cm</span></div></div>
 <div className="vertical-ruler">{Array.from({length:22},(_,i)=><i key={i} className={i%5===0||i===21?"major":""} style={{bottom:i*10/210*100+"%"}}/>)}{[210,180,150,100,50].map(v=><span key={v} style={{bottom:v/210*100+"%"}}>{v}</span>)}<input type="range" min={50} max={210} step={1} value={val} aria-label="Ajustar altura na régua, de 50 a 210 centímetros" onChange={e=>choose(Number(e.target.value))}/></div></div>
 <div className="height-control"><button type="button" aria-label="Diminuir altura" onClick={()=>choose(Math.max(50,(cm||170)-1))}>−</button><input value={raw} onChange={e=>change(e.target.value)} aria-label={"Altura em "+unit} placeholder="Digite" inputMode="decimal" autoComplete="off"/><span>{unit}</span><button type="button" aria-label="Aumentar altura" onClick={()=>choose(Math.min(250,(cm||170)+1))}>+</button></div>
 <p className="height-hint">{cm>210?"Régua até 210 cm · altura digitada mantida.":"Arraste a régua até 210 cm ou digite a altura exata."}</p></section></div>
}
function WeightDial({label,value,unit,onChange,target=false}:{label:string,value:string,unit:"kg"|"lb",onChange:(v:string)=>void,target?:boolean}){
 const converted=value?unit==="lb"?String(Number(value)*LB):value:""
 const [raw,setRaw]=useState(converted),prevUnit=useRef(unit)
 useEffect(()=>{if(prevUnit.current!==unit){prevUnit.current=unit;setRaw(value?unit==="lb"?String(Number(value)*LB):value:"")}},[unit,value])
 function change(v:string){setRaw(v);onChange(canonicalWeightInput(v,unit))}
 const factor=unit==="lb"?LB:1, num=(Number(value)||70)*factor,base=Math.round(num/5)*5,step=unit==="lb"?1:.5
 const start=useRef<{x:number,y:number,n:number,moved:boolean}|null>(null)
 function choose(v:number){change(String(Math.max(factor,Math.min(500*factor,Math.round(v/step)*step))))}
 function pointerDown(e:PointerEvent<HTMLDivElement>){if(e.button!==0)return;e.currentTarget.setPointerCapture(e.pointerId);start.current={x:e.clientX,y:e.clientY,n:num,moved:false};e.preventDefault()}
 function pointerMove(e:PointerEvent<HTMLDivElement>){if(!start.current)return;const dx=e.clientX-start.current.x,dy=e.clientY-start.current.y,d=Math.abs(dx)>=Math.abs(dy)?-dx:-dy;if(Math.abs(d)>4)start.current.moved=true;if(start.current.moved)choose(start.current.n+d/12*step)}
 function key(e:KeyboardEvent<HTMLDivElement>){const d=["ArrowRight","ArrowUp"].includes(e.key)?1:["ArrowLeft","ArrowDown"].includes(e.key)?-1:0;if(d||e.key==="Enter"||e.key===" "){e.preventDefault();choose(num+d*step)}}
 const id=target?"goal":"current"
 return <section className={"weight-panel v10-scale"+(target?" goal-weight":"")}><label className="weight-label" htmlFor={"measure-"+id}><span>{label}</span></label>
 <div className="scale-window" role="slider" tabIndex={0} aria-label={"Ajustar "+label.toLowerCase()} aria-valuemin={factor} aria-valuemax={500*factor} aria-valuenow={value?num:undefined} aria-valuetext={value?num+" "+unit:"Peso ainda não informado"} onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={()=>{if(start.current&&!start.current.moved)choose(start.current.n);start.current=null}} onPointerCancel={()=>start.current=null} onLostPointerCapture={()=>start.current=null} onKeyDown={key}>
 <svg viewBox="0 0 180 72" aria-hidden="true"><defs><clipPath id={"scaleClip-"+id}><rect x="2" y="2" width="176" height="68" rx="10"/></clipPath><linearGradient id={"scaleShade-"+id}><stop offset="0" stopColor="#10181b"/><stop offset=".22" stopColor="#10181b" stopOpacity="0"/><stop offset=".78" stopColor="#10181b" stopOpacity="0"/><stop offset="1" stopColor="#10181b"/></linearGradient></defs><g clipPath={"url(#scaleClip-"+id+")"}><path d="M13 61 A93 93 0 0 1 167 61" fill="none" stroke="#e6f1e42e" strokeWidth="1.2"/><g className="scale-ticks" style={{transform:"rotate("+(-(num-base)*5.4)+"deg)"}}>
 {Array.from({length:81},(_,i)=>{const k=i-40,v=base+k*.5,major=Math.abs(v%5)<.0001,whole=Math.abs(v%1)<.0001;if(v<=0||v>500*factor)return null;return <g key={i} transform={"rotate("+(k*2.7)+" 90 115)"}><line x1="90" x2="90" y1="22" y2={major?37:whole?33:29} stroke={major?"#f5f8fc":whole?"#9eada7":"#63746e"} strokeWidth={major?1.5:whole?1.15:.7} strokeLinecap="round"/>{major&&<text x="90" y="47" fill="#d6dfd9" fontSize="10" fontFamily="Inter,sans-serif" textAnchor="middle">{v}</text>}</g>})}</g><rect width="180" height="72" fill={"url(#scaleShade-"+id+")"} pointerEvents="none"/></g><path d="M90 10V39" stroke="var(--main-green,#b5f23d)" strokeWidth="2.4" strokeLinecap="round"/><circle cx="90" cy="40" r="3.1" fill="var(--main-green,#b5f23d)"/></svg><small className="scale-hint">Arraste para ajustar</small></div>
 <div className="weight-value"><button type="button" aria-label={"Diminuir "+label} onClick={()=>choose(num-step)}>−</button><input id={"measure-"+id} aria-label={label+" em "+unit} inputMode="decimal" placeholder="—" value={raw} onChange={e=>change(e.target.value)} autoComplete="off"/><span>{unit}</span><button type="button" aria-label={"Aumentar "+label} onClick={()=>choose(num+step)}>+</button></div></section>
}
export function WeightScales({weight,targetWeight,onWeight,onTargetWeight}:{weight:string,targetWeight:string,onWeight:(v:string)=>void,onTargetWeight:(v:string)=>void}){
 const [unit,setUnit]=useState<"kg"|"lb">("kg")
 const delta=weight&&targetWeight?Math.abs(Number(targetWeight)-Number(weight)):0
 return <div className="screen-weights"><div className="weights-unit-wrap"><span>UNIDADE</span><UnitToggle units={["kg","lb"]} unit={unit} onChange={v=>setUnit(v as "kg"|"lb")}/></div><div className="weights-pair v10-scales"><WeightDial label="Peso atual" value={weight} unit={unit} onChange={onWeight}/><WeightDial label="Peso desejado" value={targetWeight} unit={unit} onChange={onTargetWeight} target/></div><p className="scale-delta">{weight&&targetWeight?delta.toLocaleString("pt-BR",{maximumFractionDigits:2})+" kg de diferença":""}</p><p className="weight-disclaimer"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10v1"/></svg><span>Referências escolhidas por você, sem avaliação automática.</span></p></div>
}
export type MeasuresStepProps={part:"age"|"height"|"weights",age:number,height:string,weight:string,targetWeight:string,gender?:string,onAge:(n:number)=>void,onHeight:(v:string)=>void,onWeight:(v:string)=>void,onTargetWeight:(v:string)=>void}
export function MeasuresStep(p:MeasuresStepProps){return p.part==="age"?<AgeWheel age={p.age} onAge={p.onAge}/>:p.part==="height"?<HeightRuler height={p.height} gender={p.gender} onHeight={p.onHeight}/>:<WeightScales weight={p.weight} targetWeight={p.targetWeight} onWeight={p.onWeight} onTargetWeight={p.onTargetWeight}/>}
export type CalendarStepProps={trainingDays:string,days:number[],onDaysChange:(days:number[])=>void,workoutTime:string,equipment:string[]}
export function CalendarStep({days,onDaysChange,trainingDays,workoutTime,equipment}:CalendarStepProps){
 const timeLabel=({"15-30":"15–30 min","30-45":"30–45 min","45-60":"45–60 min","60+":"Mais de 60 min"} as Record<string,string>)[workoutTime]||workoutTime||"A definir"
 const equipmentLabel=equipment.map(value=>({"gym":"Academia completa","dumbbells":"Halteres","bodyweight":"Apenas peso corporal"} as Record<string,string>)[value]||value).join(" · ")||"A definir"

 const weekdays=["Seg","Ter","Qua","Qui","Sex","Sáb","Dom"],count=days.length||Number(trainingDays)||0
 return <div className="screen-calendar"><div className="calendar-notebook"><div className="notebook-loops" aria-hidden="true">{Array.from({length:8},(_,i)=><i key={i}/>)}</div><div className="calendar-notebook-title"><div><span>MINHA ROTINA</span><h2>Minha semana.</h2></div><img src="/brand/symbol-lime.svg" alt="" aria-hidden="true"/></div>
 <div className="week-grid">{weekdays.map((d,i)=><button className={"day"+(days.includes(i)?" selected":"")} key={d} type="button" aria-pressed={days.includes(i)} aria-label={d} onClick={()=>onDaysChange(days.includes(i)?days.filter(x=>x!==i):[...days,i].sort((a,b)=>a-b))}>{d}<span><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round"><path d="m4 12 5 5L20 6"/></svg></span></button>)}</div><div className="notebook-bottom"><span>{count} {count===1?"dia escolhido":"dias escolhidos"}</span><span>Seu ritmo, seu caminho</span></div></div>
 <div className="routine-mini-summary"><div><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5"><circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/></svg><span><small>Tempo por treino</small><b>{timeLabel}</b></span></div><div><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M6 8v8M3 9v6m3-3h12m0-4v8m3-7v6"/></svg><span><small>Equipamentos</small><b>{equipmentLabel}</b></span></div></div></div>
}
