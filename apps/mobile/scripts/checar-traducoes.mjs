// Confere que toda chave de traducao usada no codigo do app existe nos 6
// idiomas (t('a.b'), t(`a.b`), i18n.t('a.b')). Chaves montadas em tempo de
// execucao (t(`x.${y}`)) sao conferidas pelo prefixo.
//   node scripts/checar-traducoes.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const IDIOMAS = ['pt', 'pt-PT', 'en', 'et', 'it', 'ru'];
const lerJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const locales = Object.fromEntries(IDIOMAS.map((l) => [l, lerJson(path.join(RAIZ, 'i18n/locales', `${l}.json`))]));

// pastas por pacote (P0 do ciclo da oficina, 28/11): i18n/locales/<ns>/<idioma>.json -> translation.<ns>, merge raso
// como em i18n/pacotes.ts. Cada pasta tem os 6 idiomas com as mesmas chaves e esta registrada em pacotes.ts.
const problemasPastas = [];
const registro = fs.readFileSync(path.join(RAIZ, 'i18n/pacotes.ts'), 'utf8');
const folhas = (o, p = '') => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? folhas(v, `${p}${k}.`) : [`${p}${k}`]));
const pastas = fs.readdirSync(path.join(RAIZ, 'i18n/locales'), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name);
for (const ns of pastas) {
  if (!registro.includes(`'./locales/${ns}/`)) problemasPastas.push(`i18n/locales/${ns}: pasta nao registrada em i18n/pacotes.ts`);
  const porIdioma = {};
  for (const l of IDIOMAS) {
    const arq = path.join(RAIZ, 'i18n/locales', ns, `${l}.json`);
    if (!fs.existsSync(arq)) { problemasPastas.push(`i18n/locales/${ns}/${l}.json nao existe`); continue; }
    porIdioma[l] = lerJson(arq);
    const atual = locales[l][ns];
    locales[l][ns] = { ...(atual && typeof atual === 'object' ? atual : {}), ...porIdioma[l] };
  }
  const todas = new Set(Object.values(porIdioma).flatMap((o) => folhas(o)));
  for (const l of Object.keys(porIdioma)) {
    const tem = new Set(folhas(porIdioma[l]));
    for (const c of todas) if (!tem.has(c)) problemasPastas.push(`i18n/locales/${ns}/${l}.json: falta "${c}"`);
  }
}
const tem = (obj, chave) => chave.split('.').reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), obj) !== undefined;
const temPrefixo = (obj, pre) => {
  const partes = pre.replace(/\.$/, '').split('.');
  const ult = pre.endsWith('.') ? null : partes.pop();
  const o = partes.reduce((a, k) => (a && typeof a === 'object' ? a[k] : undefined), obj);
  if (!o || typeof o !== 'object') return false;
  return ult == null ? true : Object.keys(o).some((k) => k.startsWith(ult));
};

const arquivos = [];
const andar = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => {
  const p = path.join(d, e.name);
  if (e.isDirectory() && !['node_modules', '.expo', 'dist', 'scripts'].includes(e.name)) andar(p);
  else if (/\.(tsx?|jsx?)$/.test(e.name)) arquivos.push(p);
});
['app', 'lib', 'components'].forEach((d) => fs.existsSync(path.join(RAIZ, d)) && andar(path.join(RAIZ, d)));

const problemas = [...problemasPastas];
for (const f of arquivos) {
  const src = fs.readFileSync(f, 'utf8');
  const re = /\bt\(\s*(['"`])([^'"`]+?)\1/g;
  let m;
  while ((m = re.exec(src))) {
    const chave = m[2];
    if (!/^[a-zA-Z]/.test(chave) || chave.includes(' ')) continue;
    const dinamica = m[1] === '`' && chave.includes('${');
    for (const l of IDIOMAS) {
      const ok = dinamica ? temPrefixo(locales[l], chave.split('${')[0]) : tem(locales[l], chave);
      if (!ok) problemas.push(`${path.relative(RAIZ, f)}: "${chave}" falta em ${l}`);
    }
  }
}
const unicos = [...new Set(problemas)];
console.log(unicos.length ? unicos.join('\n') + `\n${unicos.length} problema(s)` : 'todas as chaves existem nos 6 idiomas');
process.exit(unicos.length ? 1 : 0);
