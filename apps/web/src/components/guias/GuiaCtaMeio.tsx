'use client';

import { Link } from '@/i18n/navigation';
import { FUNIL_GUIA } from '@/lib/guia-cta';
import { aparelhoSemClarity } from '@/lib/sem-clarity';

// Convite ligado ao assunto, depois da 1a parte do guia (Fable 11/12, item 2). O toque soma 1 no
// funil de sempre (/api/funil); aparelho que abriu o admin nao conta (mesmo sinal do Clarity).
export default function GuiaCtaMeio({ href, etapa, titulo, texto, botao }: {
  href: any; // eslint-disable-line @typescript-eslint/no-explicit-any -- rota() do next-intl
  etapa: string;
  titulo: string;
  texto: string;
  botao: string;
}) {
  const contar = () => {
    if (aparelhoSemClarity()) return;
    try {
      fetch('/api/funil', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ funil: FUNIL_GUIA, etapa }), keepalive: true }).catch(() => {});
    } catch { /* nunca atrapalha o clique */ }
  };
  return (
    <aside data-testid="guia-cta-meio" className="my-8 rounded-xl bg-primary-50 border border-primary-100 p-5 sm:flex sm:items-center sm:justify-between sm:gap-6">
      <div>
        <p className="font-semibold text-gray-900 !mb-1">{titulo}</p>
        <p className="text-gray-700 !mb-0">{texto}</p>
      </div>
      {/* !text-white/!no-underline: o bloco do texto pinta todo <a> de azul e sublinha no hover */}
      <Link href={href} onClick={contar} data-testid="guia-cta-meio-botao"
        className="btn-primary !text-white hover:!no-underline inline-block text-center w-full sm:w-auto sm:whitespace-nowrap mt-4 sm:mt-0 shrink-0">
        {botao}
      </Link>
    </aside>
  );
}
