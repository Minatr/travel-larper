package cli

import (
	"bufio"
	"context"
	"errors"
	"fmt"
	"io"
	"strings"

	"github.com/google/uuid"

	"github.com/Minatr/travel-larper/backend/internal/services"
)

// maxCodeTries gives room for a mistyped code, or one typed just as it changed.
const maxCodeTries = 3

// ErrEnrollmentNotConfirmed is returned when no code was accepted: the admin has a secret but no two-factor
// authentication yet.
var ErrEnrollmentNotConfirmed = errors.New("two-factor enrollment not confirmed")

// TwoFactorEnroller sets up the two-factor authentication of an admin.
type TwoFactorEnroller interface {
	StartEnrollment(ctx context.Context, adminID uuid.UUID, email string) (services.TwoFactorEnrollment, error)
	ConfirmEnrollment(ctx context.Context, adminID uuid.UUID, code string) error
}

// EnrollTwoFactor shows a new secret as a QR code and as a key to type, then asks for a first code until one is
// accepted, maxCodeTries times at most.
func EnrollTwoFactor(
	ctx context.Context,
	in *bufio.Reader,
	out io.Writer,
	enroller TwoFactorEnroller,
	adminID uuid.UUID,
	email string,
) error {
	enrollment, err := enroller.StartEnrollment(ctx, adminID, email)
	if err != nil {
		return err
	}
	if _, err := fmt.Fprintln(out, "\nScan this QR code with an authenticator app on your phone:"); err != nil {
		return fmt.Errorf("show enrollment: %w", err)
	}
	if err := WriteQRCode(out, enrollment.URI); err != nil {
		return err
	}
	if _, err := fmt.Fprintf(out, "Or type this key in the app: %s\n\n", enrollment.Secret); err != nil {
		return fmt.Errorf("show enrollment: %w", err)
	}

	for range maxCodeTries {
		code, err := Ask(in, out, "Code shown by the app: ")
		if err != nil {
			return err
		}
		err = enroller.ConfirmEnrollment(ctx, adminID, code)
		if !errors.Is(err, services.ErrInvalidTwoFactorCode) {
			return err
		}
		if _, err := fmt.Fprintln(out, "Wrong code, try the next one."); err != nil {
			return fmt.Errorf("show enrollment: %w", err)
		}
	}
	return ErrEnrollmentNotConfirmed
}

// Ask prints prompt and returns the answer line, without its surrounding spaces.
func Ask(in *bufio.Reader, out io.Writer, prompt string) (string, error) {
	if _, err := fmt.Fprint(out, prompt); err != nil {
		return "", fmt.Errorf("ask: %w", err)
	}
	answer, err := in.ReadString('\n')
	if err != nil && !errors.Is(err, io.EOF) {
		return "", fmt.Errorf("read answer: %w", err)
	}
	return strings.TrimSpace(answer), nil
}
