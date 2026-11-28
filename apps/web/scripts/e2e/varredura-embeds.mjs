// Varredura de embeds (regra de 25/11: a 116 quebrou todas as listas de oficinas 11 h com PGRST201).
// Acha no codigo do site e do app todo .from('<tabela>').select('<... com embed ...>') e roda cada um com a
// chave anon, logado como cada papel das contas de teste LOCAIS (AMBIENTE.md). Falha se aparecer PGRST201 ou
// qualquer erro do PostgREST. Imprime quantas linhas cada papel leu (para comparar antes/depois de migracao).
//   node varredura-embeds.mjs <apps/web/.env.local> [saida.json]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const req = createRequire(import.meta.url);
const { createClient } = req('@supabase/supabase-js');
const env = Object.fromEntries(fs.readFileSync(process.argv[2], 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#'))
  .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^"|"$/g, '')]));
if (!/localhost|127.0.0.1/.test(env.NEXT_PUBLIC_SUPABASE_URL || '')) throw new Error('TESTE LOCAL: o banco configurado nao e o local');

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const PASTAS = ['apps/web/src', 'apps/mobile/app', 'apps/mobile/components', 'apps/mobile/lib'];
const arquivos = [];
const andar = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) { if (e.name !== 'node_modules') andar(p); } else if (/\.(ts|tsx)$/.test(e.name)) arquivos.push(p); } };
for (const p of PASTAS) andar(path.join(RAIZ, p));

const consultas = []; const vistos = new Set();
// select montado com concatenacao ('...(' + X + ')') fica de fora (o pedaco lido nao fecha os parenteses)
const balanceado = (s) => (s.match(/\(/g) || []).length === (s.match(/\)/g) || []).length;
const re = /\.from\(\s*['"](\w+)['"]\s*\)\s*\.select\(\s*(['"`])([^'"`]*?)\2/g;
const reConst = /const\s+(\w*SELECT\w*)\s*=\s*(['"`])([^'"`]*?)\2/g;
for (const f of arquivos) {
  const txt = fs.readFileSync(f, 'utf8');
  const consts = {}; let m;
  while ((m = reConst.exec(txt))) consts[m[1]] = m[3];
  while ((m = re.exec(txt))) {
    const sel = m[3];
    if (!sel.includes('(') || sel.includes('${') || !balanceado(sel)) continue;
    const k = `${m[1]}|${sel}`; if (vistos.has(k)) continue; vistos.add(k);
    consultas.push({ arquivo: `${path.relative(RAIZ, f).replace(/\\/g, '/')}:${txt.slice(0, m.index).split('\n').length}`, tabela: m[1], select: sel });
  }
  // .from('x').select(SELECT) com a constante do arquivo
  const reVar = /\.from\(\s*['"](\w+)['"]\s*\)\s*\.select\(\s*(\w*SELECT\w*)\s*[,)]/g;
  while ((m = reVar.exec(txt))) {
    const sel = consts[m[2]]; if (!sel || !sel.includes('(') || sel.includes('${') || !balanceado(sel)) continue;
    const k = `${m[1]}|${sel}`; if (vistos.has(k)) continue; vistos.add(k);
    consultas.push({ arquivo: `${path.relative(RAIZ, f).replace(/\\/g, '/')}:${txt.slice(0, m.index).split('\n').length}`, tabela: m[1], select: sel });
  }
}

const CONTAS = {
  dona: ['meister.teste@bipfix.test', 'MeisterTeste2026'],
  admin: ['equipe-admin.teste@bipfix.test', 'EquipeAdmin2026'],
  mecanico: ['mecanico.teste@bipfix.test', 'MecanicoTeste2026'],
  kadri: ['kadri.teste@bipfix.test', 'KadriTeste2026'],
  motorista2: ['motorista2.teste@bipfix.test', 'Motorista2Teste2026'],
  vizinha: ['vizinha.teste@bipfix.test', 'VizinhaTeste2026'],
  loja: ['loja.teste@bipfix.test', 'LojaTeste2026'],
  admin_plataforma: ['admin.teste@bipfix.test', 'AdminTeste2026'],
};
// service role: as rotas do servidor (tabelas sem acesso pelo cliente) tambem passam pelo PostgREST
const clientes = { servidor: createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } }) };
for (const [papel, [email, senha]] of Object.entries(CONTAS)) {
  const c = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const { error } = await c.auth.signInWithPassword({ email, password: senha });
  if (error) { console.log(`aviso: login ${papel} falhou (${error.message}) - papel pulado`); continue; }
  clientes[papel] = c;
}

let falhas = 0; const linhas = [];
for (const q of consultas) {
  const linha = { ...q };
  for (const [papel, c] of Object.entries(clientes)) {
    const { data, error } = await c.from(q.tabela).select(q.select).limit(20);
    if (error) {
      // coluna/tabela que so existe em outra branch nao conta como regressao de embed, mas aparece
      linha[papel] = `ERRO ${error.code}: ${error.message.slice(0, 90)}`;
      // 42501 = tabela so do servidor (o papel nao tem GRANT): esperado para quem nao e o servidor
      if (error.code === 'PGRST201' || (papel === 'servidor' ? true : error.code !== '42501')) falhas++;
    } else linha[papel] = (data || []).length;
  }
  linhas.push(linha);
}
for (const l of linhas) {
  const erros = Object.entries(l).filter(([k, v]) => typeof v === 'string' && v.startsWith('ERRO'));
  const graves = erros.filter(([k, v]) => k === 'servidor' || !v.startsWith('ERRO 42501'));
  if (graves.length) console.log(`FALHA ${l.arquivo} ${l.tabela}: ${erros.map(([k, v]) => `${k}=${v}`).join(' | ')}`);
}
const papeis = Object.keys(clientes);
console.log(`\n${consultas.length} selects com embed em ${arquivos.length} arquivos; papeis: ${papeis.join(', ')}`);
console.log(`PGRST201/erros: ${falhas}`);
if (process.argv[3]) fs.writeFileSync(process.argv[3], JSON.stringify({ arquivos: arquivos.length, selects: consultas.length, linhas }, null, 1));
process.exit(falhas ? 1 : 0);
