'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { RESPOSTAS_RESOLVEU, ehResposta, type RespostaResolveu } from '@/lib/resolveu-regras';

// "Ja resolveu o carro?" (128; bipfix.com/r/<n>?s=<token>&q=<resposta> -> /<idioma>/resolveu#k=&n=&q=). Sem login.
// O toque na resposta foi no e-mail: a pagina grava essa resposta ao abrir e agradece (1 toque, pedido do dono).
// As 4 respostas ficam na tela para trocar (a ultima vale). Token invalido: "link ja nao funciona" + Ver pedido.
// Revisao Fable 11/12 (M1): a gravacao ao abrir vai marcada (a=1); o servidor recusa a de robos e a de verificadores
// de e-mail (mesmo token gravando respostas diferentes) - entao a pagina so mostra as opcoes e o toque grava (sem a).
// Falha de rede (N1): mostra as opcoes com o aviso de erro, nao "link ja nao funciona".
type Estado = 'carregando' | 'gravado' | 'pergunta' | 'invalido';

export default function ResolveuCarro() {
  const t = useTranslations('resolveuCarro');
  const [estado, setEstado] = useState<Estado>('carregando');
  const [token, setToken] = useState('');
  const [numero, setNumero] = useState('');
  const [resposta, setResposta] = useState<RespostaResolveu | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState(false);
  const iniciado = useRef(false);

  const chamar = (k: string, n: string, r: RespostaResolveu | null, auto = false) => fetch('/api/resolveu', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ k, n, r, ...(auto ? { a: 1 } : {}) }),
  }).then(async (x) => ({ r: x, d: await x.json().catch(() => ({})) }), () => ({ r: null as Response | null, d: {} as any }));

  useEffect(() => {
    if (iniciado.current) return;
    iniciado.current = true;
    const w = window as unknown as { __resolveuK?: string; __resolveuN?: string; __resolveuQ?: string };
    const h = window.location.hash;
    const k = w.__resolveuK || (h.match(/[#&]k=([A-Za-z0-9_-]+)/) || [])[1] || '';
    const n = w.__resolveuN || (h.match(/[#&]n=(\d+)/) || [])[1] || '';
    const q = w.__resolveuQ || (h.match(/[#&]q=([a-z_]+)/) || [])[1] || '';
    setToken(k); setNumero(n);
    // o token nao fica no historico nem vai junto se a pessoa compartilhar a pagina
    window.history.replaceState(null, '', window.location.pathname);
    if (!k) { setEstado('invalido'); return; }
    const r0 = ehResposta(q) ? q : null;
    chamar(k, n, r0, !!r0).then(({ r, d }) => {
      if (!r?.ok) { if (r && d?.codigo === 'LINK_INVALIDO') setEstado('invalido'); else { setErro(true); setEstado('pergunta'); } return; }
      if (d.numero) setNumero(String(d.numero));
      const atual = ehResposta(d.resposta) ? d.resposta : null;
      setResposta(atual);
      setEstado(r0 && !d.recusadaAuto ? 'gravado' : 'pergunta');
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const responder = async (x: RespostaResolveu) => {
    if (enviando) return;
    setEnviando(true); setErro(false);
    const { r, d } = await chamar(token, numero, x);
    setEnviando(false);
    if (r?.ok) { setResposta(x); setEstado('gravado'); return; }
    if (d?.codigo === 'LINK_INVALIDO') setEstado('invalido');
    else setErro(true);
  };

  const verPedido = (
    <a href={numero ? `/r/${numero}` : '/'} className="btn-secondary w-full min-h-[44px] inline-flex items-center justify-center" data-testid="resolveu-ver-pedido">
      {numero ? t('verPedido') : t('inicio')}
    </a>
  );

  return (
    <div className="max-w-md mx-auto px-4 py-12">
      <div className="card">
        {numero && <p className="text-sm text-gray-500 mb-1">{t('titulo', { numero })}</p>}
        <h1 className="text-xl font-bold text-gray-900 mb-3 break-words">{t('pergunta')}</h1>
        {estado === 'carregando' && <div className="animate-pulse h-16 bg-gray-200 rounded-lg" aria-busy="true" />}
        {(estado === 'gravado' || estado === 'pergunta') && (
          <div className="space-y-3">
            {estado === 'gravado' && <p className="text-green-800 font-medium" role="status" data-testid="resolveu-obrigado">{t('obrigado')}</p>}
            {estado === 'gravado' && <p className="text-sm text-gray-500">{t('mudar')}</p>}
            {estado === 'pergunta' && <p className="text-sm text-gray-500">{t('explica')}</p>}
            <div className="flex flex-col gap-2" role="group" aria-label={t('pergunta')}>
              {RESPOSTAS_RESOLVEU.map((x) => (
                <button key={x} type="button" onClick={() => responder(x)} disabled={enviando} aria-pressed={resposta === x} data-testid={`resolveu-${x}`}
                  className={`min-h-[44px] w-full rounded-lg border px-4 py-2 text-left disabled:opacity-60 ${resposta === x ? 'border-primary-600 bg-primary-50 text-primary-900 font-medium' : 'border-gray-300 text-gray-800'}`}>
                  {t(`respostas.${x}`)}
                </button>
              ))}
            </div>
            {enviando && <p className="text-sm text-gray-500" aria-live="polite">{t('gravando')}</p>}
            {verPedido}
          </div>
        )}
        {estado === 'invalido' && (
          <div className="space-y-3">
            <p className="text-gray-700" role="status" data-testid="resolveu-invalido">{t('invalido')}</p>
            {verPedido}
          </div>
        )}
        {erro && <p role="alert" className="mt-3 text-sm text-red-700">{t('erro')}</p>}
      </div>
    </div>
  );
}
