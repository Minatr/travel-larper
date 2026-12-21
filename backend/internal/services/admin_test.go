package services

import (
	"context"
	"errors"
	"testing"

	"github.com/google/uuid"
)

type fakeAdminInserter struct {
	taken         bool
	insertedEmail string
	insertedHash  string
}

var testAdminID = uuid.New()

func (f *fakeAdminInserter) InsertAdmin(_ context.Context, email, passwordHash string) (uuid.UUID, bool, error) {
	f.insertedEmail, f.insertedHash = email, passwordHash
	if f.taken {
		return uuid.UUID{}, false, nil
	}
	return testAdminID, true, nil
}

func TestAdminCreationServiceCreateAdmin(t *testing.T) {
	tests := []struct {
		name      string
		email     string
		password  string
		taken     bool
		wantErr   error
		wantEmail string
	}{
		{name: "nominal", email: " admin@example.com ", password: "12345678", wantEmail: "admin@example.com"},
		{name: "email taken", email: "admin@example.com", password: "12345678", taken: true, wantErr: ErrEmailTaken},
		{name: "invalid email", email: "admin", password: "12345678", wantErr: ErrInvalidEmail},
		{name: "password too short", email: "admin@example.com", password: "1234567", wantErr: ErrPasswordTooShort},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			admins := &fakeAdminInserter{taken: tt.taken}

			id, err := NewAdminCreationService(
				admins,
				fakeHasher{},
			).CreateAdmin(context.Background(), tt.email, tt.password)

			if !errors.Is(err, tt.wantErr) {
				t.Fatalf("CreateAdmin() error = %v, want %v", err, tt.wantErr)
			}
			if wantID := tt.wantErr == nil; (id == testAdminID) != wantID {
				t.Fatalf("CreateAdmin() id = %v, want the new admin id: %v", id, wantID)
			}
			if tt.wantEmail != "" &&
				(admins.insertedEmail != tt.wantEmail || admins.insertedHash != "hashed:"+tt.password) {
				t.Fatalf(
					"inserted %q, %q, want %q and the hash",
					admins.insertedEmail,
					admins.insertedHash,
					tt.wantEmail,
				)
			}
		})
	}
}

type fakeAdminRemover struct {
	found bool
	err   error
}

func (f fakeAdminRemover) RemoveAdmin(context.Context, string) (bool, error) {
	return f.found, f.err
}

func TestDeleteAdmin(t *testing.T) {
	errDatabase := errors.New("connection reset")
	tests := []struct {
		name    string
		store   fakeAdminRemover
		wantErr error
	}{
		{name: "admin deleted", store: fakeAdminRemover{found: true}},
		{name: "no such admin", store: fakeAdminRemover{}, wantErr: ErrAdminNotFound},
		{name: "database failure", store: fakeAdminRemover{err: errDatabase}, wantErr: errDatabase},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if err := DeleteAdmin(context.Background(), tt.store, "admin@example.com"); !errors.Is(err, tt.wantErr) {
				t.Fatalf("DeleteAdmin() error = %v, want %v", err, tt.wantErr)
			}
		})
	}
}
