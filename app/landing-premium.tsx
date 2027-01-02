"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import {
  Activity, ArrowDown, ArrowRight, ArrowUpRight, Camera, CalendarDays, Check,
  ChevronDown, ChevronRight, CircleHelp, Dumbbell, Flame, Footprints, LayoutGrid,
  Menu, RefreshCw, Salad, Sparkles, Target, TrendingUp, X,
} from "lucide-react"
import { PLAN_CATALOG, type PlanType } from "@/lib/checkout-catalog"
import HalPortrait from "@/components/hal-portrait"
import s from "./landing-premium.module.css"

const chapters = [
  { key: "diet", label: "Alimentação", icon: Salad, heading: "Uma alimentação que cabe na sua vida.", copy: "Seu objetivo, preferências, rotina e restrições fazem parte da criação do plano. Consulte refeições, quantidades e macros, e encontre alternativas quando precisar.", details: ["Refeições e porções personalizadas", "Calorias e macronutrientes por refeição", "Substituição de alimentos e refeições"] },
  { key: "workout", label: "Treino", icon: Dumbbell, heading: "Cada treino tem um propósito.", copy: "Da academia ao treino em casa, organize a semana conforme sua experiência, equipamento e tempo disponível. Saiba quais exercícios fazer e como acompanhar sua ficha.", details: ["Ficha de treino adaptada ao seu perfil", "Séries, repetições e descanso", "Demonstrações nos exercícios disponíveis"] },
  { key: "progress", label: "Evolução", icon: TrendingUp, heading: "Acompanhe o processo, não só a balança.", copy: "Registre sua evolução e envie fotos de progresso para receber observações e sugestões de ajustes. Você decide quais recomendações quer revisar e incorporar.", details: ["Histórico de registros e fotos", "Feedback da IA sobre seu plano", "Revisão de sugestões antes de aplicar"] },
  { key: "iza", label: "Hal", icon: HalPortrait, heading: "Conheça o Hal. Seu assistente fitness.", copy: "Tire dúvidas sobre sua rotina e receba orientações para entender melhor o seu plano. A inteligência artificial ajuda a organizar o caminho, sem substituir acompanhamento profissional.", details: ["Assistência no contexto do seu fitness", "Dicas e explicação do plano", "Conversa sempre que precisar"] },
] as const
type Chapter = typeof chapters[number]["key"]
type Screen = Chapter | "overview"

const navigation = [
  { label: "Como funciona", href: "#como-funciona" },
  { label: "Conheça o app", href: "#recursos" },
  { label: "Planos", href: "#planos" },
]

const faqs = [
  ["Como o FitGoal personaliza meu plano?", "As respostas do quiz fornecem informações sobre seu objetivo, rotina, experiência, preferências alimentares, tempo de treino e outros dados relevantes. A plataforma usa essas informações para gerar uma proposta de alimentação e treino para o seu perfil."],
  ["Preciso frequentar uma academia?", "Não necessariamente. O plano considera o local e os equipamentos que você informa no quiz. Escolha a realidade da sua rotina para receber uma proposta compatível."],
  ["E se eu não gostar de uma refeição ou exercício?", "O aplicativo oferece recursos de substituição e revisão de planos. As sugestões dependem das informações do seu perfil e das alternativas disponíveis."],
  ["Como funciona a análise por fotos?", "Você pode registrar suas fotos de progresso e pedir à IA observações sobre a evolução e sugestões para o plano atual. Fotos não são uma medição clínica da composição corporal; use a análise como informação complementar."],
  ["O FitGoal substitui um nutricionista ou personal trainer?", "Não. O FitGoal é uma ferramenta digital de apoio e organização. Avaliações individuais, condições de saúde, lesões e necessidades clínicas exigem orientação de profissionais habilitados."],
  ["Como faço para assinar?", "Você pode responder ao quiz para começar, ou acessar as opções de assinatura nesta página. O valor e as condições da compra são apresentados no checkout. Consulte também a política de assinatura e de reembolso."],
] as const

const meals = [
  { label: "Almoço", time: "12:30", foods: ["Arroz, feijão", "Frango grelhado", "Legumes"], kcal: "560" },
  { label: "Almoço", time: "12:30", foods: ["Batata assada", "Filé de peixe", "Legumes"], kcal: "560" },
]
const exercises = [
  ["Remada sentada", "3 séries", "10–12 reps"],
  ["Puxada frontal", "3 séries", "10–12 reps"],
  ["Rosca com halteres", "3 séries", "12 reps"],
]
function Logo() {
  return <Link href="/" className={s.logo} aria-label="FitGoal, início"><img src="/brand/logo-primary.svg" width="148" height="44" alt="FitGoal" /></Link>
}

function CTA({ children = "Criar meu plano", className = "" }: { children?: React.ReactNode; className?: string }) {
  return <Link className={`${s.cta} ${className}`} href="/quiz">{children}<ArrowRight size={19} aria-hidden="true" /></Link>
}

function Macros() {
  return <div className={s.macroRow}>{[
    { label: "Proteínas", value: "145 g", color: "#b7f33d", width: 69 },
    { label: "Carboidratos", value: "240 g", color: "#71b6ff", width: 77 },
    { label: "Gorduras", value: "70 g", color: "#edb76c", width: 61 },
  ].map(m => <div className={s.macro} key={m.label}><span>{m.label}</span><strong>{m.value}</strong><div className={s.macroTrack}><i style={{ width: `${m.width}%`, background: m.color }} /></div></div>)}</div>
}

function AppDemo({ screen, onScreen, hero = false }: { screen: Screen; onScreen?: (v: Screen) => void; hero?: boolean }) {
  const [meal, setMeal] = useState(0)
  const [done, setDone] = useState<number[]>([])
  const [period, setPeriod] = useState<"Semana" | "Mês">("Semana")
  const [question, setQuestion] = useState(false)
  const nav = [{ key: "overview", label: "Resumo", icon: LayoutGrid }, ...chapters] as const
  const title = screen === "overview" ? "Seu resumo" : screen === "diet" ? "Minha alimentação" : screen === "workout" ? "Meu treino" : screen === "progress" ? "Minha evolução" : "Converse com o Hal"
  return <div className={`${s.appDemo} ${hero ? s.heroDemo : ""}`}>
    <div className={s.appBar}><div className={s.demoBrand}><img src="/brand/logo-primary.svg" alt="FitGoal" width="92" height="26" /></div><span className={s.demoStatus}><i/> Demonstração</span></div>
    <div className={s.demoBody}>
      <div className={s.demoNav} aria-label="Seções da demonstração">
        {nav.map(({key, label, icon: Icon}) => onScreen ? <button type="button" key={key} aria-pressed={screen === key} onClick={() => onScreen(key)} className={screen === key ? s.demoSelected : ""}><Icon size={15}/><span>{label}</span></button> : <div key={key} className={screen === key ? s.demoSelected : ""}><Icon size={15}/><span>{label}</span></div>)}
      </div>
      <div className={s.demoContent}>
        <div className={s.demoHeading}><div><span>MEU FITGOAL</span><h3>{title}</h3></div><div className={s.demoAvatar}>F</div></div>
        <div key={screen} className={s.demoPane}>
          {(screen === "overview" || screen === "diet") && <>
            <div className={s.calorieCard}>
              <div className={s.ring}><div><Flame size={17}/><strong>2.170</strong><small>kcal</small></div></div>
              <div><span>Plano diário</span><h4>Seu dia em equilíbrio</h4><p>Meta nutricional de exemplo</p></div>
            </div>
            <Macros/>
            <div className={s.demoSectionTitle}><span>{screen === "diet" ? "Refeição sugerida" : "Sua próxima refeição"}</span><small>12:30</small></div>
            <div className={s.mealCard}><div className={s.mealIcon}><Salad size={22}/></div><div><strong>{meals[meal].label}</strong><span>{meals[meal].foods.join(" · ")}</span><small>{meals[meal].kcal} kcal · exemplo</small></div>{screen === "diet" ? <button type="button" onClick={() => setMeal(i => 1-i)} className={s.miniButton} aria-label="Ver outra refeição de exemplo"><RefreshCw size={14}/><span>Trocar</span></button> : <ChevronRight size={18}/>}</div>
            {screen === "overview" && <div className={s.workoutCard}><div className={s.mealIcon}><Dumbbell size={20}/></div><div><strong>Treino de hoje</strong><span>Costas e bíceps</span></div><span className={s.tinyTag}>3 exercícios na prévia</span></div>}
          </>}
          {screen === "workout" && <>
            <div className={s.workoutTop}><div><span>FICHA DE HOJE</span><h4>Costas + bíceps</h4><small>Exemplo de sessão</small></div><Dumbbell size={37}/></div>
            <div className={s.demoSectionTitle}><span>Exercícios</span><small>{done.length}/{exercises.length} concluídos</small></div>
            <div className={s.exerciseList}>{exercises.map(([name, sets, reps],i) => <button type="button" aria-pressed={done.includes(i)} onClick={() => setDone(prev=>prev.includes(i)?prev.filter(n=>n!==i):[...prev,i])} className={s.exercise} key={name}><div className={s.mealIcon}><Dumbbell size={19}/></div><div><strong>{name}</strong><span>{sets} · {reps}</span></div><i className={done.includes(i)?s.checked:s.unchecked}>{done.includes(i)&&<Check size={12}/>}</i></button>)}</div>
            <div className={s.demoNote}><Activity size={16}/> Descanso e orientações na ficha completa.</div>
          </>}
          {screen === "progress" && <>
            <div className={s.progressTop}><div><span>ACOMPANHAMENTO</span><h4>Seus registros</h4></div><div className={s.segment}>{(["Semana","Mês"] as const).map(p=><button type="button" aria-pressed={p===period} className={p===period?s.segmentActive:""} key={p} onClick={()=>setPeriod(p)}>{p}</button>)}</div></div>
            <div className={s.graph}><div className={s.graphLines}><span>4</span><span>3</span><span>2</span><span>1</span></div><div className={s.graphBars}>{(period==="Semana"?[25,50,25,75,50,100,75]:[50,75,50,100]).map((v,i)=><div key={i}><i style={{height:`${v}%`}}/><small>{period==="Semana"?["S","T","Q","Q","S","S","D"][i]:`S${i+1}`}</small></div>)}</div></div>
            <div className={s.demoSectionTitle}><span>Fotos de progresso</span><small>No seu perfil</small></div>
            <div className={s.photoCard}><Camera size={23}/><div><strong>Registrar progresso</strong><span>Compare registros com o tempo.</span></div></div>
            <div className={s.demoNote}><Sparkles size={16}/> Feedback de IA para revisar seu plano.</div>
          </>}
          {screen === "iza" && <>
            <div className={s.izaHeader}><HalPortrait size={45} full/><div><h4>Hal</h4><span>Assistente fitness</span></div></div>
            <div className={s.chatBubble}>Olá! Posso ajudar você a entender sua rotina de treino e alimentação.</div>
            <button type="button" aria-expanded={question} onClick={()=>setQuestion(v=>!v)} className={s.chatQuestion}>Como acompanho minha evolução?<ArrowUpRight size={15}/></button>
            {question && <div className={s.chatBubble}>Registre como você se sente no treino, acompanhe sua consistência e use os registros de progresso para revisar seu plano ao longo do tempo.</div>}
            <div className={s.demoNote}><CircleHelp size={16}/> Conversa ilustrativa, não uma consulta real.</div>
          </>}
        </div>
      </div>
    </div>
    <div className={s.appFoot}><span><i/> Ambiente de demonstração</span><span>Dados fictícios</span></div>
  </div>
}

function Story() {
  const [active, setActive] = useState<Screen>("diet")
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!ref.current || !("IntersectionObserver" in window)) return
    const observer = new IntersectionObserver(entries => {
      const visible = entries.filter(e=>e.isIntersecting).sort((a,b)=>b.intersectionRatio-a.intersectionRatio)
      if (visible[0]) setActive((visible[0].target as HTMLElement).dataset.chapter as Chapter)
    }, { rootMargin: "-30% 0px -35% 0px", threshold: 0 })
    ref.current.querySelectorAll("[data-chapter]").forEach(el=>observer.observe(el))
    return () => observer.disconnect()
  }, [])
  return <section id="recursos" className={s.story}>
    <div className={s.sectionIntro} data-reveal><span className={s.kicker}><i/> POR DENTRO DO FITGOAL</span><h2>Conheça o seu novo<br/> <em>centro de evolução.</em></h2><p>Mais do que uma ficha. Um lugar para planejar, praticar e acompanhar sua rotina.</p></div>
    <div className={s.storyGrid} ref={ref}>
      <div className={s.sticky}>
        <div className={s.storyDevice}><AppDemo screen={active} onScreen={setActive}/></div>
        <div className={s.screenTabs}>{chapters.map(({key,label,icon:Icon})=><button type="button" className={active===key?s.activeTab:""} aria-pressed={active===key} key={key} onClick={()=>setActive(key)}><Icon size={16}/>{label}</button>)}</div>
        <p className={s.caption}>Prévia interativa inspirada na interface do aplicativo. Experimente as abas.</p>
      </div>
      <div className={s.chapterList}>{chapters.map(({key,label,heading,copy,details,icon:Icon}) => <article className={s.chapter} key={key} data-chapter={key}><div className={s.chapterContent} data-reveal><div className={s.chapterLabel}><Icon size={18}/>{label}</div><h3>{heading}</h3><p>{copy}</p><ul>{details.map(t=><li key={t}><Check size={16}/>{t}</li>)}</ul></div><div className={s.mobileDemo}><AppDemo screen={key}/></div></article>)}</div>
    </div>
  </section>
}

function Testimonials() {
  const testimonials = [
  {
    "name": "Pedro Costa",
    "initials": "PC",
    "text": "Como iniciante total, estava perdido. O plano me guiou passo a passo e hoje me sinto confiante na academia.",
    "focus": "Iniciante"
  },
  {
    "name": "Fernanda Lima",
    "initials": "FL",
    "text": "Mesmo com agenda lotada de reuniões, consegui seguir o plano! Os treinos curtos e a dieta prática se encaixaram perfeitamente na minha rotina.",
    "focus": "Rotina de trabalho intensa"
  },
  {
    "name": "Thiago Moreira",
    "initials": "TM",
    "text": "O algoritmo criou um plano perfeito para meus equipamentos limitados.",
    "focus": "Treino em casa"
  }
]
  return <section id="depoimentos" className={s.testimonials}>
    <div className={s.sectionIntro} data-reveal><h2>Experiências com<br/><em>o FitGoal.</em></h2></div>
    <div className={s.testimonialGrid}>
      {testimonials.map(t => <figure key={t.name} className={s.testimonialCard} data-reveal>
        <span aria-hidden="true" className={s.quoteMark}>“</span>
        <blockquote><p>{t.text}</p></blockquote>
        <figcaption><span className={s.testimonialAvatar} aria-hidden="true">{t.initials}</span><div><strong>{t.name}</strong><small>{t.focus}</small></div></figcaption>
      </figure>)}
    </div>
    <p className={s.testimonialNote}>Relatos individuais. Cada experiência é única.</p>
  </section>
}

function Plans() {
  const types: PlanType[] = ["mensal","trimestral","semestral"]
  const brl = (cents: number) => new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(cents/100)
  return <section className={s.pricing} id="planos">
    <div className={s.sectionIntro} data-reveal><span className={s.kicker}><i/> SEU ACESSO</span><h2>Invista em uma rotina<br/><em>que faz sentido para você.</em></h2><p>O mesmo FitGoal. Escolha o período que melhor combina com seus planos.</p></div>
    <div className={s.plans}>{types.map(type=>{const plan=PLAN_CATALOG[type];const months=plan.days/30; const featured=type==="semestral";return <article key={type} className={`${s.plan} ${featured?s.featured:""}`} data-reveal>{featured&&<div className={s.planBadge}><Sparkles size={14}/> Menor valor médio mensal</div>}<span className={s.planName}>{plan.name}</span><div className={s.planPrevious}>Preço anterior <del>{brl(plan.previousAmountCents)}</del></div><div className={s.planPrice}>{brl(plan.amountCents)}</div><p>{plan.days} dias de acesso · {brl(plan.amountCents/months)}/mês em média</p><ul>{["Plano de alimentação personalizado","Ficha de treino personalizada","Acompanhamento de evolução","Assistente Hal"].map(f=><li key={f}><Check size={15}/>{f}</li>)}</ul><Link className={featured?s.cta:s.planButton} href={`/checkout?planKey=${type}`}>Escolher plano<ArrowRight size={17}/></Link></article>})}</div>
    <div className={s.priceNote}>Oferta de lançamento. Valores totais por período. Escolha a forma de contratação no checkout; renovação somente com autorização.</div>
  </section>
}

export default function LandingPremium() {
  const [menu,setMenu]=useState(false)
  const root=useRef<HTMLDivElement>(null)
  const hero=useRef<HTMLDivElement>(null)
  useEffect(()=>{
    if (!root.current || !("IntersectionObserver" in window) || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
    const items=root.current.querySelectorAll<HTMLElement>("[data-reveal]")
    const observer=new IntersectionObserver(entries=>entries.forEach(e=>{if(e.isIntersecting){(e.target as HTMLElement).dataset.visible="true";observer.unobserve(e.target)}}),{rootMargin:"0px 0px -5% 0px",threshold:0.12})
    items.forEach(el=>{if(el.getBoundingClientRect().top<window.innerHeight*.95)el.dataset.visible="true";else el.dataset.animate="true";observer.observe(el)})
    return()=>observer.disconnect()
  },[])
  useEffect(()=>{
    if(!hero.current || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
    const el=hero.current
    let frame=0
    const update=()=>{frame=0;const y=Math.min(Math.max(window.scrollY,0),650); el.style.setProperty("--hero-shift",`${y*.13}px`); el.style.setProperty("--hero-rotate",`${Math.max(0,8-y*.016)}deg`)}
    const onScroll=()=>{if(!frame) frame=requestAnimationFrame(update)}
    window.addEventListener("scroll",onScroll,{passive:true});update()
    return()=>{window.removeEventListener("scroll",onScroll);if(frame)cancelAnimationFrame(frame)}
  },[])
  return <div className={s.landing} ref={root}>
    <a className={s.skip} href="#principal">Pular para o conteúdo</a>
    <header className={s.header}><div className={s.headerInner}><Logo/><nav className={s.nav} aria-label="Navegação principal">{navigation.map(n=><a href={n.href} key={n.href}>{n.label}</a>)}</nav><div className={s.headerActions}><Link href="/login" className={s.login}>Entrar</Link><CTA className={s.headerCTA}>Começar</CTA><button className={s.menuButton} aria-label={menu?"Fechar menu":"Abrir menu"} aria-expanded={menu} aria-controls="landing-menu" onClick={()=>setMenu(v=>!v)}>{menu?<X size={23}/>:<Menu size={23}/>}</button></div></div>
    {menu&&<nav id="landing-menu" className={s.mobileNav} aria-label="Menu móvel">{navigation.map(n=><a key={n.href} href={n.href} onClick={()=>setMenu(false)}>{n.label}</a>)}<Link href="/login">Entrar na minha conta</Link><CTA>Começar meu quiz</CTA></nav>}</header>
    <main id="principal">
      <section className={s.hero} ref={hero}>
        <div className={s.heroAmbient}/><div className={s.heroInner}>
          <div className={s.heroCopy}><span className={s.kicker}><i/> FITNESS INTELIGENTE, DO SEU JEITO</span><h1>Seu objetivo.<br/>Seu ritmo.<br/><em>Seu FitGoal.</em></h1><p>Treino, alimentação e acompanhamento com inteligência artificial. Um plano construído em torno da sua rotina — e não o contrário.</p><div className={s.heroActions}><CTA>Montar meu plano</CTA><a className={s.secondary} href="#recursos">Conhecer o app <ArrowDown size={16}/></a></div><div className={s.heroBenefits}><span><Check size={15}/> Quiz sem custo</span><span><Check size={15}/> Plano personalizado</span></div></div>
          <div className={s.heroVisual}><div className={s.orbit} aria-hidden="true"/><div className={s.heroDevice}><AppDemo screen="overview" hero/></div><div className={s.floatCard}><div className={s.floatIcon}><Target size={23}/></div><div><span>Seu plano</span><strong>Adaptado a você</strong></div></div></div>
        </div>
        <div className={s.heroBottom}><div><Dumbbell size={20}/> Treino personalizado</div><div><Salad size={20}/> Alimentação flexível</div><div><TrendingUp size={20}/> Acompanhamento</div><div><Sparkles size={20}/> Assistência por IA</div></div>
      </section>

      <section className={s.how} id="como-funciona">
        <div className={s.howLead} data-reveal><span className={s.kicker}><i/> PERSONALIZAÇÃO DE VERDADE</span><h2>Não é sobre seguir<br/> um plano qualquer.<br/><em>É sobre o seu.</em></h2><p>Seu objetivo é só o começo. Conhecer a sua realidade é o que permite construir uma rotina mais adequada para você.</p><CTA>Responder ao quiz</CTA></div>
        <div className={s.howSteps}>
          {[{icon:Target,title:"Conte sobre você",text:"Objetivo, experiência, disponibilidade, preferências e restrições. Seu plano começa com suas respostas."},{icon:Sparkles,title:"Receba seu plano",text:"A IA organiza a proposta de alimentação e exercícios com base nas informações do seu perfil."},{icon:CalendarDays,title:"Acompanhe e adapte",text:"Consulte sua rotina, registre o progresso e revise o plano conforme suas necessidades mudarem."}].map(({icon:Icon,title,text},i)=><div className={s.howStep} key={title} data-reveal><div className={s.stepIcon}><Icon size={26}/></div><div><span>0{i+1}</span><h3>{title}</h3><p>{text}</p></div></div>)}
        </div>
      </section>

      <Story/>

      <section className={s.goals} data-reveal>
        <div className={s.goalsCopy}><span className={s.kicker}><i/> DO SEU JEITO</span><h2>Um objetivo.<br/> <em>Diversos caminhos.</em></h2><p>O FitGoal considera o que você quer alcançar e como você vive. Organize seu treino e sua alimentação para construir hábitos de forma consistente.</p><div className={s.objectives}><div><Dumbbell size={21}/> Hipertrofia</div><div><Activity size={21}/> Recomposição corporal</div><div><Footprints size={21}/> Condicionamento</div><div><Target size={21}/> Controle de peso</div></div><CTA>Personalizar minha rotina</CTA></div>
      </section>

      <Testimonials/>

      <Plans/>

      <section className={s.faq}><div data-reveal><span className={s.kicker}><i/> DÚVIDAS FREQUENTES</span><h2>Antes de<br/><em>começar.</em></h2><p>Conheça melhor a plataforma.</p></div><div className={s.faqList}>{faqs.map(([q,a])=><details key={q}><summary>{q}<ChevronDown size={20}/></summary><p>{a}</p></details>)}</div></section>
      <section className={s.finalCTA} data-reveal><div className={s.finalGlow}/><div className={s.finalContent}><span className={s.kicker}><i/> SEU PRÓXIMO PASSO</span><h2>O seu plano<br/> <em>começa agora.</em></h2><p>Responda ao quiz e descubra como o FitGoal pode se adaptar a você.</p><CTA>Começar meu quiz</CTA><Link href="/login" className={s.finalLogin}>Já tenho uma conta <ArrowUpRight size={16}/></Link></div></section>
    </main>
    <footer className={s.footer}><div><Logo/><p>Treino, alimentação e evolução.<br/>Um plano para a sua rotina.</p></div><div className={s.footerLinks}><a href="#como-funciona">Como funciona</a><a href="#recursos">Conheça o app</a><a href="#planos">Planos</a><Link href="/login">Minha conta</Link></div><div className={s.footerLinks}><Link href="/politica-privacidade">Privacidade</Link><Link href="/termos-condicoes">Termos e condições</Link><Link href="/politica-assinatura">Política de assinatura</Link><Link href="/politica-reembolso">Reembolso</Link></div><div className={s.footerBottom}><div className={s.footerIdentity}><span>© {new Date().getFullYear()} FitGoal. Todos os direitos reservados.</span><span>CNPJ: 48.442.391/0001-20</span></div> <span>Ferramenta de apoio à rotina fitness. Não substitui orientação profissional individualizada.</span></div></footer>
  </div>
}
