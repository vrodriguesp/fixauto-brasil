// Conta de teste x e-mail (decisao A do dono 28/11): avisos continuam bloqueados; o codigo pedido pela propria
// pessoa (codigo de login, pedido sem login, confirmar e-mail) sai. Sem banco nem Resend.
//   cd apps/web && npx tsx scripts/teste-email-conta-teste.ts
import fs from 'node:fs';
import path from 'node:path';
import { pularPorContaTeste } from '../src/lib/email-conta-teste';

let falhas = 0;
const ok = (n: string, c: boolean, x = '') => { if (!c) falhas++; console.log(`${c ? 'ok   ' : 'FALHA'} ${n}${x ? ' - ' + x : ''}`); };
const src = (f: string) => fs.readFileSync(path.join(__dirname, '../src/lib', f), 'utf8');
const corpoDe = (txt: string, fn: string) => { const i = txt.indexOf(`export async function ${fn}`); const j = txt.indexOf('\nexport ', i + 10); return txt.slice(i, j < 0 ? undefined : j); };

ok('conta de teste + aviso: pulado', pularPorContaTeste(true, undefined) && pularPorContaTeste(true, false));
ok('conta de teste + codigo: sai', !pularPorContaTeste(true, true));
ok('conta real: sempre sai (aviso e codigo)', !pularPorContaTeste(false, undefined) && !pularPorContaTeste(false, true));

const email = src('email.ts');
ok('enviarEmail usa a regra unica', email.includes('pularPorContaTeste(contaTeste, p.codigo)'));
ok('log do pulado diz PULADO (nao "enviado")', /conta de teste - PULADO, nada foi enviado/.test(email) && !/conta de teste - nao enviado'/.test(email));
const login = src('codigo-login.ts'), semConta = src('pedido-sem-conta.ts'), cadastro = src('email-cadastro.ts');
ok('codigo de login marcado como codigo', /enviarEmail\(\{ codigo: true/.test(corpoDe(login, 'enviarCodigoLogin')));
ok('pedido sem login: codigo marcado', /enviarEmail\(\{ codigo: true/.test(corpoDe(semConta, 'enviarConfirmacao')));
ok('confirmar e-mail marcado como codigo', /enviarEmail\(\{\s*codigo: true/.test(corpoDe(cadastro, 'enviarConfirmacaoEmail')));
ok('lembrete do pedido sem login continua bloqueado', !/codigo: true/.test(corpoDe(semConta, 'enviarLembrete') || 'x') && semConta.includes('async function enviarLembrete'));
ok('aviso de conta existente continua bloqueado', !/codigo: true/.test(corpoDe(cadastro, 'enviarAvisoContaExistente')));
// nenhum outro remetente virou "codigo" por engano
const outros = fs.readdirSync(path.join(__dirname, '../src'), { recursive: true } as any).map(String).filter((f) => /\.tsx?$/.test(f))
  .filter((f) => fs.readFileSync(path.join(__dirname, '../src', f), 'utf8').includes('codigo: true,') || fs.readFileSync(path.join(__dirname, '../src', f), 'utf8').includes('enviarEmail({ codigo: true'))
  .map((f) => f.split(path.sep).join('/')).sort();
ok('so os 3 remetentes de codigo', JSON.stringify(outros) === JSON.stringify(['lib/codigo-login.ts', 'lib/email-cadastro.ts', 'lib/pedido-sem-conta.ts']), JSON.stringify(outros));

console.log(falhas ? `\n${falhas} falha(s)` : '\ntudo certo');
process.exit(falhas ? 1 : 0);
