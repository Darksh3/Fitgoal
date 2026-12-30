import type { CSSProperties } from "react"
import styles from "./fitgoal-daily.module.css"

const format = (value:number) => value.toLocaleString("pt-BR",{maximumFractionDigits:1})
export function NutritionRing({value,target}:{value:number|null;target:number|null}) {
  if (value===null || target===null || target<=0) return null
  const percent=100*value/target
  return <div className={styles.nutritionRing} style={{"--fill":`${Math.min(100,Math.max(0,percent))}%`} as CSSProperties} role="img" aria-label={`Plano: ${format(percent)}% da meta de calorias registrada`}><div><strong>{format(percent)}%</strong><small>da meta</small></div></div>
}
export function MacroIndicator({value,target,kind}:{value:number|null;target:number|null;kind:"protein"|"carbs"|"fats"}) {
  if (value===null || target===null || target<=0) return null
  const percent=value/target*100
  return <div className={styles.macroTrack} role="img" aria-label={`${format(percent)}% da meta registrada`}><span style={{width:`${Math.min(100,Math.max(0,percent))}%`,background:kind==="protein"?"var(--fg-accent)":kind==="carbs"?"#60A5FA":"#DCA35B"}}/></div>
}
