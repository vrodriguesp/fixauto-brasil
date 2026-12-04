// Regra de quem recebe (125, dono 04/12): JS (packages/shared tipoCompativel) == banco (tipo_compativel)
// em TODAS as combinacoes de especialidades (2^10 subconjuntos x 10 tipos) + casos nomeados do "outro".
// Banco: o Postgres LOCAL do teste (docker supabase_db_bipfix-teste). Uso: node regra-outro-125.mjs
import path from 'node:path';
import { execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(AQUI, '../../../..');
const jiti = createRequire(path.join(RAIZ, 'package.json'))('jiti')(path.join(AQUI, 'x.js'), { interopDefault: true });
const { tipoCompativel } = jiti(path.join(RAIZ, 'packages/shared/constants/index.ts'));
const psql = (sql) => execSync(`docker exec -i supabase_db_bipfix-teste psql -U postgres -At -F"|"`, { input: sql, maxBuffer: 64 << 20 }).toString().trim();
let falhas = 0; const ok = (n, c, d = '') => { console.log(`${c ? 'ok  ' : 'FALHA'} ${n}${c || !d ? '' : ' -- ' + d}`); if (!c) falhas++; };

const TIPOS = psql('select unnest(enum_range(null::tipo_servico))').split('\n');
ok('enum tipo_servico lido', TIPOS.length >= 10, TIPOS.join(','));
const linhas = psql(`with t as (select unnest(enum_range(null::tipo_servico)) v),
 s as (select coalesce(array_agg(v order by v) filter (where v is not null), '{}') e
       from generate_series(0, (1 << (select count(*) from t)::int) - 1) m
       left join lateral (select v from (select v, row_number() over (order by v) - 1 i from t) x where (m >> i::int) & 1 = 1) y on true
       group by m)
 select array_to_string(s.e, ','), t.v, tipo_compativel(s.e, t.v) from s, t`).split('\n');
let dif = [];
for (const l of linhas) { const [e, t, r] = l.split('|'); const esp = e ? e.split(',') : []; if ((r === 't') !== tipoCompativel(esp, t)) dif.push(`${e || '-'}/${t}: banco ${r}`); }
ok(`JS == banco em ${linhas.length} combinacoes`, !dif.length, `${dif.length} dif: ${dif.slice(0, 5).join(' | ')}`);

const CASOS = [
  [['vidros'], false, 'so vidros'], [['funilaria'], false, 'so funilaria'], [['funilaria', 'colisao'], false, 'carroceria'],
  [['pintura'], false, 'so pintura'], [['pneu'], false, 'so pneu'], [['vidros', 'pneu', 'colisao'], false, 'mix especialistas'],
  [['vidros', 'outro'], true, 'vidros + outro'], [['funilaria', 'outro'], true, 'carroceria + outro'], [['pneu', 'outro'], true, 'pneu + outro'],
  [['outro'], true, 'so outro'], [['vidros', 'mecanica'], true, 'vidros + mecanica'], [['mecanica'], true, 'mecanica'],
  [['revisao'], true, 'revisao'], [['manutencao'], true, 'manutencao'], [['eletrica', 'pneu'], true, 'eletrica + pneu'],
  [[], true, 'sem especialidade'], [null, true, 'especialidades null'],
];
for (const [e, esperado, nome] of CASOS) {
  const db = psql(`select tipo_compativel(${e === null ? 'null' : `'{${e.join(',')}}'`}::tipo_servico[], 'outro')`) === 't';
  ok(`outro / ${nome}: ${esperado ? 'recebe' : 'nao recebe'} (banco e JS)`, db === esperado && tipoCompativel(e, 'outro') === esperado, `banco ${db} js ${tipoCompativel(e, 'outro')}`);
}
// demais tipos: mesma regra de antes (095) - so o "outro" mudou
const antes = (e, t) => !e || !e.length || t === 'outro' || e.includes(t) || (['colisao', 'funilaria', 'pintura'].includes(t) && e.some((x) => ['colisao', 'funilaria', 'pintura'].includes(x)));
dif = [];
for (const l of linhas) { const [e, t, r] = l.split('|'); if (t === 'outro') continue; const esp = e ? e.split(',') : []; if ((r === 't') !== antes(esp, t)) dif.push(`${e}/${t}`); }
ok('tipos != outro: identicos a regra anterior (095)', !dif.length, dif.slice(0, 5).join(' | '));
const prod = [['A-Autokile', ['outro', 'funilaria'], true], ['Ariol', ['mecanica', 'pneu', 'eletrica', 'revisao', 'outro'], true], ['Autokere Meister', ['revisao', 'eletrica', 'funilaria', 'colisao'], true], ['AUTOLAIGE', ['funilaria', 'colisao'], false], ['CARVEX', ['revisao', 'mecanica', 'pneu', 'eletrica', 'outro'], true], ['GT Performance', ['colisao', 'funilaria', 'revisao', 'mecanica'], true], ['Janta', ['funilaria', 'revisao', 'mecanica', 'pneu', 'outro'], true], ['Klaasikeskus', ['vidros', 'outro'], true], ['Misfire', ['colisao', 'revisao', 'mecanica', 'eletrica', 'pneu', 'outro', 'vidros'], true], ['Nordic Autoglass', ['vidros'], false], ['Sigmaquality', ['funilaria'], false], ['YuMotors', ['revisao', 'mecanica'], true]];
for (const [n, e, esp] of prod) ok(`prod ${n}: outro ${esp ? 'recebe' : 'nao recebe'}`, tipoCompativel(e, 'outro') === esp && psql(`select tipo_compativel('{${e.join(',')}}'::tipo_servico[], 'outro')`) === (esp ? 't' : 'f'));
console.log(falhas ? `\n${falhas} FALHA(S)` : '\nTUDO OK'); process.exit(falhas ? 1 : 0);
