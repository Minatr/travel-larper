package main

import (
	"bufio"
	"errors"
	"io"
	"strings"
	"testing"
)

func TestAskConfirmedEmail(t *testing.T) {
	tests := []struct {
		name      string
		input     string
		wantEmail string
		wantErr   error
	}{
		{name: "same email", input: " admin@example.com \nadmin@example.com\n", wantEmail: "admin@example.com"},
		{
			name:      "same email, another case",
			input:     "admin@example.com\nAdmin@Example.com\n",
			wantEmail: "admin@example.com",
		},
		{name: "emails differ", input: "admin@example.com\nadmn@example.com\n", wantErr: errEmailMismatch},
		{name: "no confirmation", input: "admin@example.com\n", wantErr: errEmailMismatch},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			email, err := askConfirmedEmail(bufio.NewReader(strings.NewReader(tt.input)), io.Discard)

			if !errors.Is(err, tt.wantErr) || email != tt.wantEmail {
				t.Fatalf("askConfirmedEmail() = %q, %v, want %q, %v", email, err, tt.wantEmail, tt.wantErr)
			}
		})
	}
}
