// Command reset-admin-2fa sets up a new phone for an admin who lost theirs (`make reset-admin-2fa`): it clears the
// two-factor authentication of the admin, then shows a new QR code in the terminal and asks for a first code.
//
// It replaces recovery codes: only someone with access to the server and its database can run it.
package main

import (
	"bufio"
	"context"
	"errors"
	"fmt"
	"log/slog"
	"os"

	"github.com/Minatr/travel-larper/backend/internal/cli"
	"github.com/Minatr/travel-larper/backend/internal/config"
	"github.com/Minatr/travel-larper/backend/internal/db"
	"github.com/Minatr/travel-larper/backend/internal/models"
	"github.com/Minatr/travel-larper/backend/internal/services"
)

func main() {
	err := run(context.Background())
	switch {
	case err == nil:
		fmt.Println("Two-factor authentication set up on the new phone.")
	case errors.Is(err, services.ErrAdminNotFound):
		fmt.Fprintln(os.Stderr, "Not reset: no admin has this email address.")
		os.Exit(1)
	case errors.Is(err, cli.ErrEnrollmentNotConfirmed):
		fmt.Fprintln(os.Stderr, "No code from the app was accepted: run make reset-admin-2fa again.")
		os.Exit(1)
	default:
		fmt.Fprintln(os.Stderr, "Not reset:", err)
		os.Exit(1)
	}
}

func run(ctx context.Context) error {
	in := bufio.NewReader(os.Stdin)
	email, err := cli.Ask(in, os.Stdout, "Email of the admin: ")
	if err != nil {
		return err
	}

	cfg, err := config.Load()
	if err != nil {
		return fmt.Errorf("load config: %w", err)
	}
	pool, err := db.Connect(ctx, cfg.DatabaseURL)
	if err != nil {
		return err
	}
	defer pool.Close()
	// The server may never have run on this database yet.
	if err := db.Migrate(ctx, pool, slog.New(slog.NewTextHandler(os.Stderr, nil))); err != nil {
		return fmt.Errorf("migrate database: %w", err)
	}

	queries := models.New(pool)
	adminID, err := services.ResetTwoFactor(ctx, queries, email)
	if err != nil {
		return err
	}
	return cli.EnrollTwoFactor(ctx, in, os.Stdout, cli.NewTwoFactorService(cfg, queries), adminID, email)
}
