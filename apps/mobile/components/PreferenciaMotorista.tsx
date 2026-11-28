import { Text } from 'react-native';
import { useTranslation } from 'react-i18next';
import { temPreferencia, textoPreferencia } from '../lib/preferencia-horario';

// "🕒 Quando o motorista pode levar o carro: ter., qui. · à tarde" (114) - mesma faixa azul (sky) do site
// (components/oficina/PreferenciaMotorista.tsx). Sem preferencia gravada nao mostra nada.
export default function PreferenciaMotorista({ preferencia, className = '' }: { preferencia: unknown; className?: string }) {
  const { t } = useTranslation();
  if (!temPreferencia(preferencia)) return null;
  const texto = textoPreferencia(preferencia, t);
  if (!texto) return null;
  return (
    <Text className={`rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-900 ${className}`} testID="preferencia-motorista">
      🕒 {t('oficina.preferenciaMotorista')}: {texto}
    </Text>
  );
}
