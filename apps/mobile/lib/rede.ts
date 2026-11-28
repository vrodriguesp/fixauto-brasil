// fetch com prazo (AbortSignal.timeout nao existe em todo motor de JS do
// celular): sem resposta no prazo, desiste - a tela nunca fica girando.
export function fetchComPrazo(url: string, ms = 8000, init: RequestInit = {}) {
  const ctl = new AbortController();
  const tmr = setTimeout(() => ctl.abort(), ms);
  return fetch(url, { ...init, signal: ctl.signal }).finally(() => clearTimeout(tmr));
}

/** promessa com prazo: sem resposta em ms, rejeita (a tela mostra "sem conexao" em vez de esperar para sempre) */
export function comLimite<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((ok, falha) => {
    const tmr = setTimeout(() => falha(new Error('tempo')), ms);
    p.then((v) => { clearTimeout(tmr); ok(v); }, (e) => { clearTimeout(tmr); falha(e); });
  });
}
