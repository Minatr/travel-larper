// Command reset-admin-2fa clears the two-factor authentication of an admin who lost the phone
// (`make reset-admin-2fa`): the admin enrolls again on the next visit to the admin panel.
//
// It replaces recovery codes: only someone with access to the server and its database can run it.
package main

import (
	"bufio"
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"os"
	"strings"

	"github.com/Minatr/travel-larper/backend/internal/config"
	"github.com/Minatr/travel-larper/backend/internal/db"
	"github.com/Minatr/travel-larper/backend/internal/models"
	"github.com/Minatr/travel-larper/backend/internal/services"
)

func main() {
	if err := run(context.Background()); err != nil {
		if errors.Is(err, services.ErrAdminNotFound) {
			fmt.Fprintln(os.Stderr, "Not reset: no admin has this email address.")
		} else {
			fmt.Fprintln(os.Stderr, "Not reset:", err)
		}
		os.Exit(1)
	}
	fmt.Println("Two-factor authentication reset: the admin sets it up again on the next visit to the admin panel.")
}

func run(ctx context.Context) error {
	email, err := askEmail(bufio.NewReader(os.Stdin), os.Stdout)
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
	return services.ResetTwoFactor(ctx, models.New(pool), email)
}

func askEmail(in *bufio.Reader, out io.Writer) (string, error) {
	if _, err := fmt.Fprint(out, "Email of the admin: "); err != nil {
		return "", fmt.Errorf("ask email: %w", err)
	}
	email, err := in.ReadString('\n')
	if err != nil && !errors.Is(err, io.EOF) {
		return "", fmt.Errorf("read email: %w", err)
	}
	return strings.TrimSpace(email), nil
}
