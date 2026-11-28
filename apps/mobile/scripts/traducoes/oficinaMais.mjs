// P5 - garantias, avaliacoes, equipe, perfil (so leitura). Base: oficinaGarantias, oficinaAvaliacoes, oficinaEquipe,
// oficinaPerfil do site. Sem selos de reputacao (regra do dono: selo so com >= 3 avaliacoes/servicos).
// Mapa do pacote: so este pacote mexe aqui e em i18n/locales/oficinaMais/. Gerar:
//   node scripts/gerar-traducoes-oficina.mjs --pacote oficinaMais
// Reaproveita textos ja revisados do site (DO_SITE); chave nova so sem equivalente, nos 6 idiomas (NOVAS).
// Plural: o site usa ICU ({dias, plural, ...}), que o i18next do app nao entende -> NOVAS com a variante "_um".
// Titulos das telas e dos links: oficinaApp.titulo* (P0). Cargo: oficina.cargo_* (app).
export const DO_SITE = {
  oficinaGarantias: [
    ['g_subtitulo', 'subtitulo'], ['g_vazio', 'vazio'], ['g_pedido', 'pedido'], ['g_entregue', 'entregue'], ['g_ate', 'ate'],
    ['g_encerrada', 'encerrada'], ['g_ativas', 'ativas'], ['g_nenhumaAtiva', 'nenhumaAtiva'], ['g_vencidas', 'vencidas'],
    ['g_verPedido', 'verPedido'], ['g_conversa', 'conversa'],
  ],
  oficinaAvaliacoes: [['av_subtitulo', 'subtitulo'], ['av_vazio', 'nenhumaAvaliacaoRecebida']],
  oficinaEquipe: [
    ['eq_semNome', 'semNome'], ['eq_inativo', 'inativo'], ['eq_semAcesso', 'semAcessoPortal'], ['eq_especialidade', 'especialidadeLabel'],
    ['eq_capacidade', 'capacidadeCarros'], ['eq_capacidadeSemLimite', 'capacidadeSemLimite'], ['eq_vazio', 'nenhumFuncionarioCadastrado'],
  ],
  oficinaPerfil: [
    ['p_horario', 'horarioDeFuncionamento'], ['p_fechado', 'fechado'], ['p_almoco', 'almocoTitulo'],
    ['p_recepcao', 'recepcaoTitulo'], ['p_recepcaoFuncionamento', 'recepcaoModoFuncionamento'], ['p_recepcaoFaixa', 'recepcaoModoFaixa'],
    ['p_recepcaoHora', 'recepcaoModoHora'], ['p_raio', 'raioDeAtendimento'], ['p_especialidades', 'especialidades'],
    ['p_capacidadeTotal', 'capacidadeTotalRotulo'], ['p_semLimite', 'semLimite'],
    ['p_dia_seg', 'segunda'], ['p_dia_ter', 'terca'], ['p_dia_qua', 'quarta'], ['p_dia_qui', 'quinta'], ['p_dia_sex', 'sexta'],
    ['p_dia_sab', 'sabado'], ['p_dia_dom', 'domingo'],
  ],
};

export const NOVAS = {
  g_diasRestantes: { pt: '{n} dias restantes', 'pt-PT': '{n} dias restantes', en: '{n} days left', et: 'jäänud {n} päeva', it: '{n} giorni rimanenti', ru: 'Осталось дней: {n}' },
  g_diasRestantes_um: { pt: '1 dia restante', 'pt-PT': '1 dia restante', en: '1 day left', et: 'jäänud 1 päev', it: '1 giorno rimanente', ru: 'Остался 1 день' },
  av_total: { pt: '{n} avaliações', 'pt-PT': '{n} avaliações', en: '{n} reviews', et: '{n} hinnangut', it: '{n} recensioni', ru: 'Отзывов: {n}' },
  av_total_um: { pt: '1 avaliação', 'pt-PT': '1 avaliação', en: '1 review', et: '1 hinnang', it: '1 recensione', ru: 'Отзывов: 1' },
  eq_noSite: {
    pt: 'Para adicionar, editar ou dar acesso a alguém da equipe, use o site.',
    'pt-PT': 'Para adicionar, editar ou dar acesso a alguém da equipa, use o site.',
    en: 'To add, edit or give access to a team member, use the website.',
    et: 'Meeskonnaliikme lisamiseks, muutmiseks või ligipääsu andmiseks kasuta veebilehte.',
    it: 'Per aggiungere, modificare o dare accesso a un membro del team, usa il sito.',
    ru: 'Чтобы добавить, изменить сотрудника или дать ему доступ, используйте сайт.',
  },
  editarNoSite: { pt: 'Editar no site', 'pt-PT': 'Editar no site', en: 'Edit on the website', et: 'Muuda veebilehel', it: 'Modifica sul sito', ru: 'Изменить на сайте' },
  p_semEspecialidades: { pt: 'Nenhuma especialidade marcada.', 'pt-PT': 'Nenhuma especialidade marcada.', en: 'No specialties selected.', et: 'Ühtegi eriala pole valitud.', it: 'Nessuna specializzazione selezionata.', ru: 'Специализации не выбраны.' },
  erroCarregar: {
    pt: 'Não foi possível carregar. Puxe a tela para baixo para tentar de novo.',
    'pt-PT': 'Não foi possível carregar. Puxe o ecrã para baixo para tentar de novo.',
    en: 'Could not load. Pull down to try again.',
    et: 'Laadimine ebaõnnestus. Tõmba ekraani alla, et uuesti proovida.',
    it: 'Impossibile caricare. Trascina verso il basso per riprovare.',
    ru: 'Не удалось загрузить. Потяните экран вниз, чтобы повторить.',
  },
};
