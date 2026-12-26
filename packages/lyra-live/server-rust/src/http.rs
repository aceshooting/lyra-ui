//! HTTP plumbing shared by the routes: fixed-code JSON responses and the bounded JSON body
//! reader. Every response is `no-store`, and no error body ever carries a message, a provider
//! body or a secret: only `{"error": code}`.

use axum::body::Body;
use axum::http::{HeaderMap, HeaderValue, StatusCode, header};
use axum::response::Response;
use http_body_util::{BodyExt, LengthLimitError, Limited};
use serde::Serialize;

use crate::types::{ErrorCode, Json};

/// An early answer: a refused gate or a failed body read.
pub(crate) type Refusal = Box<Response>;

fn base(status: StatusCode, body: Body) -> Response {
    let mut response = Response::new(body);
    *response.status_mut() = status;
    let headers = response.headers_mut();
    headers.insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    headers.insert(
        header::X_CONTENT_TYPE_OPTIONS,
        HeaderValue::from_static("nosniff"),
    );
    response
}

/// A JSON response with the no-store headers.
pub(crate) fn json<T: Serialize>(status: StatusCode, body: &T) -> Response {
    let text = serde_json::to_string(body).unwrap_or_else(|_| "{\"error\":\"failed\"}".to_owned());
    let mut response = base(status, Body::from(text));
    response.headers_mut().insert(
        header::CONTENT_TYPE,
        HeaderValue::from_static("application/json"),
    );
    response
}

/// An empty 204.
pub(crate) fn no_content() -> Response {
    base(StatusCode::NO_CONTENT, Body::empty())
}

/// A fixed `{"error": code}` response.
pub(crate) fn failure(status: StatusCode, code: ErrorCode) -> Response {
    json(status, &serde_json::json!({ "error": code.as_str() }))
}

/// A boxed [`failure`], for `?` in route code.
pub(crate) fn refuse(status: StatusCode, code: ErrorCode) -> Refusal {
    Box::new(failure(status, code))
}

/// A streamed NDJSON response; proxies are told not to buffer it.
pub(crate) fn ndjson(body: Body) -> Response {
    let mut response = base(StatusCode::OK, body);
    let headers = response.headers_mut();
    headers.insert(
        header::CONTENT_TYPE,
        HeaderValue::from_static("application/x-ndjson"),
    );
    headers.insert("x-accel-buffering", HeaderValue::from_static("no"));
    response
}

pub(crate) fn is_json(headers: &HeaderMap) -> bool {
    headers
        .get(header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.split(';').next())
        .is_some_and(|v| v.trim().eq_ignore_ascii_case("application/json"))
}

/// Checks `Origin` header(s) against `allowed`. Absent `Origin` passes (non-CORS callers); if any
/// `Origin` header is present, fails closed on duplicate headers, non-ASCII bytes or an unlisted
/// origin.
pub(crate) fn origin_allowed(headers: &HeaderMap, allowed: &[String]) -> bool {
    let mut origins = headers.get_all(header::ORIGIN).iter();
    let Some(first) = origins.next() else {
        return true;
    };
    if origins.next().is_some() {
        return false;
    }
    first
        .to_str()
        .is_ok_and(|origin| allowed.iter().any(|candidate| candidate == origin))
}

/// Reads a JSON body of at most `max` bytes: 415 for another content type, 413 `too-large` for
/// a declared or streamed overflow (stopping the read), 400 `request` for an empty or
/// unparseable body.
pub(crate) async fn read_json(
    headers: &HeaderMap,
    body: Body,
    max: usize,
) -> Result<Json, Refusal> {
    if !is_json(headers) {
        return Err(refuse(
            StatusCode::UNSUPPORTED_MEDIA_TYPE,
            ErrorCode::Request,
        ));
    }
    let declared = headers
        .get(header::CONTENT_LENGTH)
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.parse::<u64>().ok());
    if declared.is_some_and(|n| n > max as u64) {
        return Err(refuse(StatusCode::PAYLOAD_TOO_LARGE, ErrorCode::TooLarge));
    }
    let bytes = match Limited::new(body, max).collect().await {
        Ok(collected) => collected.to_bytes(),
        Err(error) if error.is::<LengthLimitError>() => {
            return Err(refuse(StatusCode::PAYLOAD_TOO_LARGE, ErrorCode::TooLarge));
        }
        Err(_) => return Err(refuse(StatusCode::BAD_REQUEST, ErrorCode::Request)),
    };
    serde_json::from_slice(&bytes).map_err(|_| refuse(StatusCode::BAD_REQUEST, ErrorCode::Request))
}
