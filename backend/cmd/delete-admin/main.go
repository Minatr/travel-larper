// Command delete-admin deletes an admin account for good from a terminal (`make delete-admin`), with its sessions,
// everything it saved and its photo. It asks for the email twice, so that a typo cannot delete another admin.
//
// There is no API route for this on purpose: like their creation, the admin accounts are managed on the server only.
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

	"github.com/Minatr/travel-larper/backend/internal/cli"
	"github.com/Minatr/travel-larper/backend/internal/config"
	"github.com/Minatr/travel-larper/backend/internal/db"
	"github.com/Minatr/travel-larper/backend/internal/models"
	"github.com/Minatr/travel-larper/backend/internal/services"
)

var errEmailMismatch = errors.New("the two emails differ")

func main() {
	err := run(context.Background())
	switch {
	case err == nil:
		fmt.Println("Admin deleted.")
	case errors.Is(err, errEmailMismatch):
		fmt.Fprintln(os.Stderr, "Not deleted: the two emails differ.")
		os.Exit(1)
	case errors.Is(err, services.ErrAdminNotFound):
		fmt.Fprintln(os.Stderr, "Not deleted: no admin has this email address.")
		os.Exit(1)
	default:
		fmt.Fprintln(os.Stderr, "Not deleted:", err)
		os.Exit(1)
	}
}

func run(ctx context.Context) error {
	email, err := askConfirmedEmail(bufio.NewReader(os.Stdin), os.Stdout)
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
	logger := slog.New(slog.NewTextHandler(os.Stderr, nil))
	queries := models.New(pool)
	calls := services.NewAPICallRecorder(queries, config.APICallRecordTimeout, logger)
	// The calls to R2 are counted like the server's, before the command ends.
	defer calls.Wait()
	photos, err := services.NewR2PhotoService(cfg.R2, queries, calls, logger)
	if err != nil {
		return err
	}
	return services.DeleteAdmin(ctx, queries, photos, email)
}

// askConfirmedEmail asks for the email of the admin, then for it again, whatever its case.
func askConfirmedEmail(in *bufio.Reader, out io.Writer) (string, error) {
	email, err := cli.Ask(in, out, "Email of the admin to delete: ")
	if err != nil {
		return "", err
	}
	confirmation, err := cli.Ask(in, out, "Email again, to confirm: ")
	if err != nil {
		return "", err
	}
	if !strings.EqualFold(email, confirmation) {
		return "", errEmailMismatch
	}
	return email, nil
}
