-- 119 (28/11, decisao B1 do dono): o motorista muda o endereco do pedido SO ate chegar o primeiro orcamento;
-- as oficinas perto do endereco novo (pelo raio delas) recebem o pedido como na criacao. A mudanca passa pela
-- rota POST /api/solicitacoes/[id]/endereco (service role), que confere tudo e avisa as oficinas novas.
--  (a) pedido_convites.origem ganha 'endereco_alterado': quem ja tinha recebido o pedido (aviso no sino ou
--      "sem interesse") e ficou fora do raio novo continua vendo o pedido, SEM aviso novo (mesma ideia do
--      'tipo_alterado' da 085). So alarga o CHECK: nenhuma linha muda.
--  (b) guarda no banco: o navegador/app do motorista (solicitacoes_update, 001) nao muda endereco/coordenadas
--      de um pedido que ja tem orcamento - nem por fora da rota. O nome do gatilho vem ANTES de
--      'solicitacoes_privacidade' na ordem alfabetica (os BEFORE do Postgres rodam por nome), entao ele ve o
--      endereco que chegou, antes de virar so a area.
-- Aditiva e idempotente (DROP ... IF EXISTS + CREATE, OR REPLACE). NAO aplicar em producao sem o OK do dono.
-- Aplicar com psql -v ON_ERROR_STOP=1 -1 -f. Rollback: DROP TRIGGER solicitacoes_endereco_guarda ON solicitacoes;
-- DROP FUNCTION solicitacoes_endereco_guarda(); o CHECK largo pode ficar.
BEGIN;

ALTER TABLE pedido_convites DROP CONSTRAINT IF EXISTS pedido_convites_origem_check;
ALTER TABLE pedido_convites ADD CONSTRAINT pedido_convites_origem_check
  CHECK (origem IN ('admin', 'tipo_alterado', 'endereco_alterado'));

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
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS solicitacoes_endereco_guarda ON public.solicitacoes;
CREATE TRIGGER solicitacoes_endereco_guarda BEFORE UPDATE ON public.solicitacoes
  FOR EACH ROW EXECUTE FUNCTION public.solicitacoes_endereco_guarda();

COMMIT;
