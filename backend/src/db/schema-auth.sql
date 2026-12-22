-- Xác thực nâng cao: 2FA (TOTP), OAuth giả lập, quản lý phiên. Chạy lại nhiều lần được.
ALTER TABLE users ADD COLUMN IF NOT EXISTS two_factor_enabled BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE users ADD COLUMN IF NOT EXISTS password_set BOOLEAN NOT NULL DEFAULT true;

CREATE TABLE IF NOT EXISTS user_two_factor (
  user_id         INT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  secret          VARCHAR(64) NOT NULL,
  confirmed_at    TIMESTAMPTZ,
  last_used_step  BIGINT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS recovery_codes (
  id          SERIAL PRIMARY KEY,
  user_id     INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_hash   CHAR(64) NOT NULL,
  used_at     TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_recovery_codes_user ON recovery_codes(user_id);

-- Phiên đăng nhập dở dang: đã đúng mật khẩu (hoặc đã qua OAuth), còn thiếu mã 2FA
CREATE TABLE IF NOT EXISTS auth_challenges (
  id          SERIAL PRIMARY KEY,
  user_id     INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  CHAR(64) NOT NULL UNIQUE,
  attempts    INT NOT NULL DEFAULT 0,
  expires_at  TIMESTAMPTZ NOT NULL,
  used_at     TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS oauth_identities (
  id          SERIAL PRIMARY KEY,
  provider    VARCHAR(20) NOT NULL,
  subject     VARCHAR(100) NOT NULL,
  user_id     INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  email       VARCHAR(100) NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (provider, subject)
);
CREATE INDEX IF NOT EXISTS ix_oauth_identities_user ON oauth_identities(user_id);

CREATE TABLE IF NOT EXISTS oauth_states (
  state_hash  CHAR(64) PRIMARY KEY,
  expires_at  TIMESTAMPTZ NOT NULL,
  used_at     TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS oauth_codes (
  code_hash   CHAR(64) PRIMARY KEY,
  state_hash  CHAR(64),
  claims      JSONB NOT NULL,
  expires_at  TIMESTAMPTZ NOT NULL,
  used_at     TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'qa_readonly') THEN
    GRANT SELECT ON oauth_identities TO qa_readonly;
    REVOKE SELECT ON user_two_factor, recovery_codes, auth_challenges, oauth_states, oauth_codes FROM qa_readonly;
  END IF;
END $$;
