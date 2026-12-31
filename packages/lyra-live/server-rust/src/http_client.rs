//! The outgoing HTTP client of the connectors and the open-data tools.

use std::net::{Ipv4Addr, Ipv6Addr};
use std::sync::atomic::{AtomicBool, Ordering};

static MISSING: AtomicBool = AtomicBool::new(false);

/// True only for an `http` or `https` URL whose parsed host is loopback (`localhost`,
/// `127.0.0.0/8` or `::1`). Lookalike hostnames such as `localhost.example.com` or
/// `127.0.0.1.evil.com` return `false`.
#[must_use]
pub fn is_loopback_url(url: &str) -> bool {
    let Ok(parsed) = reqwest::Url::parse(url) else {
        return false;
    };
    if !matches!(parsed.scheme(), "http" | "https") {
        return false;
    }
    let Some(host) = parsed.host_str() else {
        return false;
    };
    if host.eq_ignore_ascii_case("localhost") {
        return true;
    }
    if let Ok(ip) = host.parse::<Ipv4Addr>() {
        return ip.is_loopback();
    }
    host.strip_prefix('[')
        .and_then(|inner| inner.strip_suffix(']'))
        .and_then(|inner| inner.parse::<Ipv6Addr>().ok())
        .is_some_and(|ip| ip.is_loopback())
}

/// Builds a client that refuses redirects and trusts the certificate authorities of the operating
/// system. A system without any, such as a minimal container image, gets a client that trusts
/// none: plain `http` works, and every HTTPS request fails its certificate check.
pub(crate) fn build(
    configure: impl Fn(reqwest::ClientBuilder) -> reqwest::ClientBuilder,
) -> reqwest::Result<reqwest::Client> {
    let builder =
        || configure(reqwest::Client::builder()).redirect(reqwest::redirect::Policy::none());
    builder().build().or_else(|_| {
        let client = builder().tls_certs_only([]).build()?;
        MISSING.store(true, Ordering::Relaxed);
        Ok(client)
    })
}

/// Builds a connector client for `base_url`: refuses redirects and bypasses system HTTP proxies
/// (`no_proxy`) when `base_url` parses to a loopback host. Because redirects are disabled, a
/// loopback client can never be redirected off loopback without going through the proxy.
pub(crate) fn build_for_url(
    base_url: &str,
    configure: impl Fn(reqwest::ClientBuilder) -> reqwest::ClientBuilder,
) -> reqwest::Result<reqwest::Client> {
    let loopback = is_loopback_url(base_url);
    build(|builder| {
        let builder = configure(builder);
        if loopback {
            builder.no_proxy()
        } else {
            builder
        }
    })
}

/// Whether a connector was created without any trusted certificate authority on this system, so
/// that all its HTTPS requests fail. Install the CA certificates and restart the program.
#[must_use]
pub fn ca_certificates_missing() -> bool {
    MISSING.load(Ordering::Relaxed)
}

#[cfg(test)]
mod tests {
    use std::sync::Arc;
    use std::sync::atomic::{AtomicUsize, Ordering};

    use axum::Router;
    use axum::http::{HeaderValue, StatusCode, header::LOCATION};
    use axum::response::IntoResponse;
    use axum::routing::get;

    use super::*;

    #[test]
    fn identifies_loopback_hosts_strictly_on_parsed_url() {
        for url in [
            "http://localhost:8080",
            "http://LOCALHOST/v1",
            "https://LOCALHOST:1/",
            "http://127.0.0.1:11434",
            "http://127.42.0.9:8000",
            "http://[::1]:8000",
        ] {
            assert!(is_loopback_url(url), "expected loopback for {url}");
        }
        for url in [
            "http://localhost.example.com",
            "http://localhost.example/",
            "https://127.0.0.1.evil.com",
            "https://api.openai.com/v1",
            "http://192.168.1.1",
            "http://user@localhost.example.com/v1",
            "http://example.com/localhost",
            "ftp://localhost/",
            "not a url",
            "",
        ] {
            assert!(!is_loopback_url(url), "expected non-loopback for {url}");
        }
    }

    #[tokio::test]
    async fn loopback_client_bypasses_proxy_non_loopback_keeps_proxy_and_redirects_are_refused() {
        let target_hits = Arc::new(AtomicUsize::new(0));
        let target_hits_clone = Arc::clone(&target_hits);
        let target_app = Router::new().route(
            "/ok",
            get(move || {
                let hits = Arc::clone(&target_hits_clone);
                async move {
                    hits.fetch_add(1, Ordering::Relaxed);
                    (StatusCode::OK, "direct")
                }
            }),
        );
        let target_listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let target_addr = target_listener.local_addr().unwrap();
        let target_server = tokio::spawn(async move {
            let _ = axum::serve(target_listener, target_app).await;
        });

        let redirect_target_url = format!("http://{target_addr}/ok");
        let redirect_location = HeaderValue::from_str(&redirect_target_url).unwrap();
        let redirect_app = Router::new().route(
            "/redir",
            get(move || {
                let loc = redirect_location.clone();
                async move { (StatusCode::FOUND, [(LOCATION, loc)]).into_response() }
            }),
        );
        let redirect_listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let redirect_addr = redirect_listener.local_addr().unwrap();
        let redirect_server = tokio::spawn(async move {
            let _ = axum::serve(redirect_listener, redirect_app).await;
        });

        // A fake HTTP proxy that answers every proxied request with 200 "proxied".
        let proxy_hits = Arc::new(AtomicUsize::new(0));
        let proxy_hits_clone = Arc::clone(&proxy_hits);
        let proxy_app = Router::new().fallback(move || {
            let hits = Arc::clone(&proxy_hits_clone);
            async move {
                hits.fetch_add(1, Ordering::Relaxed);
                (StatusCode::OK, "proxied")
            }
        });
        let proxy_listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let proxy_url = format!("http://{}", proxy_listener.local_addr().unwrap());
        let proxy_server = tokio::spawn(async move {
            let _ = axum::serve(proxy_listener, proxy_app).await;
        });

        // 1. Loopback URL bypasses configured proxy and reaches the local server directly.
        let loopback_url = format!("http://{target_addr}/ok");
        let loopback_client = build_for_url(&loopback_url, |b| {
            b.proxy(reqwest::Proxy::all(&proxy_url).unwrap())
        })
        .unwrap();
        let res = loopback_client.get(&loopback_url).send().await.unwrap();
        assert_eq!(res.status(), StatusCode::OK);
        assert_eq!(res.text().await.unwrap(), "direct");
        assert_eq!(target_hits.load(Ordering::Relaxed), 1);
        assert_eq!(proxy_hits.load(Ordering::Relaxed), 0);

        // 2. Non-loopback lookalike (`localhost.example.com`) keeps the proxy active.
        let non_loopback_client = build_for_url("http://localhost.example.com/v1", |b| {
            b.proxy(reqwest::Proxy::all(&proxy_url).unwrap())
        })
        .unwrap();
        let proxied = non_loopback_client
            .get("http://localhost.example.com/v1")
            .send()
            .await
            .unwrap();
        assert_eq!(proxied.status(), StatusCode::OK);
        assert_eq!(proxied.text().await.unwrap(), "proxied");
        assert_eq!(proxy_hits.load(Ordering::Relaxed), 1);

        // 3. Loopback client refuses a 302 redirect (never follows redirect off loopback).
        let redirect_url = format!("http://{redirect_addr}/redir");
        let redirect_client = build_for_url(&redirect_url, |b| b).unwrap();
        let redir_res = redirect_client.get(&redirect_url).send().await.unwrap();
        assert_eq!(redir_res.status(), StatusCode::FOUND);
        assert_eq!(
            target_hits.load(Ordering::Relaxed),
            1,
            "redirect target must never be requested"
        );

        target_server.abort();
        redirect_server.abort();
        proxy_server.abort();
    }
}
