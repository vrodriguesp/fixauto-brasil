// Tipos aceitos pela leitura do orcamento (/api/ler-orcamento) e o tipo tirado do CONTEUDO do arquivo, para a foto
// que chega do app sem tipo ou como application/octet-stream (28/11). Uint8Array (Buffer tambem e): roda no node e
// nos testes do app sem tipos do node.
export const TIPO_OK = /^(image\/(jpeg|png|webp|heic|heif)|application\/pdf)$/;
const ascii = (b: Uint8Array, de: number, ate: number) => String.fromCharCode(...Array.from(b.subarray(de, ate)));
/** tipo pelos primeiros bytes (JPEG, PNG, WEBP, PDF, HEIC/HEIF); outro = null */
export function tipoPeloConteudo(b: Uint8Array): string | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((x, i) => b[i] === x)) return 'image/png';
  if (b.length >= 12 && ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WEBP') return 'image/webp';
  if (b.length >= 5 && ascii(b, 0, 5) === '%PDF-') return 'application/pdf';
  if (b.length >= 12 && ascii(b, 4, 8) === 'ftyp') {
    const marca = ascii(b, 8, 12);
    if (/^(heic|heix|hevc|hevx|heim|heis)$/.test(marca)) return 'image/heic';
    if (/^(mif1|msf1)$/.test(marca)) return 'image/heif';
  }
  return null;
}
