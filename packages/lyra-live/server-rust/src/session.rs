//! A shared-password login with signed session cookies. Tokens are
//! `v1.<scope>.<id>.<expires>.<mac>`, an HMAC-SHA256 over everything before the MAC; nothing
//! secret is inside them and the server keeps no session table, so a restart keeps people signed
//! in until expiry.

use std::fmt;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use hmac::{Hmac, KeyInit, Mac};
use sha2::{Digest, Sha256};
use subtle::ConstantTimeEq;

use crate::host::RequestInfo;

type HmacSha256 = Hmac<Sha256>;

const MAX_TOKEN_CHARS: usize = 200;
const MAX_PASSWORD_CHARS: usize = 256;

/// A verified session.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Session {
    /// The random session id (24 base64url characters).
    pub id: String,
    /// Expiry in milliseconds since the Unix epoch.
    pub expires_ms: u64,
}

/// Issues and verifies session cookies for one shared password. `Debug` hides the secrets.
#[derive(Clone)]
pub struct PasswordSessions {
    password: String,
    secret: Vec<u8>,
    scope: String,
    cookie: String,
    path: String,
    lifetime: Duration,
    secure: bool,
}

impl fmt::Debug for PasswordSessions {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("PasswordSessions")
            .field("scope", &self.scope)
            .field("cookie", &self.cookie)
            .field("path", &self.path)
            .field("lifetime", &self.lifetime)
            .finish_non_exhaustive()
    }
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| u64::try_from(d.as_millis()).unwrap_or(u64::MAX))
}

fn is_cookie_name(name: &str) -> bool {
    !name.is_empty()
        && name.bytes().all(|b| {
            b.is_ascii_alphanumeric()
                || matches!(
                    b,
                    b'!' | b'#'
                        | b'$'
                        | b'%'
                        | b'&'
                        | b'\''
                        | b'*'
                        | b'+'
                        | b'-'
                        | b'.'
                        | b'^'
                        | b'_'
                        | b'`'
                        | b'|'
                        | b'~'
                )
        })
}

fn is_cookie_path(path: &str) -> bool {
    path.starts_with('/')
        && path
            .bytes()
            .all(|b| (0x21..=0x7E).contains(&b) && b != b';')
}

impl PasswordSessions {
    /// Sessions for `password`, signed with `secret` (at least 32 bytes), in a cookie named
    /// `cookie` scoped to `path`, valid for `lifetime`; the cookie is `Secure` unless
    /// [`Self::insecure_cookies`] is called.
    ///
    /// # Errors
    ///
    /// A message when the password is shorter than 8 characters or exceeds 256 UTF-16 code units,
    /// the secret has fewer than 32 bytes, or `cookie` / `path` cannot be safely written in a
    /// `Set-Cookie` header.
    pub fn new(
        password: &str,
        secret: &str,
        cookie: &str,
        path: &str,
        lifetime: Duration,
    ) -> Result<Self, crate::ConfigError> {
        if password.chars().count() < 8 {
            return Err(crate::ConfigError::new(
                "the password needs at least 8 characters",
            ));
        }
        if password.encode_utf16().count() > MAX_PASSWORD_CHARS {
            return Err(crate::ConfigError::new(
                "the password may have at most 256 characters",
            ));
        }
        if secret.len() < 32 {
            return Err(crate::ConfigError::new(
                "the session secret needs at least 32 characters",
            ));
        }
        if !is_cookie_name(cookie) {
            return Err(crate::ConfigError::new(
                "the session cookie name must be an HTTP token",
            ));
        }
        if !is_cookie_path(path) {
            return Err(crate::ConfigError::new(
                "the session cookie path must start with '/' and hold no ';' or control characters",
            ));
        }
        Ok(Self {
            password: password.to_owned(),
            secret: secret.as_bytes().to_vec(),
            scope: "chat".to_owned(),
            cookie: cookie.to_owned(),
            path: path.to_owned(),
            lifetime,
            secure: true,
        })
    }

    /// Leaves `Secure` off the cookie, for local HTTP testing only.
    #[must_use]
    pub fn insecure_cookies(mut self) -> Self {
        self.secure = false;
        self
    }

    /// The session lifetime.
    #[must_use]
    pub fn lifetime(&self) -> Duration {
        self.lifetime
    }

    fn mac(&self, body: &str) -> Vec<u8> {
        let mut mac =
            HmacSha256::new_from_slice(&self.secret).expect("HMAC accepts any key length");
        mac.update(body.as_bytes());
        mac.finalize().into_bytes().to_vec()
    }

    /// A hex HMAC tag of `label`, truncated to 16 characters: a salted identifier for logs and
    /// stores that never reveals its input.
    #[must_use]
    pub fn tag(&self, label: &str) -> String {
        self.mac(label)
            .iter()
            .take(8)
            .map(|b| format!("{b:02x}"))
            .collect()
    }

    /// Constant-time password check: both sides are hashed to a fixed length first, so neither
    /// the content nor the length of the password leaks through timing.
    #[must_use]
    pub fn password_matches(&self, candidate: &str) -> bool {
        if candidate.is_empty() || candidate.encode_utf16().count() > MAX_PASSWORD_CHARS {
            return false;
        }
        let a = Sha256::digest(candidate.as_bytes());
        let b = Sha256::digest(self.password.as_bytes());
        a.as_slice().ct_eq(b.as_slice()).into()
    }

    /// A new session token.
    #[must_use]
    pub fn issue(&self) -> String {
        let id = URL_SAFE_NO_PAD.encode(
            uuid::Uuid::new_v4()
                .as_bytes()
                .iter()
                .chain(&uuid::Uuid::new_v4().as_bytes()[..2])
                .copied()
                .collect::<Vec<u8>>(),
        );
        let lifetime = u64::try_from(self.lifetime.as_millis()).unwrap_or(u64::MAX);
        let body = format!(
            "v1.{}.{id}.{}",
            self.scope,
            now_ms().saturating_add(lifetime)
        );
        format!("{body}.{}", URL_SAFE_NO_PAD.encode(self.mac(&body)))
    }

    /// The session a token carries, when its signature, scope and expiry hold.
    #[must_use]
    pub fn verify(&self, token: &str) -> Option<Session> {
        if token.is_empty() || token.len() > MAX_TOKEN_CHARS {
            return None;
        }
        let parts: Vec<&str> = token.split('.').collect();
        let [version, scope, id, expires, signature] = parts.as_slice() else {
            return None;
        };
        if *version != "v1" || *scope != self.scope {
            return None;
        }
        let id_ok = id.len() == 24
            && id
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_');
        let expires_ok =
            (1..=15).contains(&expires.len()) && expires.bytes().all(|b| b.is_ascii_digit());
        if !id_ok || !expires_ok {
            return None;
        }
        let expected = URL_SAFE_NO_PAD.encode(self.mac(&parts[..4].join(".")));
        if !bool::from(expected.as_bytes().ct_eq(signature.as_bytes())) {
            return None;
        }
        let expires_ms: u64 = expires.parse().ok()?;
        (expires_ms > now_ms()).then(|| Session {
            id: (*id).to_owned(),
            expires_ms,
        })
    }

    /// The request's valid session, read from its cookie.
    #[must_use]
    pub fn session(&self, request: &RequestInfo) -> Option<Session> {
        self.verify(request.cookie(&self.cookie)?)
    }

    /// The `set-cookie` value carrying `token`.
    #[must_use]
    pub fn cookie(&self, token: &str) -> String {
        self.cookie_with_age(token, self.lifetime.as_secs())
    }

    /// The `set-cookie` value that signs the caller out.
    #[must_use]
    pub fn cleared_cookie(&self) -> String {
        self.cookie_with_age("", 0)
    }

    fn cookie_with_age(&self, token: &str, max_age: u64) -> String {
        let secure = if self.secure { "; Secure" } else { "" };
        format!(
            "{}={token}; Path={}; HttpOnly; SameSite=Strict; Max-Age={max_age}{secure}",
            self.cookie, self.path
        )
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sessions() -> PasswordSessions {
        PasswordSessions::new(
            "correct horse",
            &"s".repeat(32),
            "lyra-live",
            "/live-api",
            Duration::from_secs(3600),
        )
        .unwrap()
    }

    #[test]
    fn issues_and_verifies_tokens() {
        let sessions = sessions();
        let token = sessions.issue();
        let session = sessions.verify(&token).unwrap();
        assert_eq!(session.id.len(), 24);
        let mut forged = token.clone();
        forged.pop();
        forged.push(if token.ends_with('A') { 'B' } else { 'A' });
        assert_eq!(sessions.verify(&forged), None);
        let other = PasswordSessions::new(
            "correct horse",
            &"t".repeat(32),
            "lyra-live",
            "/",
            Duration::from_secs(60),
        )
        .unwrap();
        assert_eq!(other.verify(&token), None);
        assert!(sessions.cookie(&token).ends_with("Max-Age=3600; Secure"));
        assert!(
            sessions
                .clone()
                .insecure_cookies()
                .cleared_cookie()
                .ends_with("Max-Age=0")
        );
    }

    #[test]
    fn checks_passwords() {
        let sessions = sessions();
        assert!(sessions.password_matches("correct horse"));
        assert!(!sessions.password_matches("correct horsE"));
        assert!(!sessions.password_matches(""));
        assert!(
            PasswordSessions::new("short", &"s".repeat(32), "c", "/", Duration::from_secs(1))
                .is_err()
        );
        // A password over 256 UTF-16 units would never be accepted by password_matches.
        assert!(
            PasswordSessions::new(
                &"a".repeat(257),
                &"s".repeat(32),
                "c",
                "/",
                Duration::from_secs(1)
            )
            .is_err()
        );
        // 129 non-BMP chars = 258 UTF-16 units (> 256).
        assert!(
            PasswordSessions::new(
                &"😀".repeat(129),
                &"s".repeat(32),
                "c",
                "/",
                Duration::from_secs(1)
            )
            .is_err()
        );
        // Exactly 256 units is accepted and matches.
        let max_pw = "a".repeat(256);
        let ok = PasswordSessions::new(&max_pw, &"s".repeat(32), "c", "/", Duration::from_secs(1))
            .expect("256 units fits");
        assert!(ok.password_matches(&max_pw));
    }

    #[test]
    fn rejects_invalid_cookie_names_and_paths() {
        let secret = "s".repeat(32);
        for bad_cookie in ["", "a;b", "a=b", "a b", "bad\r\n", "café"] {
            assert!(
                PasswordSessions::new(
                    "valid-pass",
                    &secret,
                    bad_cookie,
                    "/",
                    Duration::from_secs(60)
                )
                .is_err(),
                "cookie {bad_cookie:?}"
            );
        }
        for bad_path in ["", "api/live", "/a; Secure", "/a b", "/a\r\n", "/café"] {
            assert!(
                PasswordSessions::new(
                    "valid-pass",
                    &secret,
                    "lyra-live",
                    bad_path,
                    Duration::from_secs(60)
                )
                .is_err(),
                "path {bad_path:?}"
            );
        }
    }

    #[test]
    fn verifies_a_token_in_the_node_format() {
        // Same format and HMAC as the Node site: v1.chat.<24 id chars>.<expires ms>.<base64url mac>.
        let sessions = sessions();
        let body = "v1.chat.AAAAAAAAAAAAAAAAAAAAAAAA.99999999999999";
        let token = format!("{body}.{}", URL_SAFE_NO_PAD.encode(sessions.mac(body)));
        assert!(sessions.verify(&token).is_some());
    }

    #[test]
    fn refuses_a_token_that_is_correctly_signed_but_not_a_running_session() {
        let sessions = sessions();
        let id = "A".repeat(24);
        for body in [
            format!("v1.chat.{id}.1"),
            format!("v1.chat.{id}.0000099999999999"),
            format!("v1.chat.{id}.+9999999999999"),
            format!("v1.chat.{}.99999999999999", "A".repeat(23)),
            format!("v1.chat.{}/.99999999999999", "A".repeat(23)),
            format!("v2.chat.{id}.99999999999999"),
            format!("v1.admin.{id}.99999999999999"),
            format!("v1.chat.{id}"),
            format!("v1.chat.{id}.99999999999999.extra"),
        ] {
            let token = format!("{body}.{}", URL_SAFE_NO_PAD.encode(sessions.mac(&body)));
            assert_eq!(sessions.verify(&token), None, "{token}");
        }
        for token in [String::new(), "x".repeat(100_000)] {
            assert_eq!(sessions.verify(&token), None);
        }
        let short = PasswordSessions::new(
            "correct horse",
            &"s".repeat(31),
            "lyra-live",
            "/",
            Duration::from_secs(60),
        );
        assert!(short.is_err(), "a secret of 31 characters");
    }
}
