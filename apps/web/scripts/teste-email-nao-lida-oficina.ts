// Teste das REGRAS do e-mail "mensagem do cliente sem ler ha 15 min" a OFICINA (dono 28/11, ponto 5; migracao 120)
// e da regra "push so para a dona" (ponto 4), sem banco nem envio: quem recebe, pedido fechado, sem e-mail, conta
// excluida/de teste, link curto neutro, textos nos 6 idiomas (sem texto da mensagem, sem precos/"gratis"/promessas)
// e desenha os e-mails (HTML) para conferir a olho.
//
//   npx tsx scripts/teste-email-nao-lida-oficina.ts [pasta-dos-html]
// (o fluxo com banco - 15 min, 1 e-mail por rajada, so depois de ler - esta em scripts/teste-nao-lida-oficina-banco.ts)
import fs from 'node:fs';
import path from 'node:path';
import {
  decidirEmailNaoLida, linkConversaOficina, montarEmailNaoLida, MINUTOS_SEM_LER, JANELA_HORAS_NAO_LIDA,
  STATUS_SEM_EMAIL_NAO_LIDA, type DadosDecisaoNaoLida,
} from '../src/lib/email-mensagem-nao-lida-oficina-regras';
import { TEXTOS_EMAIL_NAO_LIDA } from '../src/lib/email-mensagem-nao-lida-oficina-textos';
import { aplicarIdentidade } from '../src/lib/email-marca';
import { pushSoDaDonaBloqueia } from '../src/lib/push-equipe';

let falhas = 0, oks = 0;
function confere(nome: string, obtido: unknown, esperado: unknown) {
  const ok = JSON.stringify(obtido) === JSON.stringify(esperado);
  if (ok) oks++; else falhas++;
  console.log(`${ok ? 'ok  ' : 'FALHA'} ${nome}${ok ? '' : ` - obtido ${JSON.stringify(obtido)}, esperado ${JSON.stringify(esperado)}`}`);
}

// ---- constantes do dono ----
confere('15 minutos sem ler', MINUTOS_SEM_LER, 15);
confere('janela de 24 h (mensagem velha nao dispara)', JANELA_HORAS_NAO_LIDA, 24);

// ---- decisao ----
const base: DadosDecisaoNaoLida = { numero: 100170, statusPedido: 'em_orcamento', oficinaAtiva: true, email: 'dona@oficina.ee', ativo: true, contaTeste: false };
const motivo = (d: Partial<DadosDecisaoNaoLida>) => { const r = decidirEmailNaoLida({ ...base, ...d }); return r.enviar ? 'envia' : r.motivo; };
confere('mensagem nao lida: envia', motivo({}), 'envia');
confere('sem numero do pedido', motivo({ numero: null }), 'sem_pedido');
for (const s of STATUS_SEM_EMAIL_NAO_LIDA) confere(`pedido ${s}: nao`, motivo({ statusPedido: s }), 'pedido_fechado');
for (const s of ['aberta', 'em_orcamento', 'aceita', 'em_andamento', 'concluida']) confere(`pedido ${s}: envia`, motivo({ statusPedido: s }), 'envia');
confere('oficina desativada', motivo({ oficinaAtiva: false }), 'oficina_inativa');
confere('dona sem e-mail', motivo({ email: '' }), 'sem_email');
confere('conta excluida (.invalid)', motivo({ email: 'excluida-1@conta-excluida.invalid' }), 'sem_email');
confere('perfil desativado', motivo({ ativo: false }), 'perfil_inativo');
confere('conta de teste', motivo({ contaTeste: true }), 'conta_teste');

// ---- link curto (neutro, sem nome de pagina em portugues) ----
const PG = '0b5e0e9c-1d7a-4c2b-9f3e-123456789abc';
confere('link da conversa normal', linkConversaOficina('https://bipfix.com', 100170, 'et'), 'https://bipfix.com/r/100170?o=et&m=1');
confere('link da conversa com quem paga', linkConversaOficina('https://bipfix.com', 100170, 'ru', PG.toUpperCase()), `https://bipfix.com/r/100170?o=ru&m=1&pg=${PG}`);
confere('pagador que nao e uuid nao entra no link', linkConversaOficina('https://bipfix.com', 100170, 'en', 'x&y=1'), 'https://bipfix.com/r/100170?o=en&m=1');

// ---- textos nos 6 idiomas ----
const LINK = 'https://bipfix.com/r/100170?o=et&m=1';
const SEGREDO = 'TEXTO-SECRETO-DA-MENSAGEM';
const pasta = process.argv[2];
if (pasta) fs.mkdirSync(pasta, { recursive: true });
for (const [l, t] of Object.entries(TEXTOS_EMAIL_NAO_LIDA)) {
  for (const [k, v] of Object.entries(t)) confere(`${l}.${k} preenchido`, typeof v === 'string' && v.trim().length > 0, true);
  const tudo = Object.values(t).join(' ').toLowerCase();
  confere(`${l}: sem precos / gratis / promessas`, /€|r\$|grát|gratis|tasuta|бесплат|garant|прямо сейчас|kohe vastus/.test(tudo), false);
  confere(`${l}: so as variaveis conhecidas`, Array.from(Object.values(t).join(' ').matchAll(/\{(\w+)\}/g)).every((m) => ['nome', 'numero', 'carro'].includes(m[1])), true);
  confere(`${l}: introCarro tem {carro} e {numero}`, t.introCarro.includes('{carro}') && t.introCarro.includes('{numero}'), true);
  confere(`${l}: fala dos 15 minutos no rodape`, t.rodape.includes('15'), true);
  const r = montarEmailNaoLida({ idioma: l, nome: 'Mari <b>', numero: 100170, carro: 'Toyota Corolla', link: LINK });
  confere(`${l}: assunto com o numero`, r.assunto.includes('100170'), true);
  confere(`${l}: link no botao (& escapado no HTML)`, r.html.includes(`href="${LINK.replace(/&/g, "&amp;")}"`), true);
  confere(`${l}: carro no texto`, r.html.includes('Toyota Corolla'), true);
  confere(`${l}: nome escapado`, r.html.includes('Mari &lt;b&gt;') && !r.html.includes('Mari <b>'), true);
  confere(`${l}: sem {variavel} sobrando`, /\{\w+\}/.test(r.html + r.assunto), false);
  confere(`${l}: nunca o texto da mensagem`, r.html.includes(SEGREDO), false);
  if (pasta) fs.writeFileSync(path.join(pasta, `nao-lida-${l}.html`), `<!-- ${r.assunto} -->\n${aplicarIdentidade(r.html)}`);
}
{
  const sem = montarEmailNaoLida({ idioma: 'et', nome: '', numero: 5, carro: '', link: LINK });
  confere('sem nome: "Tere!"', sem.html.includes('Tere!'), true);
  confere('sem carro: frase sem parenteses', sem.html.includes('päringu <strong>5</strong> kohta ja'), true);
  confere('idioma desconhecido -> ingles', montarEmailNaoLida({ idioma: 'de', nome: '', numero: 5, link: LINK }).assunto, 'Request 5: unread message from a client');
  confere('pt-BR -> pt', montarEmailNaoLida({ idioma: 'pt-BR', nome: '', numero: 5, link: LINK }).assunto, 'Pedido 5: mensagem do cliente não lida');
  const longo = montarEmailNaoLida({ idioma: 'en', nome: '', numero: 5, carro: `A\n${'x'.repeat(200)}`, link: LINK });
  confere('carro numa linha so e cortado em 60', /\(A x{58}\)/.test(longo.html), true);
}

// ---- push so para a dona (ponto 4) ----
confere('dona: push', pushSoDaDonaBloqueia({ ehDona: true, ehEquipe: false, ehDoProprioPedido: false }), false);
confere('motorista comum: push', pushSoDaDonaBloqueia({ ehDona: false, ehEquipe: false, ehDoProprioPedido: true }), false);
confere('mecanico/funcionario: sem push (so o sino)', pushSoDaDonaBloqueia({ ehDona: false, ehEquipe: true, ehDoProprioPedido: false }), true);
confere('funcionario que tambem e motorista, aviso do proprio pedido: push', pushSoDaDonaBloqueia({ ehDona: false, ehEquipe: true, ehDoProprioPedido: true }), false);
confere('dona que tambem consta na equipe: push', pushSoDaDonaBloqueia({ ehDona: true, ehEquipe: true, ehDoProprioPedido: false }), false);

console.log(`\n${oks} ok, ${falhas} falha(s)${pasta ? ` - HTML em ${pasta}` : ''}`);
if (falhas) process.exit(1);
