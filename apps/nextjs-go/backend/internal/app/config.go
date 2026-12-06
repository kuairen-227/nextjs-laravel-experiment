package app

import "os"

// Config はバックエンドの実行時設定。環境変数で上書きできる。
type Config struct {
	DatabaseURL string
	ListenAddr  string
	// SeedPath は共通seed (docs/spec/seed-data.json) のパス。reset 時のみ使用する。
	SeedPath string
}

func getenv(k, def string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return def
}

func LoadConfig() Config {
	return Config{
		DatabaseURL: getenv("DATABASE_URL", "postgres://ng:ng_dev_password@127.0.0.1:15301/ng_app?sslmode=disable"),
		ListenAddr:  getenv("LISTEN_ADDR", "127.0.0.1:8302"),
		SeedPath:    getenv("SEED_PATH", "../../../docs/spec/seed-data.json"),
	}
}
