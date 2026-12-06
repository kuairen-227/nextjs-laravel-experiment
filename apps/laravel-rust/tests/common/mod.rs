#![allow(dead_code)]
use issue_tracker::fixtures;
use loco_rs::{app::AppContext, TestServer};
use serde_json::{json, Value};
use sqlx::PgPool;

pub const PASSWORD: &str = "DemoPass123!";

pub fn pool(ctx: &AppContext) -> PgPool {
    ctx.db.get_postgres_connection_pool().clone()
}

/// Empties the database and loads the common fixture of `phase`.
pub async fn load_fixture(ctx: &AppContext, phase: u8) {
    let pool = pool(ctx);
    fixtures::truncate_all(&pool).await.expect("truncate");
    fixtures::load(&pool, phase).await.expect("fixture");
}

pub async fn count(pool: &PgPool, sql: &'static str) -> i64 {
    sqlx::query_scalar::<_, i64>(sql).fetch_one(pool).await.unwrap()
}

pub async fn count1(pool: &PgPool, sql: &'static str, a: &str) -> i64 {
    sqlx::query_scalar::<_, i64>(sql)
        .bind(a)
        .fetch_one(pool)
        .await
        .unwrap()
}

pub struct Resp {
    pub status: u16,
    pub location: Option<String>,
    pub set_cookie: Vec<String>,
    pub body: String,
}

impl Resp {
    /// Inertia page object (`component`, `props`, `url`, `version`).
    pub fn page(&self) -> Value {
        serde_json::from_str(&self.body).unwrap_or_else(|_| panic!("not JSON: {}", self.body))
    }
    pub fn props(&self) -> Value {
        self.page()["props"].clone()
    }
    pub fn component(&self) -> String {
        self.page()["component"].as_str().unwrap_or_default().to_string()
    }
    pub fn errors(&self) -> Value {
        self.props()["errors"].clone()
    }
    pub fn is_redirect_to(&self, to: &str) -> bool {
        self.status == 303 && self.location.as_deref() == Some(to)
    }
}

/// A browser-like client: keeps a session cookie and the CSRF cookie and talks
/// the Inertia protocol (`X-Inertia` JSON responses).
pub struct Client<'a> {
    server: &'a TestServer,
    pub sid: Option<String>,
    pub xsrf: String,
    version: String,
}

fn unescape(s: &str) -> String {
    s.replace("&quot;", "\"").replace("&lt;", "<").replace("&gt;", ">").replace("&#39;", "'").replace("&amp;", "&")
}

impl<'a> Client<'a> {
    pub async fn new(server: &'a TestServer) -> Client<'a> {
        let r = server.get("/login").await;
        let html = r.text();
        let start = html.find("data-page=\"").expect("data-page") + 11;
        let end = html[start..].find('"').unwrap() + start;
        let page: Value = serde_json::from_str(&unescape(&html[start..end])).unwrap();
        let xsrf = r
            .headers()
            .get_all("set-cookie")
            .iter()
            .filter_map(|v| v.to_str().ok())
            .find_map(|c| c.strip_prefix("XSRF-TOKEN=").map(|v| v.split(';').next().unwrap().to_string()))
            .expect("xsrf cookie");
        Client {
            server,
            sid: None,
            xsrf,
            version: page["version"].as_str().unwrap().to_string(),
        }
    }

    fn cookie_header(&self) -> String {
        match &self.sid {
            Some(s) => format!("sid={s}; XSRF-TOKEN={}", self.xsrf),
            None => format!("XSRF-TOKEN={}", self.xsrf),
        }
    }

    pub async fn get(&self, path: &str) -> Resp {
        let r = self
            .server
            .get(path)
            .add_header("cookie", self.cookie_header())
            .add_header("x-inertia", "true")
            .add_header("x-inertia-version", self.version.clone())
            .await;
        into_resp(r)
    }

    pub async fn post(&self, path: &str, body: Value) -> Resp {
        let r = self
            .server
            .post(path)
            .add_header("cookie", self.cookie_header())
            .add_header("x-inertia", "true")
            .add_header("x-inertia-version", self.version.clone())
            .add_header("x-xsrf-token", self.xsrf.clone())
            .json(&body)
            .await;
        into_resp(r)
    }

    /// POST without the CSRF header.
    pub async fn post_no_csrf(&self, path: &str, body: Value) -> Resp {
        let r = self
            .server
            .post(path)
            .add_header("cookie", self.cookie_header())
            .add_header("x-inertia", "true")
            .json(&body)
            .await;
        into_resp(r)
    }

    pub async fn delete(&self, path: &str) -> Resp {
        let r = self
            .server
            .delete(path)
            .add_header("cookie", self.cookie_header())
            .add_header("x-inertia", "true")
            .add_header("x-xsrf-token", self.xsrf.clone())
            .await;
        into_resp(r)
    }

    pub async fn login(&mut self, user: &str) -> Resp {
        let r = self
            .post("/login", json!({"email": format!("{user}@example.test"), "password": PASSWORD}))
            .await;
        assert_eq!(r.status, 303, "login failed: {}", r.body);
        self.sid = r
            .set_cookie
            .iter()
            .find_map(|c| c.strip_prefix("sid=").map(|v| v.split(';').next().unwrap().to_string()));
        assert!(self.sid.is_some(), "no session cookie");
        r
    }

    pub async fn logged_in(server: &'a TestServer, user: &str) -> Client<'a> {
        let mut c = Client::new(server).await;
        c.login(user).await;
        c
    }
}

fn into_resp(r: axum_test::TestResponse) -> Resp {
    Resp {
        status: r.status_code().as_u16(),
        location: r.headers().get("location").and_then(|v| v.to_str().ok()).map(str::to_string),
        set_cookie: r
            .headers()
            .get_all("set-cookie")
            .iter()
            .filter_map(|v| v.to_str().ok().map(str::to_string))
            .collect(),
        body: r.text(),
    }
}
