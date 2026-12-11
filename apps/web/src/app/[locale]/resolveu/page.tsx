import type { Metadata } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { getMessages, getTranslations, setRequestLocale } from 'next-intl/server';
import ResolveuCarro from '@/components/cliente/ResolveuCarro';

// Pagina da pergunta "Ja resolveu o carro?" do e-mail "venceram" (bipfix.com/r/<n>?s=<token>&q=<resposta>; 128).
// Sem login. Grava a resposta tocada no e-mail e agradece; da para trocar (a ultima vale). Fora dos buscadores.
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'resolveuCarro' });
  return { title: t('pergunta'), robots: { index: false, follow: false } };
}

// o token (#k=) sai da barra ANTES de qualquer analytics (GA/Clarity leriam location.href); fica so na memoria
const TIRAR_TOKEN_DA_BARRA = "(function(){try{var h=location.hash;var k=(h.match(/[#&]k=([A-Za-z0-9_-]+)/)||[])[1]||'';var n=(h.match(/[#&]n=(\\d+)/)||[])[1]||'';var q=(h.match(/[#&]q=([a-z_]+)/)||[])[1]||'';if(k||n||q){window.__resolveuK=k;window.__resolveuN=n;window.__resolveuQ=q;history.replaceState(null,'',location.pathname);}}catch(e){}})();";

export default async function ResolveuPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const todas = (await getMessages({ locale })) as Record<string, unknown>;
  return (
    <NextIntlClientProvider locale={locale} messages={{ resolveuCarro: todas.resolveuCarro } as any}>
      <script dangerouslySetInnerHTML={{ __html: TIRAR_TOKEN_DA_BARRA }} />
      <ResolveuCarro />
    </NextIntlClientProvider>
  );
}
