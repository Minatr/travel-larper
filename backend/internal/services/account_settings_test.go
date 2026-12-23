package services

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Minatr/travel-larper/backend/internal/models"
)

type fakeSettingsStore struct {
	user      models.User
	userFound bool
	err       error
	// deletedRows is what DeleteOwnAccount reports: 0 when the status changed meanwhile.
	deletedRows int64
	language    *models.SetUserLanguageParams
	renamed     *models.SetUserDisplayNameParams
	replaced    *models.ReplacePasswordParams
	deleted     *uuid.UUID
}

func (f *fakeSettingsStore) FindUserByID(context.Context, uuid.UUID) (models.User, bool, error) {
	return f.user, f.userFound, f.err
}

func (f *fakeSettingsStore) SetUserLanguage(_ context.Context, arg models.SetUserLanguageParams) error {
	f.language = &arg
	return f.err
}

func (f *fakeSettingsStore) SetUserDisplayName(_ context.Context, arg models.SetUserDisplayNameParams) error {
	f.renamed = &arg
	return f.err
}

func (f *fakeSettingsStore) ReplacePassword(_ context.Context, arg models.ReplacePasswordParams) error {
	f.replaced = &arg
	return nil
}

func (f *fakeSettingsStore) DeleteOwnAccount(_ context.Context, id uuid.UUID) (int64, error) {
	f.deleted = &id
	return f.deletedRows, nil
}

var settingsUser = SessionUser{
	ID:        uuid.New(),
	Email:     "bob@example.com",
	Status:    AccountActive,
	Role:      RoleUser,
	SessionID: uuid.New(),
}

// fakePhotoFiles keeps the photos whose file was deleted.
type fakePhotoFiles struct {
	deleted []string
}

func (f *fakePhotoFiles) DeleteFile(_ context.Context, _ uuid.UUID, photoID string) {
	f.deleted = append(f.deleted, photoID)
}

func newTestSettingsService(store *fakeSettingsStore, verifier *fakeVerifier) *AccountSettingsService {
	return newTestSettingsServiceWith(store, verifier, &fakePhotoFiles{})
}

func newTestSettingsServiceWith(
	store *fakeSettingsStore,
	verifier *fakeVerifier,
	photos *fakePhotoFiles,
) *AccountSettingsService {
	return NewAccountSettingsService(
		store,
		verifier,
		fakeHasher{},
		NewLoginAttempts(testMaxLoginFailures, time.Hour, 100),
		photos,
	)
}

func TestAccountSettingsServiceSetLanguage(t *testing.T) {
	store := &fakeSettingsStore{}
	service := newTestSettingsService(store, &fakeVerifier{})

	if err := service.SetLanguage(context.Background(), settingsUser.ID, "fr"); err != nil {
		t.Fatalf("SetLanguage() error = %v", err)
	}
	if store.language == nil || store.language.ID != settingsUser.ID || *store.language.Language != "fr" {
		t.Fatalf("saved language = %+v, want fr for the user", store.language)
	}
}

func TestAccountSettingsServiceRename(t *testing.T) {
	store := &fakeSettingsStore{}
	service := newTestSettingsService(store, &fakeVerifier{})

	name, err := service.Rename(context.Background(), settingsUser.ID, "  Marty ")

	if err != nil || name != "Marty" {
		t.Fatalf("Rename() = %q, %v; want the name trimmed", name, err)
	}
	if store.renamed == nil || store.renamed.ID != settingsUser.ID || store.renamed.DisplayName != "Marty" {
		t.Fatalf("saved name = %+v, want Marty for the user", store.renamed)
	}
}

func TestAccountSettingsServiceRenameRefusesWhatSignUpRefuses(t *testing.T) {
	for _, name := range []string{"", " M ", strings.Repeat("a", 31), "Ma\u200brty"} {
		store := &fakeSettingsStore{}
		service := newTestSettingsService(store, &fakeVerifier{})

		_, err := service.Rename(context.Background(), settingsUser.ID, name)
		if !errors.Is(err, ErrInvalidDisplayName) {
			t.Fatalf("Rename(%q) error = %v, want ErrInvalidDisplayName", name, err)
		}
		if store.renamed != nil {
			t.Fatalf("Rename(%q) saved %+v, want nothing saved", name, store.renamed)
		}
	}
}

func TestAccountSettingsServiceChangePassword(t *testing.T) {
	stored := models.User{ID: settingsUser.ID, PasswordHash: "hash"}
	errDatabase := errors.New("connection reset")

	tests := []struct {
		name     string
		next     string
		store    fakeSettingsStore
		verifier fakeVerifier
		wantErr  error
	}{
		{
			name:     "right password",
			next:     "new password",
			store:    fakeSettingsStore{user: stored, userFound: true},
			verifier: fakeVerifier{matches: true},
		},
		{
			name:     "wrong current password",
			next:     "new password",
			store:    fakeSettingsStore{user: stored, userFound: true},
			verifier: fakeVerifier{matches: false},
			wantErr:  ErrWrongPassword,
		},
		{
			name:     "new password too short",
			next:     "short",
			store:    fakeSettingsStore{user: stored, userFound: true},
			verifier: fakeVerifier{matches: true},
			wantErr:  ErrPasswordTooShort,
		},
		{
			name:     "account deleted meanwhile",
			next:     "new password",
			store:    fakeSettingsStore{},
			verifier: fakeVerifier{matches: true},
			wantErr:  ErrInvalidSession,
		},
		{
			name:     "database failure",
			next:     "new password",
			store:    fakeSettingsStore{err: errDatabase},
			verifier: fakeVerifier{matches: true},
			wantErr:  errDatabase,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			store, verifier := tt.store, tt.verifier
			service := newTestSettingsService(&store, &verifier)

			err := service.ChangePassword(context.Background(), settingsUser, "current password", tt.next)

			if !errors.Is(err, tt.wantErr) {
				t.Fatalf("ChangePassword() error = %v, want %v", err, tt.wantErr)
			}
			if tt.wantErr != nil {
				if store.replaced != nil {
					t.Fatal("the password was replaced despite the error")
				}
				return
			}
			// The hash the fake hasher gives, not a literal: gosec takes a literal password hash for a leaked secret.
			wantHash, err := fakeHasher{}.Hash(context.Background(), tt.next)
			if err != nil {
				t.Fatalf("hash: %v", err)
			}
			want := models.ReplacePasswordParams{
				PasswordHash:  wantHash,
				UserID:        settingsUser.ID,
				KeptSessionID: settingsUser.SessionID,
			}
			if store.replaced == nil || *store.replaced != want {
				t.Fatalf("replaced = %+v, want %+v", store.replaced, want)
			}
		})
	}
}

func TestAccountSettingsServiceDeleteAccount(t *testing.T) {
	stored := models.User{ID: settingsUser.ID, PasswordHash: "hash"}
	pending, refused, suspended, admin := settingsUser, settingsUser, settingsUser, settingsUser
	pending.Status = AccountPending
	refused.Status = AccountRefused
	suspended.Status = AccountSuspended
	admin.Role = RoleAdmin

	tests := []struct {
		name        string
		user        SessionUser
		matches     bool
		deletedRows int64
		wantErr     error
		wantDeleted bool
	}{
		{name: "active account", user: settingsUser, matches: true, deletedRows: 1, wantDeleted: true},
		{name: "pending account", user: pending, matches: true, deletedRows: 1, wantDeleted: true},
		{name: "wrong password", user: settingsUser, matches: false, wantErr: ErrWrongPassword},
		{name: "refused account", user: refused, matches: true, wantErr: ErrAccountRefused},
		{name: "suspended account", user: suspended, matches: true, wantErr: ErrAccountSuspended},
		{name: "admin account", user: admin, matches: true, wantErr: ErrAdminAccountProtected},
		{
			name:        "status changed meanwhile",
			user:        settingsUser,
			matches:     true,
			deletedRows: 0,
			wantErr:     ErrInvalidStatusTransition,
			wantDeleted: true,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			store := &fakeSettingsStore{user: stored, userFound: true, deletedRows: tt.deletedRows}
			service := newTestSettingsService(store, &fakeVerifier{matches: tt.matches})

			err := service.DeleteAccount(context.Background(), tt.user, "password")

			if !errors.Is(err, tt.wantErr) {
				t.Fatalf("DeleteAccount() error = %v, want %v", err, tt.wantErr)
			}
			if (store.deleted != nil) != tt.wantDeleted {
				t.Fatalf("deletion asked = %v, want %v", store.deleted != nil, tt.wantDeleted)
			}
		})
	}
}

func TestAccountSettingsServiceDeletesThePhotoWithTheAccount(t *testing.T) {
	photoID := "0123456789abcdef0123456789abcdef"
	store := &fakeSettingsStore{
		user:        models.User{ID: settingsUser.ID, PasswordHash: "hash", PhotoID: &photoID},
		userFound:   true,
		deletedRows: 1,
	}
	photos := &fakePhotoFiles{}
	service := newTestSettingsServiceWith(store, &fakeVerifier{matches: true}, photos)

	if err := service.DeleteAccount(context.Background(), settingsUser, "password"); err != nil {
		t.Fatalf("DeleteAccount() error = %v", err)
	}
	if len(photos.deleted) != 1 || photos.deleted[0] != photoID {
		t.Fatalf("photo files deleted = %v, want the account's photo", photos.deleted)
	}
}

// A wrong password in the settings counts like a failed login: past the limit, even the right one is refused.
func TestAccountSettingsServiceBlocksAfterTooManyWrongPasswords(t *testing.T) {
	store := &fakeSettingsStore{user: models.User{PasswordHash: "hash"}, userFound: true}
	verifier := &fakeVerifier{matches: false}
	service := newTestSettingsService(store, verifier)
	ctx := context.Background()

	for range testMaxLoginFailures {
		if err := service.DeleteAccount(ctx, settingsUser, "guess"); !errors.Is(err, ErrWrongPassword) {
			t.Fatalf("DeleteAccount() error = %v, want %v", err, ErrWrongPassword)
		}
	}
	verifier.matches = true
	if err := service.ChangePassword(ctx, settingsUser, "right", "new password"); !errors.Is(
		err,
		ErrTooManyLoginFailures,
	) {
		t.Fatalf("ChangePassword() error = %v, want %v", err, ErrTooManyLoginFailures)
	}
	if store.deleted != nil || store.replaced != nil {
		t.Fatal("the account changed while blocked")
	}
}
