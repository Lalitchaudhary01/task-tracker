# ArthoVista Zero-Knowledge Password Manager — Security Architecture

## 1. Key Hierarchy & Derivation (2SKD)
- **Account Credentials Isolation**: Vault authentication uses a dedicated **Master Password** (separate from the ArthoVista login password) combined with a cryptographically random client-generated **Secret Key** (`AV1-...`).
- **Argon2id + HKDF-SHA256 (`features/passwords/lib/crypto.ts`)**:
  - `hash-wasm` runs Argon2id (`memorySize: 65536 KiB`, `iterations: 3`, `parallelism: 1`) over `MasterPassword` + `(kdfSalt || HKDF(SecretKey))`.
  - HKDF-SHA256 separates the output into:
    1. **`AUK` (Account Unlock Key)**: Non-exportable Web Crypto AES-256-GCM key kept **only in React memory refs** while unlocked.
    2. **`authProof`**: Base64 proof transmitted to the server and verified against a per-user `scrypt` hash stored in `VaultAccount.authProofHash`.

## 2. Envelope Encryption & Metadata Confidentiality
- Each vault owns an independent 256-bit `VaultKey` (`CryptoKey`) wrapped by `AUK` (`A256GCM-V2`, AAD `arthovista-vault-v2:<userId>`) for personal vaults, or wrapped per-recipient via `RSA-OAEP-256` (`VaultKeyEnvelope`) for shared vaults.
- Every item generates an ephemeral 256-bit **Item DEK** (`AES-256-GCM`), encrypts the full JSON payload (`title`, `username`, `password`, `url`, `category`, `notes`, `customFields`, `totpSecret`, card/identity/SSH/DB/API fields) in the browser with AAD `vault:<vaultId>`, and stores only ciphertext + IV + auth tag + wrapped DEK in PostgreSQL (`VaultItem`).
- All search queries execute locally in memory over decrypted items (`getItemSearchableText`). PostgreSQL never stores searchable plaintext titles or usernames.

## 3. Shared Vaults & Secure Sharing
- Each initialized vault account registers an `RSA-OAEP` (SHA-256, 2048-bit) keypair (`VaultUserKey`). The private key is encrypted client-side with `AUK` (`arthovista-rsa-priv-v1:<userId>`).
- **Shared Vaults**: Members (`VIEWER`, `EDITOR`, `MANAGER`) receive `VaultKey` wrapped directly under their `RSA-OAEP-256` public key. Administrators cannot decrypt or read another employee's personal or uninvited shared vaults.
- **Internal Item Shares (`VaultShareRecipient`)**: Wrap the item's DEK per recipient public key (`VIEW`, `COPY`, `EDIT`, expiring/revocable).
- **External Expiring Links (`/share/[token]#<secret>`)**: Encrypt an isolated snapshot JSON under a fresh random 256-bit share secret. Only `SHA-256(token)` is persisted on the server (`VaultShare.shareTokenHash`); the decryption secret remains strictly in the URL `#fragment`, which is never sent in HTTP requests. `/share/:path*` routes return `Cache-Control: no-store`, `Referrer-Policy: no-referrer`, and `X-Robots-Tag: noindex, nofollow`.

## 4. Watchtower, Authenticator & Clipboard
- **Watchtower** scores weak/reused/old/missing-2FA/expiring/incomplete items locally in browser memory. Breach checks use the Have I Been Pwned k-anonymity range API (sending only the first 5 hex characters of `SHA-1(password)`).
- **Authenticator** derives 6-digit RFC 6238 TOTP tokens locally using `otpauth` from encrypted `totpSecret` fields.
- **Clipboard** clears secrets best-effort after 30 seconds (only when clipboard contents still match the copied secret) and warns users that OS clipboard history or browser permission rules may restrict clearing.

## 5. Versioning, Trash, Recovery & Legacy Migration
- **Recovery Key (`AVREC-...`)**: Encrypts an offline key bundle (RSA private key PKCS8 + personal vault keys) using Argon2id + AES-256-GCM (`arthovista-recovery-v1:<userId>`). Neither workspace administrators nor the database can decrypt user vaults without the user's Master Password + Secret Key or a valid `AVREC` recovery key.
- **Legacy Migration Disclosure**: Older `PasswordEntry` records encrypted under the legacy server-side key (`AUTH_SECRET` derivation) are **not** zero-knowledge until migrated. When migrating via `LegacyMigrationModal`, records are decrypted once over the authenticated legacy server boundary, re-encrypted inside the browser under the user's zero-knowledge `VaultKey`, verified, and marked migrated (`migratedAt`) while retaining legacy rows for recoverable rollback safety.
- **Audit Logging (`VaultAuditEvent`)**: Recursively strips secret fields via `sanitizeAuditMetadata` before saving non-secret operational events and exposes per-vault / manager filtering.
