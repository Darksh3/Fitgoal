import { FITGOAL_ORIGIN, SUPPORT_EMAIL, SUPPORT_MAILTO, SUPPORT_WHATSAPP, BUSINESS_CNPJ, BUSINESS_LEGAL_NAME } from "./fitgoal-contact"

function escape(value: string) {
  return value.replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]!))
}

export function transactionalEmail(kind: "verify" | "ready", link: string) {
  const url = new URL(link)
  if (url.protocol !== "https:" || url.username || url.password) throw new Error("Invalid link")
  const verify = kind === "verify"
  const subject = verify ? "Confirme seu e-mail e comece com o FitGoal" : "Seus planos personalizados estão prontos!"
  const title = verify ? "Seu próximo passo começa aqui." : "Tudo pronto para começar."
  const intro = verify ? "Confirme seu endereço de e-mail para proteger seu acesso e continuar seu cadastro." : "Sua rotina de treino e alimentação já está disponível no seu painel FitGoal. Entre com o e-mail e a senha que cadastrou."
  const button = verify ? "Confirmar meu e-mail" : "Acessar meu FitGoal"
  const note = verify ? "Se você não solicitou este cadastro, pode ignorar este e-mail." : "Precisa de ajuda para começar? Nossa equipe está à disposição."
  const html = `<!doctype html><html lang="pt-BR"><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark light"></head><body style="margin:0;padding:0;background:#0e131c;color:#eef3fa;font-family:Arial,Helvetica,sans-serif"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#0e131c"><tr><td align="center" style="padding:24px 12px;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;border:1px solid #344050;border-radius:20px;background:#151e29;"><tr><td style="padding:28px 24px 16px;"><img width="132" alt="FitGoal" src="${FITGOAL_ORIGIN}/images/fitgoal-logo.webp" style="display:block;max-width:132px;height:auto;color:#b5f23d"><div style="height:4px;background:#b5f23d;margin-top:22px;border-radius:4px;"></div></td></tr><tr><td style="padding:14px 24px 24px"><h1 style="font-size:30px;line-height:1.17;margin:0 0 20px;color:#fff">${title}</h1><p style="font-size:16px;line-height:1.65;color:#ccd7e4;margin:0 0 24px;">${intro}</p><table role="presentation" cellspacing="0" cellpadding="0"><tr><td bgcolor="#b5f23d" style="border-radius:10px;"><a href="${escape(url.href)}" style="display:inline-block;padding:17px 25px;font-weight:bold;font-size:16px;color:#121a14;text-decoration:none;">${button} &rarr;</a></td></tr></table><p style="font-size:14px;line-height:1.6;color:#aab8c9;margin:24px 0 0;">${note}</p></td></tr><tr><td style="padding:20px 24px;border-top:1px solid #344050;color:#adbac9;font-size:12px;line-height:1.7;">Equipe FitGoal · <a style="color:#82bdff" href="${SUPPORT_MAILTO}">E-mail</a> · <a style="color:#82bdff" href="${SUPPORT_WHATSAPP}">WhatsApp</a><br>FitGoal | ${BUSINESS_LEGAL_NAME} | CNPJ ${BUSINESS_CNPJ}</td></tr></table></td></tr></table></body></html>`
  return { subject, html, text: `${title}\n\n${intro}\n${button}: ${url.href}\n\n${note}\nSuporte: ${SUPPORT_EMAIL} | ${SUPPORT_WHATSAPP}` }
}
