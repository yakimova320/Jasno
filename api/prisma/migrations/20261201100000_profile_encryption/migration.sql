-- E04 (#190): профиль (адрес и номера) шифруется своим ключом документа.
-- null — профиль ещё открытый (до ключа архива): браузер зашифрует его через POST /crypto/legacy.

ALTER TABLE "Cabinet" ADD COLUMN "profileKeyId" TEXT;
