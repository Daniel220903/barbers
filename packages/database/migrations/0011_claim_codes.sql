-- Código de 6 dígitos que acompaña a cada QR de atención o de sello.
-- Solo funciona con la tarjeta del cliente al que se emitió y admite 5 intentos fallidos.
ALTER TABLE attendance_qr ADD COLUMN code_hash TEXT;
ALTER TABLE attendance_qr ADD COLUMN attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0);
ALTER TABLE loyalty_claims ADD COLUMN code_hash TEXT;
ALTER TABLE loyalty_claims ADD COLUMN attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0);
