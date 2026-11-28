// P0 (fundacao do ciclo da oficina, 28/11): nomes das abas novas, titulos das telas novas e o texto das telas
// ainda vazias ("use o site por enquanto"). Gerar: node scripts/gerar-traducoes-oficina.mjs --pacote oficinaApp
export const DO_SITE = {
  nav: [['abaHoje', 'hoje'], ['abaPecas', 'pecas']],
  oficinaEnviarOrcamento: [['tituloRevisao', 'proporRevisaoTitulo']],
  oficinaPecas: [['tituloNovaCotacao', 'solicitarCotacaoPeca']],
  oficinaGarantias: [['tituloGarantias', 'titulo']],
  oficinaAvaliacoes: [['tituloAvaliacoes', 'titulo']],
  oficinaEquipe: [['tituloEquipe', 'titulo']],
};

export const NOVAS = {
  tituloServico: { pt: 'Serviço do carro', 'pt-PT': 'Serviço do carro', en: 'Car service', et: 'Auto teenindus', it: "Servizio sull'auto", ru: 'Обслуживание авто' },
  tituloCotacao: { pt: 'Cotação de peça', 'pt-PT': 'Cotação de peça', en: 'Parts quote', et: 'Varuosa hinnapäring', it: 'Richiesta ricambio', ru: 'Запрос на запчасть' },
  tituloConversaPeca: { pt: 'Conversa', 'pt-PT': 'Conversa', en: 'Conversation', et: 'Vestlus', it: 'Conversazione', ru: 'Переписка' },
  emPreparo: { pt: 'Esta parte ainda não está no app. Por enquanto, use o site.', 'pt-PT': 'Esta parte ainda não está na app. Por enquanto, use o site.', en: 'This part is not in the app yet. For now, use the website.', et: 'Seda osa rakenduses veel pole. Praegu kasuta veebilehte.', it: "Questa parte non è ancora nell'app. Per ora usa il sito.", ru: 'Этого раздела пока нет в приложении. Пока пользуйтесь сайтом.' },
};
