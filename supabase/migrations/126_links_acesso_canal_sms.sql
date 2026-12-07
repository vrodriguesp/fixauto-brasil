-- 126: links dos SMS entram direto na conta (dono 07/12, opcao B + E da revisao do Fable).
-- O SMS ao motorista ("chegou orcamento", lembrete) e o SMS do admin as oficinas levam
-- bipfix.com/s/<chave curta de 10 caracteres> (lib/chave-sms.ts); a linha fica em links_acesso
-- como a do e-mail (so o hash, uso unico, so o toque gasta), com canal 'sms' e validade de 72 h.
-- canal serve para medir (usado_em por canal) e para a limpeza: a linha do SMS fica 30 dias
-- depois de vencer, para o link velho ainda oferecer o codigo para o e-mail da conta.
-- Aditiva e idempotente (so uma coluna com default; nenhuma chave estrangeira nova, nenhum
-- embed muda); o indice unico de token_hash e a funcao link_acesso_usar servem como estao.
-- Aplicar com psql -v ON_ERROR_STOP=1 -1 ANTES do restart do site.

ALTER TABLE links_acesso ADD COLUMN IF NOT EXISTS canal text NOT NULL DEFAULT 'email';

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'links_acesso_canal_check') THEN
    ALTER TABLE links_acesso ADD CONSTRAINT links_acesso_canal_check CHECK (canal IN ('email', 'sms'));
  END IF;
END $$;
