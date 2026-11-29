import type { Metadata } from 'next';
import { setRequestLocale } from 'next-intl/server';
import { localePrefix } from '@/i18n/routing';
import EntrarDoApp from '@/components/oficina/EntrarDoApp';

// Passagem do app para o painel da oficina ja logado (dono 29/11; lib/sessao-site.ts, migracao 122). Fora dos
// buscadores e sem Referer.
export const metadata: Metadata = { robots: { index: false, follow: false }, referrer: 'no-referrer' };
export const dynamic = 'force-dynamic';

export default async function EntrarAppPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <EntrarDoApp prefixo={localePrefix(locale)} />;
}
