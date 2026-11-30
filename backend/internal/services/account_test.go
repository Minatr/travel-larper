package services

import (
	"errors"
	"testing"
)

func TestCheckAccountActive(t *testing.T) {
	tests := []struct {
		status  string
		wantErr error
	}{
		{status: AccountActive, wantErr: nil},
		{status: AccountPending, wantErr: ErrAccountPending},
		{status: AccountRefused, wantErr: ErrAccountRefused},
		{status: AccountSuspended, wantErr: ErrAccountSuspended},
	}

	for _, tt := range tests {
		t.Run(tt.status, func(t *testing.T) {
			if err := CheckAccountActive(tt.status); !errors.Is(err, tt.wantErr) {
				t.Fatalf("CheckAccountActive(%q) = %v, want %v", tt.status, err, tt.wantErr)
			}
		})
	}
}

func TestCheckAccountActiveRefusesAnUnknownStatus(t *testing.T) {
	if err := CheckAccountActive("deleted"); err == nil {
		t.Fatal("CheckAccountActive(unknown status) = nil, want an error")
	}
}

func TestCheckAdmin(t *testing.T) {
	tests := []struct {
		role    string
		wantErr error
	}{
		{role: RoleAdmin, wantErr: nil},
		{role: RoleUser, wantErr: ErrAdminRequired},
		{role: "", wantErr: ErrAdminRequired},
	}

	for _, tt := range tests {
		t.Run(tt.role, func(t *testing.T) {
			if err := CheckAdmin(tt.role); !errors.Is(err, tt.wantErr) {
				t.Fatalf("CheckAdmin(%q) = %v, want %v", tt.role, err, tt.wantErr)
			}
		})
	}
}
