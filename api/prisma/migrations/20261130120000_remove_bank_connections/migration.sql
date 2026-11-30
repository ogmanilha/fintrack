-- Remove a conexão bancária (Pluggy): o projeto segue só com importação de extratos OFX/CSV.
DROP TABLE IF EXISTS "BankAccountLink";
DROP TABLE IF EXISTS "BankConnection";
DROP TYPE IF EXISTS "BankProvider";
