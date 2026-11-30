// Command create-admin creates an active admin account from a terminal (`make create-admin`).
//
// It asks for the email and the password, the password without echo, so neither lands in the shell history nor in the
// process list. There is no API route for this on purpose: only someone with access to the server and its database
// can create an admin.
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

	"golang.org/x/term"

	"github.com/Minatr/travel-larper/backend/internal/config"
	"github.com/Minatr/travel-larper/backend/internal/db"
	"github.com/Minatr/travel-larper/backend/internal/models"
	"github.com/Minatr/travel-larper/backend/internal/services"
)

var (
	errNotATerminal     = errors.New("run this command in a terminal: the password is read without echo")
	errPasswordMismatch = errors.New("the two passwords differ")
)

func main() {
	if err := run(context.Background()); err != nil {
		fmt.Fprintln(os.Stderr, "Admin not created:", describe(err))
		os.Exit(1)
	}
	fmt.Println("Admin created.")
}

func run(ctx context.Context) error {
	stdin := int(os.Stdin.Fd()) //nolint:gosec // A file descriptor always fits in an int.
	if !term.IsTerminal(stdin) {
		return errNotATerminal
	}
	email, password, err := askCredentials(bufio.NewReader(os.Stdin), os.Stdout, func() ([]byte, error) {
		return term.ReadPassword(stdin)
	})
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

	hasher := services.NewPasswordHasher(cfg.Argon2, cfg.MaxConcurrentPasswordHashes)
	return services.NewAdminCreationService(models.New(pool), hasher).CreateAdmin(ctx, email, password)
}

// askCredentials asks for the email, then twice for the password with readPassword.
func askCredentials(
	in *bufio.Reader,
	out io.Writer,
	readPassword func() ([]byte, error),
) (email, password string, err error) {
	if _, err := fmt.Fprint(out, "Email: "); err != nil {
		return "", "", fmt.Errorf("ask email: %w", err)
	}
	email, err = in.ReadString('\n')
	if err != nil && !errors.Is(err, io.EOF) {
		return "", "", fmt.Errorf("read email: %w", err)
	}
	first, err := askPassword(out, "Password: ", readPassword)
	if err != nil {
		return "", "", err
	}
	second, err := askPassword(out, "Password again: ", readPassword)
	if err != nil {
		return "", "", err
	}
	if first != second {
		return "", "", errPasswordMismatch
	}
	return strings.TrimSpace(email), first, nil
}

func askPassword(out io.Writer, prompt string, readPassword func() ([]byte, error)) (string, error) {
	if _, err := fmt.Fprint(out, prompt); err != nil {
		return "", fmt.Errorf("ask password: %w", err)
	}
	password, readErr := readPassword()
	// The terminal does not echo the Enter key either.
	if _, err := fmt.Fprintln(out); err != nil {
		return "", fmt.Errorf("ask password: %w", err)
	}
	if readErr != nil {
		return "", fmt.Errorf("read password: %w", readErr)
	}
	return string(password), nil
}

func describe(err error) string {
	switch {
	case errors.Is(err, services.ErrInvalidEmail):
		return "the email address is invalid."
	case errors.Is(err, services.ErrPasswordTooShort):
		return "the password is too short."
	case errors.Is(err, services.ErrPasswordTooLong):
		return "the password is too long."
	case errors.Is(err, services.ErrEmailTaken):
		return "an account already uses this email address."
	default:
		return err.Error()
	}
}
