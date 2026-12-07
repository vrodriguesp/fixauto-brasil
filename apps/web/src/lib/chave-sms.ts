import { createHash, randomInt } from 'node:crypto';

// Chave curta do link dos SMS (dono 07/12, opcao B da revisao do Fable): o SMS levava
// bipfix.com/r/<numero> sem chave e o cliente/oficina caia no login (100176, 100179, 27/11).
// A chave do e-mail (43 caracteres) faria o SMS em russo passar a 2 partes; esta tem 10
// caracteres num caminho proprio (bipfix.com/s/<chave>), cabe em 1 SMS em et/ru/en.
// Alfabeto sem caracteres que se confundem (0/O, 1/I/l, o, i): 55 simbolos, 55^10 ~ 2,5e17
// (~58 bits) - com 30 tentativas/h por IP na API e validade de 72 h, adivinhar e inviavel.
// So o hash vai para o banco (prefixo 'sms:', diferente do 'acesso:' da chave do e-mail).
// Sem banco aqui (testado em scripts/teste-links-sms.ts).
export const ALFABETO_SMS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz';
export const TAMANHO_CHAVE_SMS = 10;
export const CHAVE_SMS = /^[2-9A-HJ-NP-Za-hjkmnp-z]{10}$/;
export const LINK_SMS_HORAS = 72;

export function chaveSmsAleatoria(): string {
  let s = '';
  for (let i = 0; i < TAMANHO_CHAVE_SMS; i++) s += ALFABETO_SMS[randomInt(ALFABETO_SMS.length)];
  return s;
}

export const hashChaveSms = (chave: string) => createHash('sha256').update(`sms:${chave}`).digest('hex');

/** e-mail para mostrar na tela sem revelar o endereco inteiro: "k•••@g•••.com" */
export function emailMascarado(email: string | null | undefined): string {
  const e = String(email || '').trim();
  const at = e.lastIndexOf('@');
  if (at < 1) return '•••';
  const local = e.slice(0, at), dom = e.slice(at + 1);
  const ponto = dom.lastIndexOf('.');
  const nomeDom = ponto > 0 ? dom.slice(0, ponto) : dom;
  const tld = ponto > 0 ? dom.slice(ponto) : '';
  return `${local[0]}•••@${nomeDom[0] || ''}•••${tld}`;
}
