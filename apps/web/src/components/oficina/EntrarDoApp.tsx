'use client';

import { useEffect } from 'react';
import { destinoPermitido, TOKEN_SESSAO_SITE } from '@/lib/sessao-site-regras';

// Pagina /<pais>/<idioma>/entrar-app#t=<token>&d=<destino> (dono 29/11, botao "Ver no quadro" do app; migracao 122).
// O token vem no #fragmento: o navegador nunca o manda ao servidor (fora dos logs) nem no Referer. A pagina tira o
// fragmento da barra na hora, gasta o token por POST (/api/sessao-site/usar grava o login nos cookies) e troca a URL
// pela do destino, limpa. Token vencido/usado/invalido: vai ao destino mesmo - o painel pede login e volta para la
// (link nunca morre). Destino fora de /oficina/* nao e seguido (cai no /oficina/hoje).
export default function EntrarDoApp({ prefixo }: { prefixo: string }) {
  useEffect(() => {
    const hash = window.location.hash.replace(/^#/, '');
    // tira o token da barra/historico antes de qualquer outra coisa
    try { window.history.replaceState(null, '', window.location.pathname); } catch { /* sem history */ }
    const p = new URLSearchParams(hash);
    const t = p.get('t') || '';
    const pedido = destinoPermitido(p.get('d')) || '/oficina/hoje';
    const ir = (destino: string) => window.location.replace(`${prefixo}${destinoPermitido(destino) || '/oficina/hoje'}`);
    if (!TOKEN_SESSAO_SITE.test(t)) { ir(pedido); return; }
    fetch('/api/sessao-site/usar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ t }), credentials: 'same-origin', referrerPolicy: 'no-referrer' })
      .then(async (r) => { const d = await r.json().catch(() => ({})); ir(r.ok && typeof d?.destino === 'string' ? d.destino : pedido); })
      .catch(() => ir(pedido));
  }, [prefixo]);
  return (
    <main className="min-h-[60vh] flex items-center justify-center" aria-busy="true" data-testid="entrar-app">
      <span className="h-8 w-8 rounded-full border-4 border-primary-200 border-t-primary-600 animate-spin" />
    </main>
  );
}
