package cli

import (
	"bufio"
	"context"
	"errors"
	"strings"
	"testing"
	"unicode/utf8"

	"github.com/google/uuid"

	"github.com/Minatr/travel-larper/backend/internal/services"
)

func TestWriteQRCodeDrawsASquareWithItsMargin(t *testing.T) {
	var drawing strings.Builder

	if err := WriteQRCode(
		&drawing,
		"otpauth://totp/Travel%20Larper:admin@example.com?secret=JBSWY3DPEHPK3PXP",
	); err != nil {
		t.Fatalf("WriteQRCode() = %v", err)
	}

	lines := strings.Split(strings.TrimSuffix(drawing.String(), "\n"), "\n")
	width := utf8.RuneCountInString(lines[0])
	// Two module rows per line: about half as many lines as columns.
	if width < 21+2*quietZone || len(lines) != (width+1)/2 {
		t.Fatalf("drawing of %d lines × %d columns, want a square QR code with its margin", len(lines), width)
	}
	for _, line := range lines {
		if utf8.RuneCountInString(line) != width {
			t.Fatalf("line %q is not %d columns wide", line, width)
		}
	}
	if strings.Trim(lines[0], "█▀") != "" {
		t.Fatalf("first line = %q, want only the light margin", lines[0])
	}
}

type fakeEnroller struct {
	startErr   error
	validCode  string
	confirmErr error
	tries      int
}

func (e *fakeEnroller) StartEnrollment(context.Context, uuid.UUID, string) (services.TwoFactorEnrollment, error) {
	return services.TwoFactorEnrollment{ //nolint:gosec // A fake key, for the test only.
		Secret: "JBSWY3DPEHPK3PXP",
		URI:    "otpauth://totp/x?secret=JBSWY3DPEHPK3PXP",
	}, e.startErr
}

func (e *fakeEnroller) ConfirmEnrollment(_ context.Context, _ uuid.UUID, code string) error {
	e.tries++
	if e.confirmErr != nil {
		return e.confirmErr
	}
	if code != e.validCode {
		return services.ErrInvalidTwoFactorCode
	}
	return nil
}

func TestEnrollTwoFactor(t *testing.T) {
	errDatabase := errors.New("connection reset")

	tests := []struct {
		name      string
		input     string
		enroller  fakeEnroller
		wantErr   error
		wantTries int
	}{
		{name: "right code", input: "123456\n", enroller: fakeEnroller{validCode: "123456"}, wantTries: 1},
		{
			name:      "wrong code, then right code",
			input:     "000000\n123456\n",
			enroller:  fakeEnroller{validCode: "123456"},
			wantTries: 2,
		},
		{
			name:      "three wrong codes",
			input:     "000000\n111111\n222222\n123456\n",
			enroller:  fakeEnroller{validCode: "123456"},
			wantErr:   ErrEnrollmentNotConfirmed,
			wantTries: maxCodeTries,
		},
		{
			name:     "already enrolled",
			enroller: fakeEnroller{startErr: services.ErrTwoFactorAlreadyEnrolled},
			wantErr:  services.ErrTwoFactorAlreadyEnrolled,
		},
		{
			name:      "database failure",
			input:     "123456\n",
			enroller:  fakeEnroller{confirmErr: errDatabase},
			wantErr:   errDatabase,
			wantTries: 1,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			var out strings.Builder

			err := EnrollTwoFactor(
				context.Background(),
				bufio.NewReader(strings.NewReader(tt.input)),
				&out,
				&tt.enroller,
				uuid.New(),
				"admin@example.com",
			)

			if !errors.Is(err, tt.wantErr) || tt.enroller.tries != tt.wantTries {
				t.Fatalf(
					"EnrollTwoFactor() = %v after %d tries, want %v after %d",
					err,
					tt.enroller.tries,
					tt.wantErr,
					tt.wantTries,
				)
			}
			if tt.enroller.startErr == nil && !strings.Contains(out.String(), "JBSWY3DPEHPK3PXP") {
				t.Fatalf("output does not show the key to type:\n%s", out.String())
			}
		})
	}
}
