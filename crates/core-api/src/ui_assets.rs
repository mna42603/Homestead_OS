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
        "js" | "css" | "woff" | "woff2" | "png" | "jpg" | "svg" | "webp" | "json"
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

fn vary_includes_accept_encoding(response: &Response) -> bool {
    response
        .headers()
        .get_all(header::VARY)
        .iter()
        .any(|value| {
            value.to_str().ok().is_some_and(|text| {
                text.split(',')
                    .any(|part| part.trim().eq_ignore_ascii_case("accept-encoding"))
            })
        })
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
    if !vary_includes_accept_encoding(&response) {
        response
            .headers_mut()
            .append(header::VARY, HeaderValue::from_static("Accept-Encoding"));
    }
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

    // Golden gzip encoding of the public content "test"; sidecar generation is tested in Node.
    const TEST_GZIP: &[u8] = &[
        31, 139, 8, 0, 0, 0, 0, 0, 2, 3, 43, 73, 45, 46, 1, 0, 12, 126, 127, 216, 4, 0, 0, 0,
    ];

    fn fixture_app(root: &std::path::Path) -> Router {
        Router::new()
            .route("/api/test", get(|| async { "private API" }))
            .fallback_service(routes(root.to_owned()))
    }

    async fn fetch_path(
        app: &Router,
        path: &str,
        encoding: Option<&str>,
    ) -> axum::http::Response<Body> {
        let mut builder = Request::builder().uri(path);
        if let Some(encoding) = encoding {
            builder = builder.header(header::ACCEPT_ENCODING, encoding);
        }
        app.clone()
            .oneshot(builder.body(Body::empty()).unwrap())
            .await
            .unwrap()
    }

    #[test]
    fn cache_only_versioned_asset_names() {
        for path in [
            "/assets/app-Abcd1234.js",
            "/assets/app-v-sbPUov.css",
            "/assets/app-_TjQ3Vsl.js",
            "/assets/catalog-DqieHiYl.json",
        ] {
            assert!(hashed_asset(path), "{path}");
        }
        for path in [
            "/index.html",
            "/favicon.svg",
            "/suite-config.json",
            "/assets/app.js",
            "/assets/app-Abcd1234.js.gz",
            "/api/app-Abcd1234.js",
            "/assets/nested/app-Abcd1234.js",
        ] {
            assert!(!hashed_asset(path), "{path}");
        }
    }

    #[tokio::test]
    async fn negotiated_assets_html_head_and_missing_files() {
        let root = tempfile::tempdir().unwrap();
        std::fs::create_dir(root.path().join("assets")).unwrap();
        std::fs::write(root.path().join("index.html"), "<main>Current build</main>").unwrap();
        std::fs::write(root.path().join("favicon.svg"), "<svg></svg>").unwrap();
        std::fs::write(root.path().join("assets/app-Abcd1234.js"), "test").unwrap();
        std::fs::write(root.path().join("assets/app-Abcd1234.css"), "body{}").unwrap();
        std::fs::write(root.path().join("assets/app-Abcd1234.js.gz"), TEST_GZIP).unwrap();
        let app = fixture_app(root.path());

        for (encoding, expected_encoding, expected_body) in [
            (Some("gzip"), Some("gzip"), TEST_GZIP),
            (Some("gzip, deflate"), Some("gzip"), TEST_GZIP),
            (Some("identity"), None, b"test".as_slice()),
            (Some("gzip;q=0"), None, b"test".as_slice()),
            (Some("br"), None, b"test".as_slice()),
            (Some("deflate"), None, b"test".as_slice()),
            (None, None, b"test".as_slice()),
        ] {
            let response = fetch_path(&app, "/assets/app-Abcd1234.js", encoding).await;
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
            assert!(vary_includes_accept_encoding(&response));
            assert!(response.headers()[header::CONTENT_TYPE]
                .to_str()
                .unwrap()
                .contains("javascript"));
            assert_eq!(
                response.headers()[header::CONTENT_LENGTH],
                expected_body.len().to_string()
            );
            assert_eq!(
                to_bytes(response.into_body(), 1024).await.unwrap().as_ref(),
                expected_body
            );
        }

        let css = fetch_path(&app, "/assets/app-Abcd1234.css", Some("gzip")).await;
        assert_eq!(css.status(), StatusCode::OK);
        assert!(css.headers()[header::CONTENT_TYPE]
            .to_str()
            .unwrap()
            .contains("css"));
        assert!(!css.headers().contains_key(header::CONTENT_ENCODING));
        assert_eq!(
            css.headers()[header::CACHE_CONTROL],
            "public, max-age=31536000, immutable"
        );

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
        assert_eq!(head.status(), StatusCode::OK);
        assert_eq!(head.headers()[header::CONTENT_ENCODING], "gzip");
        assert_eq!(
            head.headers()[header::CONTENT_LENGTH],
            TEST_GZIP.len().to_string()
        );
        assert!(head.headers()[header::CONTENT_TYPE]
            .to_str()
            .unwrap()
            .contains("javascript"));
        assert!(vary_includes_accept_encoding(&head));
        assert!(to_bytes(head.into_body(), 1024).await.unwrap().is_empty());

        let html = fetch_path(&app, "/index.html", None).await;
        assert_eq!(html.status(), StatusCode::OK);
        assert_eq!(html.headers()[header::CACHE_CONTROL], "no-cache");
        assert!(html.headers()[header::CONTENT_TYPE]
            .to_str()
            .unwrap()
            .contains("html"));
        let last_modified = html
            .headers()
            .get(header::LAST_MODIFIED)
            .cloned()
            .expect("HTML responses must carry Last-Modified for revalidation");
        let revalidated = app
            .clone()
            .oneshot(
                Request::builder()
                    .uri("/index.html")
                    .header(header::IF_MODIFIED_SINCE, last_modified)
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(revalidated.status(), StatusCode::NOT_MODIFIED);
        assert_eq!(revalidated.headers()[header::CACHE_CONTROL], "no-cache");

        for path in [
            "/",
            "/index.html",
            "/favicon.svg",
            "/assets/missing-Abcd1234.js",
        ] {
            let response = fetch_path(&app, path, None).await;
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
            if asset == "app-New12345.js" {
                let _ = std::fs::remove_file(root.path().join("assets/app-Abcd1234.js.gz"));
            } else {
                std::fs::write(root.path().join("assets/app-Abcd1234.js.gz"), TEST_GZIP).unwrap();
            }
            let index = fetch_path(&app, "/", None).await;
            assert_eq!(index.headers()[header::CACHE_CONTROL], "no-cache");
            assert_eq!(
                to_bytes(index.into_body(), 1024).await.unwrap().as_ref(),
                html.as_bytes()
            );
            let asset_response =
                fetch_path(&app, &format!("/assets/{asset}"), Some("identity")).await;
            assert_eq!(asset_response.status(), StatusCode::OK);
            assert_eq!(
                to_bytes(asset_response.into_body(), 1024)
                    .await
                    .unwrap()
                    .as_ref(),
                content.as_bytes()
            );
        }

        let rolled_back = fetch_path(&app, "/assets/app-Abcd1234.js", Some("gzip")).await;
        assert_eq!(rolled_back.headers()[header::CONTENT_ENCODING], "gzip");
        assert_eq!(
            to_bytes(rolled_back.into_body(), 1024)
                .await
                .unwrap()
                .as_ref(),
            TEST_GZIP
        );

        let api = fetch_path(&app, "/api/test", Some("gzip")).await;
        assert!(!api.headers().contains_key(header::CACHE_CONTROL));
        assert!(!api.headers().contains_key(header::CONTENT_ENCODING));
        assert_eq!(
            to_bytes(api.into_body(), 1024).await.unwrap().as_ref(),
            b"private API"
        );
    }
}
