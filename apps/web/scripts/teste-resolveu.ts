// Teste da pergunta "Ja resolveu o carro?" (migracao 128; lib/resolveu-regras.ts) sem banco:
// leitura do corpo da rota /api/resolveu (token, numero, resposta), a decisao da rota com o banco
// falso (token invalido / de outro lembrete / numero trocado / so ver / gravar / a ultima vale / erro
// ao gravar), o link do e-mail, o motivo que o cancelamento manda as oficinas e os textos nos 6 idiomas.
//
//   npx tsx scripts/teste-resolveu.ts
// (com banco, rota de verdade e cancelamento: scripts/e2e/resolveu-carro.mjs, contra o site local)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  RESPOSTAS_RESOLVEU, ehResposta, lerPedidoResolveu, responderPorToken, linkResolveu, motivoDoCancelamento,
  type DepsResolveu, type RespostaResolveu, type OrigemResolveu,
} from '../src/lib/resolveu-regras';
import { TEXTOS_LEMBRETE } from '../src/lib/lembretes-cliente-textos';

let falhas = 0, oks = 0;
function confere(nome: string, obtido: unknown, esperado: unknown) {
  const ok = JSON.stringify(obtido) === JSON.stringify(esperado);
  if (ok) oks++; else falhas++;
  console.log(`${ok ? 'ok  ' : 'FALHA'} ${nome}${ok ? '' : ` - obtido ${JSON.stringify(obtido)}, esperado ${JSON.stringify(esperado)}`}`);
}
const tok = () => crypto.randomBytes(32).toString('base64url');

// ---------- respostas ----------
confere('4 respostas, na ordem do dono', RESPOSTAS_RESOLVEU, ['oficina_bipfix', 'outra_oficina', 'ainda_nao', 'so_preco']);
confere('ehResposta: valida', ehResposta('ainda_nao'), true);
confere('ehResposta: desconhecida', ehResposta('resolvido'), false);
confere('ehResposta: nao string', ehResposta(1), false);

// ---------- corpo da rota ----------
const K = tok();
confere('corpo: token de 43 car. + numero + resposta', lerPedidoResolveu({ k: K, n: '100123', r: 'so_preco' }), { k: K, n: '100123', r: 'so_preco' });
confere('corpo: numero como numero e com lixo -> so digitos', lerPedidoResolveu({ k: K, n: 100123, r: 'ainda_nao' })?.n, '100123');
confere('corpo: sem resposta = so ver', lerPedidoResolveu({ k: K, n: '1' })?.r, null);
confere('corpo: resposta vazia = so ver', lerPedidoResolveu({ k: K, r: '' })?.r, null);
confere('corpo: resposta desconhecida -> invalido', lerPedidoResolveu({ k: K, r: 'resolvido' }), null);
confere('corpo: token curto -> invalido', lerPedidoResolveu({ k: 'abc', r: 'so_preco' }), null);
confere('corpo: token com simbolo -> invalido', lerPedidoResolveu({ k: K.slice(0, 42) + '!', r: 'so_preco' }), null);
confere('corpo: sem corpo -> invalido', lerPedidoResolveu(null), null);
confere('corpo: sem numero -> n null', lerPedidoResolveu({ k: K, r: 'so_preco' })?.n, null);

// ---------- decisao da rota com banco falso ----------
type Linha = { resposta: RespostaResolveu; origem: OrigemResolveu };
function bancoFalso(opts: { gravarFalha?: boolean } = {}) {
  const tokens = new Map<string, { solicitacaoId: string; numero: number; tipo: string }>();
  const tabela = new Map<string, Linha>();
  let gravacoes = 0;
  const deps: DepsResolveu = {
    async pedidoDoToken(k) { const t = tokens.get(k); return t && t.tipo === 'venceram' ? { solicitacaoId: t.solicitacaoId, numero: t.numero } : null; },
    async respostaAtual(id) { return tabela.get(id)?.resposta ?? null; },
    async gravar(id, resposta, origem) { gravacoes++; if (opts.gravarFalha) return false; tabela.set(id, { resposta, origem }); return true; },
  };
  return { tokens, tabela, deps, gravacoes: () => gravacoes };
}

(async () => {
  const b = bancoFalso();
  const kV = tok(), kVencem = tok();
  b.tokens.set(kV, { solicitacaoId: 'sol-1', numero: 100123, tipo: 'venceram' });
  b.tokens.set(kVencem, { solicitacaoId: 'sol-1', numero: 100123, tipo: 'vencem' });

  confere('rota: token desconhecido -> LINK_INVALIDO', await responderPorToken({ k: tok(), n: '100123', r: 'so_preco' }, b.deps), { ok: false, codigo: 'LINK_INVALIDO' });
  confere('rota: token de outro lembrete (vencem) -> LINK_INVALIDO', await responderPorToken({ k: kVencem, n: '100123', r: 'so_preco' }, b.deps), { ok: false, codigo: 'LINK_INVALIDO' });
  confere('rota: numero de outro pedido -> LINK_INVALIDO (nada gravado)', [await responderPorToken({ k: kV, n: '100999', r: 'so_preco' }, b.deps), b.tabela.size], [{ ok: false, codigo: 'LINK_INVALIDO' }, 0]);
  confere('rota: so ver, sem resposta ainda', await responderPorToken({ k: kV, n: '100123', r: null }, b.deps), { ok: true, numero: '100123', resposta: null });
  confere('rota: so ver nao grava', b.gravacoes(), 0);
  confere('rota: grava "oficina_bipfix"', await responderPorToken({ k: kV, n: '100123', r: 'oficina_bipfix' }, b.deps), { ok: true, numero: '100123', resposta: 'oficina_bipfix' });
  confere('rota: linha com origem email', b.tabela.get('sol-1'), { resposta: 'oficina_bipfix', origem: 'email' });
  confere('rota: sem numero na URL tambem grava', (await responderPorToken({ k: kV, n: null, r: 'ainda_nao' }, b.deps)).ok, true);
  await responderPorToken({ k: kV, n: '100123', r: 'so_preco' }, b.deps);
  confere('rota: a ultima resposta vale (1 linha por pedido)', [b.tabela.size, b.tabela.get('sol-1')?.resposta], [1, 'so_preco']);
  await responderPorToken({ k: kV, n: '100123', r: 'so_preco' }, b.deps);
  confere('rota: repetir a mesma resposta e idempotente', [b.tabela.size, b.tabela.get('sol-1')?.resposta], [1, 'so_preco']);
  confere('rota: so ver depois mostra a resposta gravada', await responderPorToken({ k: kV, n: '100123', r: null }, b.deps), { ok: true, numero: '100123', resposta: 'so_preco' });

  const bf = bancoFalso({ gravarFalha: true });
  const kF = tok(); bf.tokens.set(kF, { solicitacaoId: 'sol-2', numero: 7, tipo: 'venceram' });
  confere('rota: banco falhou ao gravar -> ERRO (pagina pede para tentar de novo)', await responderPorToken({ k: kF, n: '7', r: 'ainda_nao' }, bf.deps), { ok: false, codigo: 'ERRO' });

  // ---------- link do e-mail ----------
  confere('link: /r/<n>?s=<token>&l=<idioma>&q=<resposta>', linkResolveu('https://bipfix.com/', 100123, 'TOK', 'pt-PT', 'outra_oficina'), 'https://bipfix.com/r/100123?s=TOK&l=pt-PT&q=outra_oficina');

  // ---------- cancelamento: motivo que as oficinas leem ----------
  confere('cancelar: "fui a outra oficina" -> motivo outra_oficina (texto que ja existe)', motivoDoCancelamento('outra_oficina'), 'outra_oficina');
  for (const r of ['oficina_bipfix', 'ainda_nao', 'so_preco'] as const) confere(`cancelar: "${r}" nao vai as oficinas`, motivoDoCancelamento(r), null);
  confere('cancelar: sem resposta -> sem motivo (cancela igual)', motivoDoCancelamento(null), null);

  // ---------- textos ----------
  const PROIBIDO = /sem cadastro|no account|ilma konto|без регистрац|senza account|verific|kontrollitud|провер|\d+ ?(h|horas|hours|tundi|часа?|ore)\b/i;
  const LINGUAS = ['et', 'ru', 'en', 'it', 'pt', 'pt-PT'] as const;
  const pasta = path.resolve(__dirname, '../messages');
  const base = JSON.parse(fs.readFileSync(path.join(pasta, 'en.misc.json'), 'utf8')).resolveuCarro;
  const chaves = (o: Record<string, unknown>, p = ''): string[] => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? chaves(v as Record<string, unknown>, `${p}${k}.`) : [`${p}${k}`])).sort();
  for (const l of LINGUAS) {
    const m = JSON.parse(fs.readFileSync(path.join(pasta, `${l}.misc.json`), 'utf8'));
    const r = m.resolveuCarro;
    confere(`pagina ${l}: mesmas chaves que en`, chaves(r || {}), chaves(base));
    confere(`pagina ${l}: 4 respostas`, RESPOSTAS_RESOLVEU.every((x) => typeof r?.respostas?.[x] === 'string' && r.respostas[x].length > 1), true);
    const e = TEXTOS_LEMBRETE[l];
    confere(`e-mail ${l}: mesmas 4 respostas que a pagina`, RESPOSTAS_RESOLVEU.map((x) => e.resolveuOpcoes[x]), RESPOSTAS_RESOLVEU.map((x) => r.respostas[x]));
    confere(`e-mail ${l}: mesma pergunta que a pagina`, e.resolveuPergunta, r.pergunta);
    const tudo = [e.resolveuPergunta, e.resolveuNota, ...Object.values(e.resolveuOpcoes), ...chaves(r).map((k) => k.split('.').reduce((o: any, x) => o[x], r))];
    confere(`textos ${l}: sem "sem cadastro"/"verificado"/prazo em horas`, tudo.filter((x) => PROIBIDO.test(x)), []);
    // politica de privacidade: 1 linha sobre a resposta guardada
    const priv = JSON.stringify(m.privacidade);
    confere(`privacidade ${l}: cita a pergunta`, priv.includes(r.pergunta.replace(/\?$/, '')), true);
  }

  console.log(`\n${oks} ok, ${falhas} falha(s)`);
  process.exit(falhas ? 1 : 0);
})();
