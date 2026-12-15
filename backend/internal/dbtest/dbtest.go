// Package dbtest gives integration tests a connection to a real database.
package dbtest

import (
	"context"
	"fmt"
	"os"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// databaseURLVariable names the database used by integration tests; they are skipped when it is not set.
const databaseURLVariable = "TEST_DATABASE_URL"

// extensionsLockKey is an arbitrary key, the same in every test package, for the lock around CREATE EXTENSION.
const extensionsLockKey = 7_020_331

// NewPool returns a pool on a new, empty schema dropped at the end of the test. Each test package gets its own schema,
// so packages run in parallel without seeing each other's tables.
func NewPool(t *testing.T) *pgxpool.Pool {
	t.Helper()
	databaseURL := os.Getenv(databaseURLVariable)
	if databaseURL == "" {
		t.Skipf("%s is not set", databaseURLVariable)
	}
	ctx := context.Background()

	admin, err := pgx.Connect(ctx, databaseURL)
	if err != nil {
		t.Fatalf("connect: %v", err)
	}
	if err := createExtensions(ctx, admin); err != nil {
		t.Fatalf("create extensions: %v", err)
	}
	schema := pgx.Identifier{"test_" + strings.ReplaceAll(uuid.NewString(), "-", "")}.Sanitize()
	if _, err := admin.Exec(ctx, "CREATE SCHEMA "+schema); err != nil {
		t.Fatalf("create schema: %v", err)
	}
	t.Cleanup(func() {
		if _, err := admin.Exec(ctx, "DROP SCHEMA "+schema+" CASCADE"); err != nil {
			t.Errorf("drop schema: %v", err)
		}
		if err := admin.Close(ctx); err != nil {
			t.Errorf("close: %v", err)
		}
	})

	config, err := pgxpool.ParseConfig(databaseURL)
	if err != nil {
		t.Fatalf("parse database URL: %v", err)
	}
	// public too, for the PostGIS types and functions.
	config.ConnConfig.RuntimeParams["search_path"] = schema + ", public"
	pool, err := pgxpool.NewWithConfig(ctx, config)
	if err != nil {
		t.Fatalf("create pool: %v", err)
	}
	t.Cleanup(pool.Close)
	return pool
}

// createExtensions creates PostGIS once per database, in public, as the places migration does. Created here first,
// under a lock: the test packages run in parallel, and two CREATE EXTENSION at once collide.
func createExtensions(ctx context.Context, conn *pgx.Conn) error {
	return pgx.BeginFunc(ctx, conn, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, "SELECT pg_advisory_xact_lock($1)", extensionsLockKey); err != nil {
			return fmt.Errorf("lock extensions: %w", err)
		}
		if _, err := tx.Exec(ctx, "CREATE EXTENSION IF NOT EXISTS postgis SCHEMA public"); err != nil {
			return fmt.Errorf("create postgis: %w", err)
		}
		return nil
	})
}
