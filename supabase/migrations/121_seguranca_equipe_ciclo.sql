-- 121: seguranca do ciclo da oficina (reteste app-ciclo 28/11, AUDITORIA.md). Tudo aditivo e idempotente
-- (CREATE OR REPLACE, IF NOT EXISTS, DROP POLICY IF EXISTS + CREATE): pode rodar 2x. Transacao unica:
--   psql -v ON_ERROR_STOP=1 -1 -f 121_seguranca_equipe_ciclo.sql
--
-- (1) S-01 (alto, ja em producao): pode_ver_perfil (074/086/090) liberava ao MOTORISTA o perfil inteiro
--     (nome, e-mail, telefone) de TODA a equipe (mecanicos, admins, ate inativos) das oficinas que orcaram ou
--     agendaram um pedido dele. Decisao C do dono: o motorista ve o nome da oficina, nunca o mecanico. Sai o
--     ramo "funcionarios das oficinas do pedido do cliente". O resto igual a 090. Efeito na tela: no chat do
--     motorista (site) a mensagem escrita por alguem da equipe deixa de mostrar o nome da pessoa (embed null).
-- (2) S-02: a RLS agenda_update_funcionario (010) deixava o MECANICO mudar direto no banco status,
--     funcionario_id, data_inicio... de QUALQUER agenda da oficina (passando por cima das travas das rotas:
--     so a dona atribui / marca "Nao veio", mecanico nao muda data). O mecanico usa so /api/servico (servidor).
--     Fica para o funcionario ativo que NAO e mecanico (admin), que edita a agenda no site (use-agenda.ts).
-- (3) I-13/B4: conversas. (a) o mecanico so participa da conversa de um pedido cujo carro e DELE
--     (agenda.funcionario_id); dona e admin continuam com todas. Vale para ler, marcar e escrever (e para o
--     audio no storage, que usa as mesmas funcoes). (b) mensagens.da_oficina (nova): quem escreveu e a dona ou
--     alguem da equipe da oficina da conversa (mesma regra da 120). Gatilho na insercao + preenchimento das
--     antigas. (c) "lida" e da outra ponta: o usuario logado so marca como lida a mensagem do OUTRO lado (a
--     equipe nao marca a mensagem de um colega; o motorista nao marca a propria) e, pelo cliente, so a coluna
--     lida muda (texto, remetente etc. ficam como estavam - antes qualquer participante podia reescrever o texto
--     da mensagem do outro pela API).
-- (4) S-07: storage pecas-mensagens: a loja/oficina fornecedora so grava/le na pasta da conversa se a cotacao e
--     para ela (cotacao_alvo_permite: alvo 'todos' ou fornecedor_unico = ela). O lado comprador fica so com a
--     DONA (a tabela cotacoes_pecas_mensagens ja e so da dona; a equipe gravava arquivo orfao).
-- (5) S-06: o endereco do pedido so muda pela rota /api/solicitacoes/[id]/endereco (service role: limite 3/24 h,
--     aviso as oficinas novas). Pelo cliente direto (chave anon + sessao) o gatilho da 119 recusa sempre.
--
-- Embeds: nada aqui cria ou muda FK (so funcoes, politicas, 1 coluna boolean e gatilhos): sem risco de PGRST201.
-- Segura ANTES do build: o site/app no ar nao le da_oficina; o codigo novo sem esta migracao falha so a contagem
-- de nao lidas (coluna inexistente) - por isso aplicar ANTES do restart.
--
-- Rollback (rodar de novo os corpos anteriores):
--   pode_ver_perfil: CREATE OR REPLACE da 090 (090:59-94).
--   agenda_update_funcionario: DROP POLICY + CREATE do 010 (sem o cargo).
--   participa_conversa_oficina / participa_conversa_v2 / pode_escrever_conversa / pode_escrever_conversa_v2:
--     trocar equipe_ve_conversa(p_sol, p_of) de volta por p_of IN (SELECT minhas_oficinas()).
--   DROP TRIGGER mensagens_lado_remetente ON mensagens; DROP TRIGGER mensagens_guarda_update ON mensagens;
--   (a coluna da_oficina pode ficar).
--   participa_cotacao_peca: corpo antigo (sem cotacao_alvo_permite, comprador por minhas_oficinas()).
--   solicitacoes_endereco_guarda: corpo da 119.
--   NOTIFY pgrst, 'reload schema';
BEGIN;
SET LOCAL lock_timeout = '5s';

-- (1) S-01 -------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.pode_ver_perfil(p uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT p = auth.uid()
      OR eh_admin()
      -- dono de oficina: so para quem tem relacao com ela (cliente com orcamento,
      -- agenda ou conversa; a propria equipe; lojas de pecas ATIVAS que atendem oficinas)
      OR EXISTS (
        SELECT 1 FROM oficinas o WHERE o.profile_id = p AND (
          o.id IN (SELECT minhas_oficinas())
          OR EXISTS (SELECT 1 FROM solicitacoes s WHERE s.cliente_id = auth.uid() AND (
               EXISTS (SELECT 1 FROM orcamentos x WHERE x.solicitacao_id = s.id AND x.oficina_id = o.id)
            OR EXISTS (SELECT 1 FROM agenda x WHERE x.solicitacao_id = s.id AND x.oficina_id = o.id)
            OR EXISTS (SELECT 1 FROM mensagens x WHERE x.solicitacao_id = s.id AND x.oficina_id = o.id)))
          OR EXISTS (SELECT 1 FROM mensagens x WHERE x.pagador_id = auth.uid() AND x.oficina_id = o.id)
          OR EXISTS (SELECT 1 FROM lojas_pecas l WHERE l.profile_id = auth.uid() AND l.ativa)
        ))
      -- dono de loja de pecas: so para oficinas ATIVAS (clientes das lojas)
      OR (EXISTS (SELECT 1 FROM lojas_pecas WHERE profile_id = p)
          AND EXISTS (SELECT 1 FROM oficinas o2 WHERE o2.id IN (SELECT minhas_oficinas()) AND o2.ativa))
      -- colegas: a dona e a equipe da mesma oficina
      OR EXISTS (SELECT 1 FROM funcionarios f WHERE f.profile_id = p AND f.oficina_id IN (SELECT minhas_oficinas()))
      -- (121) o cliente NAO ve mais o perfil da equipe da oficina (decisao C; S-01)
      -- responsavel pelo pagamento que conversa com a oficina
      OR EXISTS (SELECT 1 FROM mensagens m WHERE m.pagador_id = p AND m.oficina_id IN (SELECT minhas_oficinas()));
$function$;

-- (2) S-02 -------------------------------------------------------------------------------------------------
DROP POLICY IF EXISTS agenda_update_funcionario ON agenda;
CREATE POLICY agenda_update_funcionario ON agenda FOR UPDATE
  USING (EXISTS (
    SELECT 1 FROM funcionarios f
     WHERE f.oficina_id = agenda.oficina_id AND f.profile_id = auth.uid() AND f.ativo = true AND f.cargo <> 'mecanico'))
  WITH CHECK (EXISTS (
    SELECT 1 FROM funcionarios f
     WHERE f.oficina_id = agenda.oficina_id AND f.profile_id = auth.uid() AND f.ativo = true AND f.cargo <> 'mecanico'));

-- (3a) conversas: quem da oficina participa ----------------------------------------------------------------
-- dona; funcionario ativo que nao e mecanico; mecanico ativo so no pedido cujo carro e dele
CREATE OR REPLACE FUNCTION public.equipe_ve_conversa(p_sol uuid, p_of uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (SELECT 1 FROM oficinas o WHERE o.id = p_of AND o.profile_id = auth.uid())
      OR EXISTS (
        SELECT 1 FROM funcionarios f
         WHERE f.oficina_id = p_of AND f.profile_id = auth.uid() AND f.ativo
           AND (f.cargo <> 'mecanico'
                OR EXISTS (SELECT 1 FROM agenda a WHERE a.solicitacao_id = p_sol AND a.oficina_id = p_of AND a.funcionario_id = f.id)));
$function$;
REVOKE ALL ON FUNCTION public.equipe_ve_conversa(uuid, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.equipe_ve_conversa(uuid, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.participa_conversa_oficina(p_sol uuid, p_of uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT eh_admin()
      OR EXISTS (SELECT 1 FROM solicitacoes WHERE id = p_sol AND cliente_id = auth.uid())
      OR equipe_ve_conversa(p_sol, p_of);
$function$;

CREATE OR REPLACE FUNCTION public.participa_conversa_v2(p_sol uuid, p_of uuid, p_pag uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT CASE WHEN p_pag IS NULL THEN participa_conversa_oficina(p_sol, p_of)
    ELSE eh_admin()
      OR equipe_ve_conversa(p_sol, p_of)
      OR (p_pag = auth.uid() AND eh_pagador_do_reparo(p_sol, p_pag))
  END;
$function$;

CREATE OR REPLACE FUNCTION public.pode_escrever_conversa(p_sol uuid, p_of uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT (equipe_ve_conversa(p_sol, p_of) AND pode_ver_solicitacao(p_sol))
      OR (
        EXISTS (SELECT 1 FROM solicitacoes WHERE id = p_sol AND cliente_id = auth.uid())
        AND (
          EXISTS (SELECT 1 FROM orcamentos WHERE solicitacao_id = p_sol AND oficina_id = p_of)
          OR EXISTS (SELECT 1 FROM agenda WHERE solicitacao_id = p_sol AND oficina_id = p_of)
          OR EXISTS (SELECT 1 FROM mensagens WHERE solicitacao_id = p_sol AND oficina_id = p_of)
          OR EXISTS (
            SELECT 1 FROM solicitacoes s
            JOIN emergencia_oficinas_notificadas n ON n.emergencia_id = s.emergencia_id
            WHERE s.id = p_sol AND n.oficina_id = p_of
          )
        )
      );
$function$;

CREATE OR REPLACE FUNCTION public.pode_escrever_conversa_v2(p_sol uuid, p_of uuid, p_pag uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT COALESCE(conversa_aberta(p_sol, p_of), false) AND CASE WHEN p_pag IS NULL THEN pode_escrever_conversa(p_sol, p_of)
    ELSE eh_pagador_do_reparo(p_sol, p_pag)
      AND EXISTS (SELECT 1 FROM orcamentos WHERE solicitacao_id = p_sol AND oficina_id = p_of AND status = 'aceito')
      AND (p_pag = auth.uid() OR equipe_ve_conversa(p_sol, p_of))
  END;
$function$;

-- (3b) de que lado e a mensagem ----------------------------------------------------------------------------
ALTER TABLE mensagens ADD COLUMN IF NOT EXISTS da_oficina boolean NOT NULL DEFAULT false;

-- mesma regra da 120: a dona da oficina da conversa ou alguem da equipe dela (ativo ou nao)
CREATE OR REPLACE FUNCTION public.mensagens_lado_remetente() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  NEW.da_oficina := EXISTS (SELECT 1 FROM oficinas o WHERE o.id = NEW.oficina_id AND o.profile_id = NEW.remetente_id)
    OR EXISTS (SELECT 1 FROM funcionarios f WHERE f.oficina_id = NEW.oficina_id AND f.profile_id = NEW.remetente_id);
  RETURN NEW;
END $$;
-- nome depois de mensagens_definir_oficina (gatilhos BEFORE rodam em ordem alfabetica: oficina_id ja definido)
DROP TRIGGER IF EXISTS mensagens_lado_remetente ON mensagens;
CREATE TRIGGER mensagens_lado_remetente BEFORE INSERT ON mensagens
  FOR EACH ROW EXECUTE FUNCTION public.mensagens_lado_remetente();

-- (3c) o que o usuario logado pode mudar numa mensagem: so "lida", e so a do outro lado
CREATE OR REPLACE FUNCTION public.mensagens_guarda_update() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_eu_oficina boolean;
BEGIN
  IF NOT chamada_de_usuario() THEN RETURN NEW; END IF;
  IF eh_admin() THEN RETURN NEW; END IF;
  -- tudo menos lida volta ao que era (texto, remetente, conversa, audio, transcricao, lado...)
  NEW := jsonb_populate_record(NEW, jsonb_build_object('lida', NEW.lida) || (to_jsonb(OLD) - 'lida'));
  IF NEW.lida IS NOT DISTINCT FROM OLD.lida THEN RETURN NEW; END IF;
  -- desmarcar nao existe na tela: fica como estava
  IF NEW.lida IS NOT TRUE THEN NEW.lida := OLD.lida; RETURN NEW; END IF;
  v_eu_oficina := EXISTS (SELECT 1 FROM oficinas o WHERE o.id = OLD.oficina_id AND o.profile_id = auth.uid())
    OR EXISTS (SELECT 1 FROM funcionarios f WHERE f.oficina_id = OLD.oficina_id AND f.profile_id = auth.uid());
  -- mesma ponta de quem escreveu (colega da oficina, ou o proprio motorista): nao marca
  IF v_eu_oficina = OLD.da_oficina OR OLD.remetente_id = auth.uid() THEN NEW.lida := OLD.lida; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS mensagens_guarda_update ON mensagens;
CREATE TRIGGER mensagens_guarda_update BEFORE UPDATE ON mensagens
  FOR EACH ROW EXECUTE FUNCTION public.mensagens_guarda_update();

-- antigas: o lado de quem escreveu (roda como postgres: o gatilho de update acima sai na 1a linha)
UPDATE mensagens m SET da_oficina = true
 WHERE m.da_oficina IS NOT TRUE
   AND (EXISTS (SELECT 1 FROM oficinas o WHERE o.id = m.oficina_id AND o.profile_id = m.remetente_id)
        OR EXISTS (SELECT 1 FROM funcionarios f WHERE f.oficina_id = m.oficina_id AND f.profile_id = m.remetente_id));

-- contagem de nao lidas do lado da oficina (Navbar, aba do app)
CREATE INDEX IF NOT EXISTS mensagens_oficina_nao_lidas_idx ON mensagens (oficina_id) WHERE lida IS NOT TRUE AND da_oficina = false;

-- (4) S-07 -------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.participa_cotacao_peca(p_cot uuid, p_forn uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT eh_admin()
      -- comprador: a dona da oficina da cotacao (a conversa de pecas e so dela, como a tabela)
      OR EXISTS (SELECT 1 FROM cotacoes_pecas c JOIN oficinas o ON o.id = c.oficina_id WHERE c.id = p_cot AND o.profile_id = auth.uid())
      -- fornecedor: so se a cotacao e para ele (alvo 'todos' ou fornecedor_unico = ele)
      OR (p_forn IN (SELECT minhas_lojas()) AND cotacao_alvo_permite(p_cot, 'loja', p_forn))
      OR (p_forn IN (SELECT id FROM oficinas WHERE profile_id = auth.uid()) AND cotacao_alvo_permite(p_cot, 'oficina', p_forn));
$function$;

-- (5) S-06 -------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.solicitacoes_endereco_guarda() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT chamada_de_usuario() THEN RETURN NEW; END IF;
  IF NEW.endereco IS NOT DISTINCT FROM OLD.endereco AND NEW.latitude IS NOT DISTINCT FROM OLD.latitude
     AND NEW.longitude IS NOT DISTINCT FROM OLD.longitude THEN
    RETURN NEW;
  END IF;
  IF EXISTS (SELECT 1 FROM orcamentos WHERE solicitacao_id = OLD.id) THEN
    RAISE EXCEPTION 'ENDERECO_COM_ORCAMENTO' USING ERRCODE = '42501';
  END IF;
  -- (121) sem orcamento: so pela rota do servidor (limite + aviso as oficinas novas)
  IF NOT eh_admin() THEN
    RAISE EXCEPTION 'ENDERECO_SO_PELA_ROTA' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;

NOTIFY pgrst, 'reload schema';
COMMIT;
