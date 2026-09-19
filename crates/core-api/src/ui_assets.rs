use axum::{
    extract::Request,
    http::{header, HeaderValue, StatusCode},
    middleware::{self, Next},
    response::Response,
    Router,
};
use std::path::PathBuf;
use tower_http::services::ServeDir;

pub(crate) fn routes(directory: PathBuf) -> Router {
    Router::new()
        .fallback_service(ServeDir::new(directory).precompressed_gzip())
        .layer(middleware::from_fn(asset_headers))
}

fn hashed_asset(path: &str) -> bool {
    let Some(file) = path.strip_prefix("/assets/") else {
        return false;
    };
    if file.contains('/') {
        return false;
    }
    let Some((stem, extension)) = file.rsplit_once('.') else {
        return false;
    };
    if !matches!(
        extension,
        "js" | "css" | "woff" | "woff2" | "png" | "jpg" | "svg" | "webp"
    ) {
        return false;
    }
    let Some(hash) = stem
        .get(stem.len().saturating_sub(9)..)
        .and_then(|tail| tail.strip_prefix('-'))
    else {
        return false;
    };
    hash.len() == 8
        && hash
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || c == b'_' || c == b'-')
}

async fn asset_headers(request: Request, next: Next) -> Response {
    let immutable = hashed_asset(request.uri().path());
    let mut response = next.run(request).await;
    let cache =
        if immutable && matches!(response.status(), StatusCode::OK | StatusCode::NOT_MODIFIED) {
            "public, max-age=31536000, immutable"
        } else {
            // Includes HTML, non-fingerprinted files and failed requests.
            "no-cache"
        };
    response
        .headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static(cache));
    response
        .headers_mut()
        .append(header::VARY, HeaderValue::from_static("Accept-Encoding"));
    response
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::{
        body::{to_bytes, Body},
        http::Request,
        routing::get,
    };
    use tower::ServiceExt;

    #[test]
    fn cache_only_versioned_asset_names() {
        for path in [
            "/assets/app-Abcd1234.js",
            "/assets/app-v-sbPUov.css",
            "/assets/app-_TjQ3Vsl.js",
        ] {
            assert!(hashed_asset(path));
        }
        for path in [
            "/index.html",
            "/assets/app.js",
            "/assets/app-Abcd1234.js.gz",
            "/api/app-Abcd1234.js",
            "/assets/nested/app-Abcd1234.js",
        ] {
            assert!(!hashed_asset(path));
        }
    }

    #[tokio::test]
    async fn negotiated_assets_html_head_and_missing_files() {
        let root = tempfile::tempdir().unwrap();
        std::fs::create_dir(root.path().join("assets")).unwrap();
        std::fs::write(root.path().join("index.html"), "<main>Current build</main>").unwrap();
        std::fs::write(root.path().join("assets/app-Abcd1234.js"), "test").unwrap();
        // Golden gzip encoding of the same public content; sidecar generation is tested in Node.
        let compressed: &[u8] = &[
            31, 139, 8, 0, 0, 0, 0, 0, 2, 3, 43, 73, 45, 46, 1, 0, 12, 126, 127, 216, 4, 0, 0, 0,
        ];
        std::fs::write(root.path().join("assets/app-Abcd1234.js.gz"), compressed).unwrap();
        let app = Router::new()
            .route("/api/test", get(|| async { "private API" }))
            .fallback_service(routes(root.path().to_owned()));
        for (encoding, expected_encoding, expected_body) in [
            ("gzip", Some("gzip"), compressed),
            ("identity", None, b"test".as_slice()),
            ("gzip;q=0", None, b"test".as_slice()),
        ] {
            let response = app
                .clone()
                .oneshot(
                    Request::builder()
                        .uri("/assets/app-Abcd1234.js")
                        .header(header::ACCEPT_ENCODING, encoding)
                        .body(Body::empty())
                        .unwrap(),
                )
                .await
                .unwrap();
            assert_eq!(response.status(), StatusCode::OK);
            assert_eq!(
                response
                    .headers()
                    .get(header::CONTENT_ENCODING)
                    .map(|h| h.to_str().unwrap()),
                expected_encoding
            );
            assert_eq!(
                response.headers()[header::CACHE_CONTROL],
                "public, max-age=31536000, immutable"
            );
            assert_eq!(response.headers()[header::VARY], "Accept-Encoding");
            assert!(response.headers()[header::CONTENT_TYPE]
                .to_str()
                .unwrap()
                .contains("javascript"));
            assert_eq!(
                to_bytes(response.into_body(), 1024).await.unwrap().as_ref(),
                expected_body
            );
        }
        let head = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("HEAD")
                    .uri("/assets/app-Abcd1234.js")
                    .header(header::ACCEPT_ENCODING, "gzip")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(head.headers()[header::CONTENT_ENCODING], "gzip");
        assert!(to_bytes(head.into_body(), 1024).await.unwrap().is_empty());
        for path in ["/", "/index.html", "/assets/missing-Abcd1234.js"] {
            let response = app
                .clone()
                .oneshot(Request::builder().uri(path).body(Body::empty()).unwrap())
                .await
                .unwrap();
            assert_eq!(response.headers()[header::CACHE_CONTROL], "no-cache");
            assert_eq!(
                response.status(),
                if path.contains("missing") {
                    StatusCode::NOT_FOUND
                } else {
                    StatusCode::OK
                }
            );
        }
        // A new index must be observable on upgrade and rollback while hashes identify assets.
        for (html, asset, content) in [
            (
                "<script src='/assets/app-New12345.js'></script>",
                "app-New12345.js",
                "new build",
            ),
            (
                "<script src='/assets/app-Abcd1234.js'></script>",
                "app-Abcd1234.js",
                "test",
            ),
        ] {
            std::fs::write(root.path().join("index.html"), html).unwrap();
            std::fs::write(root.path().join("assets").join(asset), content).unwrap();
            let index = app
                .clone()
                .oneshot(Request::builder().uri("/").body(Body::empty()).unwrap())
                .await
                .unwrap();
            assert_eq!(index.headers()[header::CACHE_CONTROL], "no-cache");
            assert_eq!(
                to_bytes(index.into_body(), 1024).await.unwrap().as_ref(),
                html.as_bytes()
            );
            let asset_response = app
                .clone()
                .oneshot(
                    Request::builder()
                        .uri(format!("/assets/{asset}"))
                        .body(Body::empty())
                        .unwrap(),
                )
                .await
                .unwrap();
            assert_eq!(asset_response.status(), StatusCode::OK);
            assert_eq!(
                to_bytes(asset_response.into_body(), 1024)
                    .await
                    .unwrap()
                    .as_ref(),
                content.as_bytes()
            );
        }
        let api = app
            .oneshot(
                Request::builder()
                    .uri("/api/test")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert!(!api.headers().contains_key(header::CACHE_CONTROL));
        assert!(!api.headers().contains_key(header::CONTENT_ENCODING));
    }
}
