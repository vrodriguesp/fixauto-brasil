'use client';

import { useTranslations } from 'next-intl';
import { usePathname, Link } from '@/i18n/navigation';
import { useAuth } from '@/lib/auth-context';

// Paginas da oficina que NAO sao do mecanico (reteste 28/11 B12/B6/PB13 e nota de interacoes: pelo link direto o
// mecanico abria o pedido com precos, o orcamento e as pecas). O menu do mecanico e so Hoje/Agenda/Aprender; aqui
// a mesma regra vale para quem digita o endereco. Espelho do app (apps/mobile/lib/permissoes-oficina.ts).
const SO_DONA_E_ADMIN = /^\/oficina\/(pedidos|orcamento|enviar-orcamento|solicitacoes|pecas|shop|comissao|distribuicao|procurar)(\/|$)/;

export default function GuardaMecanico({ children }: { children: React.ReactNode }) {
  const { funcionario } = useAuth();
  const pathname = usePathname();
  const t = useTranslations('oficinaDesempenho');
  const tn = useTranslations('nav');
  if (funcionario?.cargo === 'mecanico' && SO_DONA_E_ADMIN.test(pathname || '')) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-10 text-center text-gray-600" data-testid="mecanico-sem-acesso">
        <p>{t('soDono')}</p>
        <Link href="/oficina/hoje" className="mt-4 inline-block rounded-lg bg-primary-600 px-4 py-2 font-medium text-white">{tn('hoje')}</Link>
      </div>
    );
  }
  return <>{children}</>;
}
