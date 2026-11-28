// Enquanto o GPS nao responde, prioriza a regiao do aparelho (capital do pais)
// para as sugestoes nao virem de outra cidade; com a posicao real, ela vale.
const CENTRO_REGIAO: Record<string, { lat: number; lon: number }> = {
  EE: { lat: 59.437, lon: 24.745 }, BR: { lat: -23.55, lon: -46.63 }, PT: { lat: 38.72, lon: -9.14 },
  IT: { lat: 41.9, lon: 12.5 }, LV: { lat: 56.95, lon: 24.11 }, LT: { lat: 54.69, lon: 25.28 }, FI: { lat: 60.17, lon: 24.94 },
};
// I-162 (reteste 28/11): sem a localizacao e com o aparelho numa regiao sem centro (US no emulador, idioma sem
// pais...) a rota nao recebia lat/lon e devolvia [] - o acidente sem login ficava sem nenhuma sugestao. Agora cai no
// pais do idioma do app (it -> Italia, pt -> Brasil, pt-PT -> Portugal) e, no resto, na Estonia (onde estao os
// motoristas).
const PAIS_DO_IDIOMA: Record<string, string> = { it: 'IT', pt: 'BR', 'pt-PT': 'PT', et: 'EE', ru: 'EE', en: 'EE' };
/** centro para as sugestoes de endereco sem a posicao do GPS (puro: teste no node) */
export function centroPara(regiao: string | null | undefined, idioma: string | null | undefined): { lat: number; lon: number } {
  return CENTRO_REGIAO[(regiao || '').toUpperCase()] || CENTRO_REGIAO[PAIS_DO_IDIOMA[idioma || ''] || 'EE'] || CENTRO_REGIAO.EE;
}
