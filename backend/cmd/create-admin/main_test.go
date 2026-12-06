package main

import (
	"bufio"
	"errors"
	"io"
	"strings"
	"testing"
)

// passwords answers each call with the next password.
func passwords(answers ...string) func() ([]byte, error) {
	return func() ([]byte, error) {
		answer := answers[0]
		answers = answers[1:]
		return []byte(answer), nil
	}
}

func TestAskCredentials(t *testing.T) {
	tests := []struct {
		name         string
		input        string
		passwords    []string
		wantEmail    string
		wantPassword string
		wantErr      error
	}{
		{
			name:         "nominal",
			input:        " admin@example.com \n",
			passwords:    []string{"12345678", "12345678"},
			wantEmail:    "admin@example.com",
			wantPassword: "12345678",
		},
		{
			name:         "email without a final newline",
			input:        "admin@example.com",
			passwords:    []string{"12345678", "12345678"},
			wantEmail:    "admin@example.com",
			wantPassword: "12345678",
		},
		{
			name:      "passwords differ",
			input:     "admin@example.com\n",
			passwords: []string{"12345678", "87654321"},
			wantErr:   errPasswordMismatch,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			email, password, err := askCredentials(
				bufio.NewReader(strings.NewReader(tt.input)),
				io.Discard,
				passwords(tt.passwords...),
			)

			if !errors.Is(err, tt.wantErr) || email != tt.wantEmail || password != tt.wantPassword {
				t.Fatalf(
					"askCredentials() = %q, %q, %v, want %q, %q, %v",
					email, password, err, tt.wantEmail, tt.wantPassword, tt.wantErr,
				)
			}
		})
	}
}
