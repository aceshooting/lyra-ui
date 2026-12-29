---
"@aceshooting/lyra-live": minor
---

- **Breaking (Rust server):** HTTPS requests to providers now trust the certificate authorities of the operating system instead of a built-in list. Migration: install the CA certificates in minimal container images (`ca-certificates` on Debian and Alpine). Without them the server starts with a warning, models over plain `http` work, and every HTTPS request fails with the provider error `network`. The crate needs Rust 1.89 and a C compiler to build.
