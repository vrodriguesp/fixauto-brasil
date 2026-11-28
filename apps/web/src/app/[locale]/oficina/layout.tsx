import MensagensDaArea from '@/components/i18n/MensagensDaArea';
import PecasV3ProviderArea from '@/components/pecas/PecasV3ProviderArea';
import GuardaMecanico from '@/components/oficina/GuardaMecanico';

export default async function OficinaLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  return (
    <MensagensDaArea locale={locale}>
      <PecasV3ProviderArea><div className="oficina-theme"><GuardaMecanico>{children}</GuardaMecanico></div></PecasV3ProviderArea>
    </MensagensDaArea>
  );
}
