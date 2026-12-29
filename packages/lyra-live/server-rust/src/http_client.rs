//! The outgoing HTTP client of the connectors and the open-data tools.

use std::sync::atomic::{AtomicBool, Ordering};

static MISSING: AtomicBool = AtomicBool::new(false);

/// Builds a client that trusts the certificate authorities of the operating system. A system
/// without any, such as a minimal container image, gets a client that trusts none: plain `http`
/// works, and every HTTPS request fails its certificate check.
pub(crate) fn build(
    configure: impl Fn(reqwest::ClientBuilder) -> reqwest::ClientBuilder,
) -> reqwest::Result<reqwest::Client> {
    let builder = || configure(reqwest::Client::builder());
    builder().build().or_else(|_| {
        let client = builder().tls_certs_only([]).build()?;
        MISSING.store(true, Ordering::Relaxed);
        Ok(client)
    })
}

/// Whether a connector was created without any trusted certificate authority on this system, so
/// that all its HTTPS requests fail. Install the CA certificates and restart the program.
#[must_use]
pub fn ca_certificates_missing() -> bool {
    MISSING.load(Ordering::Relaxed)
}
