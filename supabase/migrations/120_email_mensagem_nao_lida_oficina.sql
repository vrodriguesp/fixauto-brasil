-- 120: e-mail a OFICINA quando a mensagem do lado do motorista fica 15 min sem ser lida (dono 28/11, ponto 5;
-- lib/email-mensagem-nao-lida-oficina.ts, tarefa POST /api/tarefas/mensagens-nao-lidas a cada 5 min).
--  - "lado do motorista" = quem escreveu nao e a dona da oficina nem alguem da equipe dela (funcionarios): o
--    dono do pedido ou quem paga o reparo (acidente, mensagens.pagador_id). "Lida" = mensagens.lida, que o chat
--    da oficina (site e app) grava ao abrir a conversa.
--  - emails_mensagem_oficina e a trava anti-spam: uma linha por conversa (pedido + oficina + quem paga; zero-uuid
--    na conversa normal) com avisado_ate = hora da ultima mensagem do motorista que o ultimo e-mail cobriu.
--    Regra (reservar_emails_mensagem_oficina): manda 1 e-mail quando ha mensagem nao lida do motorista com 15 min
--    ou mais, mais nova que avisado_ate, e a oficina ja leu tudo o que o e-mail anterior cobriu. Varias mensagens
--    seguidas = 1 e-mail; novo e-mail so depois de a oficina ler e o motorista escrever de novo.
--  - so conta o que o motorista DIGITOU (dono 28/11, resposta 2): mensagens.automatica (nova) marca as mensagens
--    que o sistema grava no chat em nome de alguem ("confirmei a nova data", telefone compartilhado, cancelamento,
--    resumo do orcamento...). O gatilho mensagens_marcar_automatica decide pelo papel do banco, nunca pelo corpo:
--    so INSERT feito pelo proprio usuario logado (papel 'authenticated' - chat do site e do app) e digitado;
--    servidor (service_role), psql e qualquer outro caminho = automatica. Mensagens antigas ficam false (nao ha
--    como saber); so as das ultimas 24 h contam, entao isso so vale no primeiro dia.
--  - so mensagens das ultimas 24 h disparam (mensagem antiga nao lida, de antes do deploy, nunca manda e-mail).
--  - sem o texto da mensagem: a tabela nao guarda nada da conversa.
--  - so UMA FK (solicitacao_id): duas FKs (oficinas e profiles) fizeram o PostgREST ver uma juncao e quebrar os
--    embeds na 116 (ver 117).
--
-- Aditiva e idempotente (pode rodar 2x). Transacao unica: psql -1 -v ON_ERROR_STOP=1 -f 120_email_mensagem_nao_lida_oficina.sql
-- Segura ANTES do build: o codigo no ar nao le nada disto. Codigo novo SEM esta migracao: a tarefa devolve erro
-- no log e nenhum e-mail sai (chat, sino e push seguem iguais).
--
-- Rollback (so depois de voltar o codigo e tirar a linha do crontab):
--   DROP FUNCTION IF EXISTS reservar_emails_mensagem_oficina(timestamptz, integer, integer, integer);
--   DROP TABLE IF EXISTS emails_mensagem_oficina;
--   DROP INDEX IF EXISTS mensagens_nao_lidas_idx;
--   DROP TRIGGER IF EXISTS mensagens_marcar_automatica ON mensagens; DROP FUNCTION IF EXISTS mensagens_marcar_automatica();
--   ALTER TABLE mensagens DROP COLUMN IF EXISTS automatica;
--   NOTIFY pgrst, 'reload schema';
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS emails_mensagem_oficina (
  solicitacao_id uuid NOT NULL REFERENCES solicitacoes(id) ON DELETE CASCADE,
  oficina_id uuid NOT NULL,
  -- mensagens.pagador_id da conversa; zero-uuid = conversa normal com o dono do pedido
  pagador_chave uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000000',
  avisado_ate timestamptz NOT NULL,
  enviado_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (solicitacao_id, oficina_id, pagador_chave)
);
CREATE INDEX IF NOT EXISTS emails_mensagem_oficina_oficina_idx ON emails_mensagem_oficina (oficina_id);

-- so o servidor (chave de servico) le e grava
ALTER TABLE emails_mensagem_oficina ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON emails_mensagem_oficina FROM anon, authenticated;

-- mensagem gravada pelo sistema (servidor) x digitada pelo usuario logado (chat do site/app)
ALTER TABLE mensagens ADD COLUMN IF NOT EXISTS automatica boolean NOT NULL DEFAULT false;
-- SECURITY INVOKER de proposito: current_user e o papel de quem grava ('authenticated' pelo PostgREST com o login
-- do usuario; 'service_role' pelo servidor). O valor vindo do cliente e sempre sobrescrito.
CREATE OR REPLACE FUNCTION mensagens_marcar_automatica() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.automatica := (current_user <> 'authenticated');
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS mensagens_marcar_automatica ON mensagens;
CREATE TRIGGER mensagens_marcar_automatica BEFORE INSERT ON mensagens
  FOR EACH ROW EXECUTE FUNCTION mensagens_marcar_automatica();

-- a tarefa roda a cada 5 min: so as nao lidas entram no indice (pequeno)
CREATE INDEX IF NOT EXISTS mensagens_nao_lidas_idx ON mensagens (created_at) WHERE lida IS NOT TRUE;

-- Reserva (e devolve) as conversas que devem receber o e-mail agora. Grava a trava na mesma instrucao; quem chama
-- manda os e-mails e, se um envio falhar, volta avisado_ate para `anterior` (ou apaga a linha se era a 1.a vez).
-- O advisory lock impede duas execucoes ao mesmo tempo de reservarem a mesma conversa.
CREATE OR REPLACE FUNCTION reservar_emails_mensagem_oficina(
  p_agora timestamptz DEFAULT now(), p_espera_min integer DEFAULT 15, p_janela_horas integer DEFAULT 24, p_limite integer DEFAULT 200
) RETURNS TABLE (solicitacao_id uuid, oficina_id uuid, pagador_id uuid, nao_lidas integer, avisado_ate timestamptz, anterior timestamptz)
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT pg_advisory_xact_lock(hashtext('reservar_emails_mensagem_oficina'));
  WITH cliente AS (
    -- nao lidas, DIGITADAS pelo lado do motorista (nem a dona nem a equipe da oficina; nada gravado pelo sistema)
    SELECT m.solicitacao_id, m.oficina_id, m.pagador_id, m.created_at
      FROM mensagens m
      JOIN oficinas o ON o.id = m.oficina_id
     WHERE m.lida IS NOT TRUE
       AND m.automatica IS NOT TRUE
       AND m.created_at <= p_agora
       AND m.remetente_id IS DISTINCT FROM o.profile_id
       AND NOT EXISTS (SELECT 1 FROM funcionarios f WHERE f.oficina_id = m.oficina_id AND f.profile_id = m.remetente_id)
  ),
  conversas AS (
    SELECT c.solicitacao_id, c.oficina_id, c.pagador_id, count(*)::integer AS n, max(c.created_at) AS ultima
      FROM cliente c
     GROUP BY c.solicitacao_id, c.oficina_id, c.pagador_id
  ),
  alvo AS (
    SELECT cv.*, e.avisado_ate AS anterior
      FROM conversas cv
      LEFT JOIN emails_mensagem_oficina e
        ON e.solicitacao_id = cv.solicitacao_id AND e.oficina_id = cv.oficina_id
       AND e.pagador_chave = coalesce(cv.pagador_id, '00000000-0000-0000-0000-000000000000'::uuid)
     WHERE EXISTS (
             -- ha mensagem nao lida com 15 min ou mais, das ultimas 24 h, mais nova que o ultimo e-mail
             SELECT 1 FROM cliente c
              WHERE c.solicitacao_id = cv.solicitacao_id AND c.oficina_id = cv.oficina_id
                AND c.pagador_id IS NOT DISTINCT FROM cv.pagador_id
                AND c.created_at <= p_agora - make_interval(mins => p_espera_min)
                AND c.created_at > p_agora - make_interval(hours => p_janela_horas)
                AND (e.avisado_ate IS NULL OR c.created_at > e.avisado_ate))
       AND (e.avisado_ate IS NULL OR NOT EXISTS (
             -- a oficina ainda nao leu o que o e-mail anterior cobriu: nada de segundo e-mail
             SELECT 1 FROM cliente c
              WHERE c.solicitacao_id = cv.solicitacao_id AND c.oficina_id = cv.oficina_id
                AND c.pagador_id IS NOT DISTINCT FROM cv.pagador_id
                AND c.created_at <= e.avisado_ate))
     ORDER BY cv.ultima
     LIMIT p_limite
  ),
  gravado AS (
    INSERT INTO emails_mensagem_oficina AS t (solicitacao_id, oficina_id, pagador_chave, avisado_ate, enviado_em)
    SELECT a.solicitacao_id, a.oficina_id, coalesce(a.pagador_id, '00000000-0000-0000-0000-000000000000'::uuid), a.ultima, p_agora
      FROM alvo a
    ON CONFLICT ON CONSTRAINT emails_mensagem_oficina_pkey
      DO UPDATE SET avisado_ate = EXCLUDED.avisado_ate, enviado_em = EXCLUDED.enviado_em
    RETURNING t.solicitacao_id, t.oficina_id, t.pagador_chave
  )
  SELECT a.solicitacao_id, a.oficina_id, a.pagador_id, a.n, a.ultima, a.anterior
    FROM alvo a
    JOIN gravado g ON g.solicitacao_id = a.solicitacao_id AND g.oficina_id = a.oficina_id
     AND g.pagador_chave = coalesce(a.pagador_id, '00000000-0000-0000-0000-000000000000'::uuid);
$$;
REVOKE ALL ON FUNCTION reservar_emails_mensagem_oficina(timestamptz, integer, integer, integer) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION reservar_emails_mensagem_oficina(timestamptz, integer, integer, integer) TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
