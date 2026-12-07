// Teste da chave curta dos links de SMS (07/12; lib/chave-sms.ts, lib/link-acesso.ts) sem banco:
// formato, alfabeto sem ambiguidades, aleatoriedade, hash diferente do e-mail, e-mail mascarado e
// o tamanho dos SMS com o link novo (1 parte em et/ru/en: motorista, lembrete, oficina).
// Validade, uso unico e o codigo por e-mail sao conferidos contra o banco local em
// scripts/e2e/links-sms.mjs.
//
//   npx tsx scripts/teste-links-sms.ts
import { createHash } from 'node:crypto';
import { ALFABETO_SMS, CHAVE_SMS, TAMANHO_CHAVE_SMS, LINK_SMS_HORAS, chaveSmsAleatoria, hashChaveSms, emailMascarado } from '../src/lib/chave-sms';
import { hashChaveLink, hashLinkAcesso, baseLinkSms } from '../src/lib/link-acesso';
import { partesSms } from '../src/lib/sms-regras';
import { SMS_I18N, fmt } from '../src/lib/email-i18n';
import { textoSmsOficina, linkSmsOficinaPrevia } from '../src/lib/sms-oficinas';
import { textoSmsLembrete } from '../src/lib/lembretes-cliente-email';

let falhas = 0;
function confere(nome: string, obtido: unknown, esperado: unknown) {
  const ok = JSON.stringify(obtido) === JSON.stringify(esperado);
  if (!ok) falhas++;
  console.log(`${ok ? 'ok  ' : 'FALHA'} ${nome}: ${JSON.stringify(obtido)}${ok ? '' : ` (esperado ${JSON.stringify(esperado)})`}`);
}

// alfabeto
confere('alfabeto: 55 simbolos, sem repetidos', [ALFABETO_SMS.length, new Set(ALFABETO_SMS).size], [55, 55]);
confere('alfabeto: sem 0 O 1 I l o i', /[0O1Ilio]/.test(ALFABETO_SMS), false);
confere('alfabeto: so caracteres seguros em URL e GSM-7', /^[0-9A-Za-z]+$/.test(ALFABETO_SMS), true);
confere('regex aceita cada simbolo do alfabeto', Array.from(ALFABETO_SMS).every((c) => CHAVE_SMS.test(c.repeat(10))), true);
confere('regex recusa os ambiguos', Array.from('0O1Ilio').some((c) => CHAVE_SMS.test(c.repeat(10))), false);
confere('forca: 55^10 > 2e17 (~58 bits)', Math.pow(55, 10) > 2e17, true);
confere('validade 72 h', LINK_SMS_HORAS, 72);

// geracao
const N = 20000;
const chaves = Array.from({ length: N }, () => chaveSmsAleatoria());
confere(`geracao: ${N} chaves de ${TAMANHO_CHAVE_SMS} caracteres no formato`, chaves.every((c) => c.length === 10 && CHAVE_SMS.test(c)), true);
confere(`geracao: ${N} chaves todas diferentes`, new Set(chaves).size, N);
const freq = new Map<string, number>();
for (const c of chaves) for (const x of c) freq.set(x, (freq.get(x) || 0) + 1);
const media = (N * 10) / 55;
confere('geracao: todos os 55 simbolos aparecem', freq.size, 55);
confere('geracao: distribuicao uniforme (cada simbolo a +-20% da media)', Array.from(freq.values()).every((v) => Math.abs(v - media) < media * 0.2), true);

// formato / hash
confere('regex: 9 e 11 caracteres recusados', [CHAVE_SMS.test('a'.repeat(9)), CHAVE_SMS.test('a'.repeat(11))], [false, false]);
confere('regex: caracteres fora do alfabeto recusados', ['abcdefgh-j', 'abcdefgh_j', 'abcdefgh j', 'abcdefghõj'].map((c) => CHAVE_SMS.test(c)), [false, false, false, false]);
const k = 'Ab3dEfGh2k';
confere('hash sms = sha256("sms:"+chave)', hashChaveSms(k), createHash('sha256').update(`sms:${k}`).digest('hex'));
confere('hash sms diferente do hash do e-mail da mesma string', hashChaveSms(k) !== createHash('sha256').update(`acesso:${k}`).digest('hex'), true);
confere('hash nao contem a chave', hashChaveSms(k).includes(k), false);
confere('hashChaveLink: chave curta -> hash sms', hashChaveLink(k), hashChaveSms(k));
const t43 = 'A'.repeat(43);
confere('hashChaveLink: chave do e-mail (43) -> hash do e-mail', hashChaveLink(t43), hashLinkAcesso(t43));
confere('hashChaveLink: formato invalido -> null', ['', 'abc', 'x'.repeat(42), 'abcdefgh0j', '../../etc'].map(hashChaveLink), [null, null, null, null, null]);

// e-mail mascarado
confere('mascara: k•••@g•••.com', emailMascarado('kadri.teste@gmail.com'), 'k•••@g•••.com');
confere('mascara: dominio com subdominio', emailMascarado('a@mail.example.ee'), 'a•••@m•••.ee');
confere('mascara: sem @ / vazio', [emailMascarado('semarroba'), emailMascarado(null)], ['•••', '•••']);

// producao nao define SMS_LINK_BASE (confirmado 07/12): a base cai no site sem www; aqui sem NEXT_PUBLIC_SITE_URL -> default
delete process.env.SMS_LINK_BASE;
confere('sem SMS_LINK_BASE: base = https://bipfix.com (default de SITE_URL)', process.env.NEXT_PUBLIC_SITE_URL ? 'pulado (NEXT_PUBLIC_SITE_URL definido)' : baseLinkSms(), process.env.NEXT_PUBLIC_SITE_URL ? 'pulado (NEXT_PUBLIC_SITE_URL definido)' : 'https://bipfix.com');
const ruDefault = fmt((SMS_I18N.quoteSms as any).ru, { url: `${baseLinkSms()}/s/${chaveSmsAleatoria()}` });
confere(`motorista ru com a base default: ${Array.from(ruDefault).length} car. -> 1 SMS`, partesSms(ruDefault), 1);
const ofRuDefault = textoSmsOficina('100179', 'ru', `${baseLinkSms()}/s/${chaveSmsAleatoria()}`);
confere(`oficina ru com a base default: ${Array.from(ofRuDefault).length} car. -> 1 SMS`, partesSms(ofRuDefault), 1);
confere('previa do admin tem o mesmo tamanho do link enviado', linkSmsOficinaPrevia().length, `${baseLinkSms()}/s/${chaveSmsAleatoria()}`.length);

// tamanho dos SMS (1 parte em et/ru/en), com o pior caso: SMS_LINK_BASE de producao + numero de 6 digitos
process.env.SMS_LINK_BASE = 'https://bipfix.com';
const link = `${baseLinkSms()}/s/${chaveSmsAleatoria()}`;
confere('link do SMS: https://bipfix.com/s/<10> (31 caracteres)', link.length, 31);
for (const l of ['et', 'ru', 'en'] as const) {
  const q = fmt((SMS_I18N.quoteSms as any)[l], { url: link });
  confere(`motorista "chegou orcamento" ${l}: ${Array.from(q).length} car. -> 1 SMS`, partesSms(q), 1);
  const o = textoSmsOficina('100179', l, link);
  confere(`oficina "uus paring" ${l}: ${Array.from(o).length} car. -> 1 SMS`, partesSms(o), 1);
  const v = textoSmsLembrete(l, '100179', link);
  const antes = textoSmsLembrete(l, '100179', 'https://bipfix.com/r/100179');
  // lembrete "vencem": em russo ja eram 2 partes antes (79 car.); o link novo nao pode aumentar o custo
  confere(`lembrete "vencem" ${l}: ${Array.from(v).length} car. -> mesmas partes de antes (${partesSms(antes)})`, partesSms(v), partesSms(antes));
}
const ru = fmt((SMS_I18N.quoteSms as any).ru, { url: link });
confere('motorista ru: cabe no limite de 70 (cirilico)', Array.from(ru).length <= 70, true);

console.log(falhas ? `\n${falhas} FALHA(S)` : '\nTudo ok');
process.exit(falhas ? 1 : 0);
