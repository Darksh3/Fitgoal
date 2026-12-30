/** Minimal internal marketing categories. No raw health or contact data returned by these routes. */
const normalize=(value:unknown)=>typeof value==="string"?value.trim().normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[_-]/g," "):""
const genderMap:Record<string,string>={homem:"Masculino",masculino:"Masculino",mulher:"Feminino",feminino:"Feminino",outro:"Outro"}
const bodyMap:Record<string,string>={ectomorfo:"Ectomorfo",mesomorfo:"Mesomorfo",endomorfo:"Endomorfo"}
const experienceMap:Record<string,string>={beginner:"Iniciante",iniciante:"Iniciante",intermediate:"Intermediário",intermediario:"Intermediário",advanced:"Avançado",avancado:"Avançado",nenhuma:"Nenhuma"}
const objectiveMap:Record<string,string>={"perder peso":"Perder peso","ganhar massa":"Ganhar massa","melhorar saude":"Saúde",saude:"Saúde","aumentar resistencia":"Performance",performance:"Performance",definicao:"Definição"}
const mapped=(value:unknown,map:Record<string,string>)=>Object.hasOwn(map,normalize(value))?map[normalize(value)]:null
const numeric=(value:unknown,min:number,max:number)=>{const n=typeof value==="number"?value:typeof value==="string"&&/^\d+(?:[.,]\d+)?$/.test(value.trim())?Number(value.trim().replace(",",".")):NaN;return Number.isFinite(n)&&n>=min&&n<=max?n:null}
export function segmentRecord(lead:Record<string,any>){
  const q=lead.quizData&&typeof lead.quizData==="object"?lead.quizData:lead.quizAnswers&&typeof lead.quizAnswers==="object"?lead.quizAnswers:{}
  const declared=q.goal??q.objectives??lead.goal??lead.primaryGoals??lead.objectives
  const goals=[...new Set((Array.isArray(declared)?declared:[declared]).map(x=>mapped(x,objectiveMap)).filter((v):v is string=>v!==null))]
  const payment=lead.hasPaid===true||["pagou","customer","cliente","payment completed"].includes(normalize(lead.status??lead.stage))?"pagou":
    ["qualified","em progresso","cancelado"].includes(normalize(lead.status??lead.stage))?normalize(lead.status??lead.stage).replace(/ /g,"_"):null
  return {
    age:numeric(q.age??lead.age,18,120),weight:numeric(q.weight??lead.weight,1,1000),imc:numeric(lead.bodyComposition?.imc??q.imc??lead.imc,1,150),
    gender:mapped(q.gender??lead.gender,genderMap),bodyType:mapped(q.bodyType??lead.bodyType,bodyMap),
    objectives:goals,trainingExperience:mapped(q.strengthTraining??q.experience??q.trainingExperience??lead.trainingExperience??lead.strengthTraining,experienceMap),
    paymentStatus:payment,
  }
}
export type SegmentRecord=ReturnType<typeof segmentRecord>
export const distribution=(values:Array<string|null>)=>{const result:Record<string,number>=Object.create(null);for(const value of values){const key=value||"não informado";result[key]=(result[key]||0)+1}return result}
export const average=(values:(number|null)[])=>{const valid=values.filter((n):n is number=>n!==null);return valid.length?Math.round(valid.reduce((a,b)=>a+b,0)/valid.length):null}
export function metric(values:(number|null)[],labels:(n:number)=>string){
  const valid=values.filter((n):n is number=>n!==null)
  return {average:average(valid),min:valid.length?Math.min(...valid):null,max:valid.length?Math.max(...valid):null,distribution:distribution(valid.map(labels))}
}
