// Link curto do SMS bipfix.com/s/<chave> aberto pelo app (07/12): regras puras de lib/link-sms.ts (o que a tela
// app/s/[chave].tsx mostra para cada resposta de /api/link-acesso), espelho do formato da chave do site, intent
// filter do Android e textos do pacote linkSms nos 6 idiomas.
//   cd apps/web && npx tsx ../mobile/scripts/teste-link-sms.ts
import { CHAVE_SMS, rotaDoPedido, estadoDoVer, estadoDoEntrar, destinoDepoisDoLogin } from '../lib/link-sms';
import { PACOTES, IDIOMAS_APP } from '../i18n/pacotes';
// require (como scripts/teste-fix-app.ts): o tsc do app nao tem os tipos do node
const fs = require('node:fs');
const path = require('node:path');
const MOBILE = path.resolve(process.cwd(), '../mobile');

let falhas = 0;
const ok = (nome: string, cond: boolean, extra?: unknown) => { if (!cond) { falhas++; console.log('FALHA', nome, extra ?? ''); } else console.log('ok   ', nome); };
const ID = '11111111-2222-4333-8444-555555555555';

// formato da chave igual ao do site (lido do arquivo: lib/chave-sms.ts do site usa node:crypto)
const site = fs.readFileSync(path.join(MOBILE, '../web/src/lib/chave-sms.ts'), 'utf8') as string;
const linhaRegex = site.split(/\r?\n/).find((l) => l.startsWith('export const CHAVE_SMS = /')) || '';
const regexSite = linhaRegex.slice('export const CHAVE_SMS = /'.length, linhaRegex.lastIndexOf('/'));
const alfabeto = /export const ALFABETO_SMS = '([^']+)'/.exec(site)?.[1] || '';
ok('regex da chave igual ao do site', !!regexSite && CHAVE_SMS.source === regexSite, regexSite);
ok('alfabeto do site com 55 simbolos', alfabeto.length === 55);
let todasAceitas = true;
for (let i = 0; i < 500; i++) { let c = ''; for (let j = 0; j < 10; j++) c += alfabeto[Math.floor(Math.random() * alfabeto.length)]; if (!CHAVE_SMS.test(c)) { todasAceitas = false; break; } }
ok('toda chave do alfabeto do site aceita no app', todasAceitas);
ok('cada simbolo do alfabeto aceito', [...alfabeto].every((ch) => CHAVE_SMS.test(ch.repeat(10))));
ok('chave com 0/O/1/l recusada', !CHAVE_SMS.test('0Oabcdefgh') && !CHAVE_SMS.test('1lcdefghjk') && !CHAVE_SMS.test('abc'));

// rotas
ok('oficina -> formulario do orcamento', rotaDoPedido(true, ID) === `/orcamento/${ID}`);
ok('motorista -> o pedido', rotaDoPedido(false, ID) === `/solicitacao/${ID}`);

// 'ver'
ok('sem rede -> semRede', estadoDoVer(null).tipo === 'semRede');
const vm = estadoDoVer({ status: 200, d: { canal: 'sms', numero: 100190, carro: 'Toyota Corolla', solicitacaoId: ID, idioma: 'et' } });
ok('motorista: numero e carro, sem nome', vm.tipo === 'motorista' && vm.numero === 100190 && vm.carro === 'Toyota Corolla' && !('nome' in vm), vm);
const vj = estadoDoVer({ status: 200, d: { jaLogado: true, solicitacaoId: ID } });
ok('ja logado (motorista) -> direto ao pedido, sem gastar', vj.tipo === 'ir' && vj.rota === `/solicitacao/${ID}`);
const vjo = estadoDoVer({ status: 200, d: { jaLogado: true, finalidade: 'oficina', solicitacaoId: ID, aberto: true } });
ok('ja logado (oficina) -> formulario do orcamento', vjo.tipo === 'ir' && vjo.rota === `/orcamento/${ID}`);
const vo = estadoDoVer({ status: 200, d: { finalidade: 'oficina', oficina: { nome: 'Auto OÜ' }, numero: 7, tipoNome: 'Remont', carro: 'VW Golf', cidade: 'Tallinn', aberto: true, jaOrcou: false, solicitacaoId: ID } });
ok('oficina: nome, numero e detalhe', vo.tipo === 'oficina' && vo.nome === 'Auto OÜ' && vo.detalhe === 'Remont · VW Golf · Tallinn', vo);
ok('oficina pedido fechado', estadoDoVer({ status: 200, d: { finalidade: 'oficina', aberto: false, numero: 7, solicitacaoId: ID } }).tipo === 'fechado');
const v410 = estadoDoVer({ status: 410, d: { codigo: 'LINK_INVALIDO', podeCodigo: true, canal: 'sms', solicitacaoId: ID } });
ok('410 com podeCodigo -> invalido com codigo e o pedido para depois', v410.tipo === 'invalido' && v410.podeCodigo && v410.solicitacaoId === ID);
const v410o = estadoDoVer({ status: 410, d: { codigo: 'LINK_INVALIDO', podeCodigo: true, finalidade: 'oficina', solicitacaoId: ID } });
ok('410 da oficina -> invalido em modo oficina', v410o.tipo === 'invalido' && v410o.oficina);
const vsem = estadoDoVer({ status: 410, d: { codigo: 'LINK_INVALIDO' } });
ok('chave que nao existe -> invalido sem codigo', vsem.tipo === 'invalido' && !vsem.podeCodigo);
ok('429 -> invalido (como o site)', estadoDoVer({ status: 429, d: { codigo: 'MUITAS_TENTATIVAS' } }).tipo === 'invalido');

// 'entrar'
const el = estadoDoEntrar({ status: 200, d: { tokenHash: 'h', senhaDefinida: false, solicitacaoId: ID } }, false);
ok('entrar ok -> login + pedido + senhaDefinida', el.tipo === 'login' && el.tokenHash === 'h' && el.rota === `/solicitacao/${ID}` && el.senhaDefinida === false, el);
const elo = estadoDoEntrar({ status: 200, d: { tokenHash: 'h', senhaDefinida: true, finalidade: 'oficina', solicitacaoId: ID, destino: `/oficina/orcamento/${ID}` } }, true);
ok('entrar oficina -> rota do app (nao a do site)', elo.tipo === 'login' && elo.rota === `/orcamento/${ID}`);
ok('entrar ja logado -> ir', estadoDoEntrar({ status: 200, d: { jaLogado: true, solicitacaoId: ID } }, false).tipo === 'ir');
const e410 = estadoDoEntrar({ status: 410, d: { codigo: 'LINK_INVALIDO', podeCodigo: true, solicitacaoId: ID } }, false);
ok('segundo toque (chave gasta) -> invalido com codigo', e410.tipo === 'invalido' && e410.podeCodigo);
ok('pedido fechado no entrar', estadoDoEntrar({ status: 410, d: { codigo: 'PEDIDO_FECHADO', finalidade: 'oficina', solicitacaoId: ID } }, true).tipo === 'fechado');
ok('403 SEM_ACESSO -> invalido', estadoDoEntrar({ status: 403, d: { codigo: 'SEM_ACESSO' } }, false).tipo === 'invalido');
const e500 = estadoDoEntrar({ status: 500, d: { codigo: 'GENERICO' } }, false);
ok('500 -> erro na tela (a chave nao foi gasta pela tela)', e500.tipo === 'erro' && e500.status === 500);
ok('sem rede no entrar -> erro status 0', (() => { const e = estadoDoEntrar(null, false); return e.tipo === 'erro' && e.status === 0; })());
ok('200 sem tokenHash nao entra', estadoDoEntrar({ status: 200, d: { solicitacaoId: ID } }, false).tipo === 'erro');

// depois do login
ok('com senha -> direto', destinoDepoisDoLogin(`/solicitacao/${ID}`, true) === `/solicitacao/${ID}`);
const cs = destinoDepoisDoLogin(`/solicitacao/${ID}`, false) as { pathname: string; params: { voltar: string } };
ok('sem senha -> criar-senha com voltar', cs.pathname === '/criar-senha' && cs.params.voltar === `/solicitacao/${ID}`);

// Android: intent filter do /s/ no app.json (build nativo) e a rota do expo-router existe
const app = JSON.parse(fs.readFileSync(path.join(MOBILE, 'app.json'), 'utf8'));
const dados = (app.expo.android.intentFilters as any[]).flatMap((f) => f.data);
ok('intent filter https://bipfix.com/s/', dados.some((d) => d.scheme === 'https' && d.host === 'bipfix.com' && d.pathPrefix === '/s/'));
ok('intent filter /r/ continua', dados.some((d) => d.pathPrefix === '/r/'));
ok('iOS applinks:bipfix.com', (app.expo.ios.associatedDomains as string[]).includes('applinks:bipfix.com'));
ok('rota app/s/[chave].tsx existe', fs.existsSync(path.join(MOBILE, 'app/s/[chave].tsx')));

// textos nos 6 idiomas, sem ICU, sem nome do motorista
for (const l of IDIOMAS_APP) {
  const p = PACOTES.linkSms[l] as Record<string, string>;
  ok(`linkSms ${l}: 21 chaves`, Object.keys(p).length === 21, Object.keys(p).length);
  ok(`linkSms ${l}: {numero} no texto`, p.texto.includes('{numero}') && p.codigoEnviado.includes('{email}'));
  ok(`linkSms ${l}: sem ICU`, !Object.values(p).some((v) => /\{\w+,\s*(plural|select)/.test(v)));
  ok(`linkSms ${l}: tituloSms sem {nome}`, !p.tituloSms.includes('{nome}'));
}

console.log(falhas ? `\n${falhas} falha(s)` : '\ntudo certo');
process.exit(falhas ? 1 : 0);
