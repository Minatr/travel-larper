package services

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Minatr/travel-larper/backend/internal/models"
)

type fakeAccountStore struct {
	account    models.User
	found      bool
	notApplied bool
	listed     []models.ListAccountsRow
	listArg    models.ListAccountsParams
	counted    []models.CountAccountsByStatusRow
	applied    *models.ChangeAccountStatusParams
}

func (s *fakeAccountStore) ListAccounts(
	_ context.Context,
	arg models.ListAccountsParams,
) ([]models.ListAccountsRow, error) {
	s.listArg = arg
	return s.listed, nil
}

func (s *fakeAccountStore) CountAccountsByStatus(context.Context) ([]models.CountAccountsByStatusRow, error) {
	return s.counted, nil
}

func (s *fakeAccountStore) FindUserByID(context.Context, uuid.UUID) (models.User, bool, error) {
	return s.account, s.found, nil
}

func (s *fakeAccountStore) ApplyAccountStatus(
	_ context.Context,
	arg models.ChangeAccountStatusParams,
) (models.ChangeAccountStatusRow, bool, error) {
	if s.notApplied {
		return models.ChangeAccountStatusRow{}, false, nil
	}
	s.applied = &arg
	return models.ChangeAccountStatusRow{ID: arg.AccountID, Email: s.account.Email, Status: arg.ToStatus}, true, nil
}

type fakeCodeVerifier struct {
	err     error
	checked string
}

func (v *fakeCodeVerifier) Verify(_ context.Context, _ SessionUser, code string) error {
	v.checked = code
	return v.err
}

func TestAccountServiceChangeStatus(t *testing.T) {
	user := func(status, role string) models.User {
		return models.User{ID: uuid.New(), Email: "bob@example.com", Status: status, Role: role}
	}

	tests := []struct {
		name          string
		account       models.User
		status        string
		code          string
		codeErr       error
		approve       bool
		unblock       bool
		wantErr       error
		wantClosed    bool
		wantCodeCheck bool
	}{
		{
			name:          "approve",
			account:       user(AccountPending, RoleUser),
			status:        AccountActive,
			code:          "123456",
			approve:       true,
			wantCodeCheck: true,
		},
		{
			name:          "approve with a wrong code",
			account:       user(AccountPending, RoleUser),
			status:        AccountActive,
			code:          "000000",
			approve:       true,
			codeErr:       ErrInvalidTwoFactorCode,
			wantErr:       ErrInvalidTwoFactorCode,
			wantCodeCheck: true,
		},
		{
			// Giving an access asks for the code: never without the approve route.
			name:    "approve without the approve route",
			account: user(AccountPending, RoleUser),
			status:  AccountActive,
			wantErr: ErrInvalidStatusTransition,
		},
		{
			name:    "approve an account no longer pending",
			account: user(AccountRefused, RoleUser),
			status:  AccountActive,
			code:    "123456",
			approve: true,
			wantErr: ErrInvalidStatusTransition,
		},
		{
			name:    "approve an admin",
			account: user(AccountPending, RoleAdmin),
			status:  AccountActive,
			code:    "123456",
			approve: true,
			wantErr: ErrAdminAccountProtected,
		},
		{name: "refuse", account: user(AccountPending, RoleUser), status: AccountRefused, wantClosed: true},
		{name: "suspend", account: user(AccountActive, RoleUser), status: AccountSuspended, wantClosed: true},
		{
			name:          "unblock a suspended account",
			account:       user(AccountSuspended, RoleUser),
			status:        AccountActive,
			code:          "123456",
			unblock:       true,
			wantCodeCheck: true,
		},
		{
			name:          "unblock a refused account",
			account:       user(AccountRefused, RoleUser),
			status:        AccountActive,
			code:          "123456",
			unblock:       true,
			wantCodeCheck: true,
		},
		{
			name:          "unblock with a wrong code",
			account:       user(AccountSuspended, RoleUser),
			status:        AccountActive,
			code:          "000000",
			unblock:       true,
			codeErr:       ErrInvalidTwoFactorCode,
			wantErr:       ErrInvalidTwoFactorCode,
			wantCodeCheck: true,
		},
		{
			name:    "unblock an active account",
			account: user(AccountActive, RoleUser),
			status:  AccountActive,
			code:    "123456",
			unblock: true,
			wantErr: ErrInvalidStatusTransition,
		},
		{
			name:    "unblock without the unblock route",
			account: user(AccountSuspended, RoleUser),
			status:  AccountActive,
			wantErr: ErrInvalidStatusTransition,
		},
		{
			name:    "suspend a pending account",
			account: user(AccountPending, RoleUser),
			status:  AccountSuspended,
			wantErr: ErrInvalidStatusTransition,
		},
		{
			name:    "refuse an active account",
			account: user(AccountActive, RoleUser),
			status:  AccountRefused,
			wantErr: ErrInvalidStatusTransition,
		},
		{
			name:    "suspend an admin",
			account: user(AccountActive, RoleAdmin),
			status:  AccountSuspended,
			wantErr: ErrAdminAccountProtected,
		},
		{
			name:          "unblock an admin",
			account:       user(AccountSuspended, RoleAdmin),
			status:        AccountActive,
			code:          "123456",
			unblock:       true,
			wantCodeCheck: true,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			store := &fakeAccountStore{account: tt.account, found: true}
			codes := &fakeCodeVerifier{err: tt.codeErr}

			service := NewAccountService(store, codes, 50, searchMaxLength)
			var account Account
			var err error
			switch {
			case tt.approve:
				account, err = service.Approve(context.Background(), testAdmin, tt.account.ID, tt.code)
			case tt.unblock:
				account, err = service.Unblock(context.Background(), testAdmin, tt.account.ID, tt.code)
			default:
				account, err = service.ChangeStatus(context.Background(), testAdmin, tt.account.ID, tt.status)
			}

			if !errors.Is(err, tt.wantErr) {
				t.Fatalf("error = %v, want %v", err, tt.wantErr)
			}
			if (codes.checked != "") != tt.wantCodeCheck {
				t.Fatalf("code checked = %q, want checked: %v", codes.checked, tt.wantCodeCheck)
			}
			if tt.wantErr != nil {
				if store.applied != nil {
					t.Fatalf("status applied after an error: %+v", store.applied)
				}
				return
			}
			if account.Status != tt.status || store.applied.FromStatus != tt.account.Status ||
				store.applied.CloseSessions != tt.wantClosed {
				t.Fatalf(
					"applied %+v, account %+v, want %s and sessions closed: %v",
					store.applied,
					account,
					tt.status,
					tt.wantClosed,
				)
			}
		})
	}
}

func TestAccountServiceChangeStatusRefusals(t *testing.T) {
	pending := models.User{ID: uuid.New(), Status: AccountPending, Role: RoleUser}

	tests := []struct {
		name    string
		store   fakeAccountStore
		target  uuid.UUID
		wantErr error
	}{
		{
			name:    "unknown account",
			store:   fakeAccountStore{found: false},
			target:  uuid.New(),
			wantErr: ErrAccountNotFound,
		},
		{
			name: "own account",
			store: fakeAccountStore{
				account: models.User{ID: testAdmin.ID, Status: AccountActive, Role: RoleAdmin},
				found:   true,
			},
			target:  testAdmin.ID,
			wantErr: ErrAdminAccountProtected,
		},
		{
			name:    "status changed by another admin meanwhile",
			store:   fakeAccountStore{account: pending, found: true, notApplied: true},
			target:  pending.ID,
			wantErr: ErrInvalidStatusTransition,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			service := NewAccountService(&tt.store, &fakeCodeVerifier{}, 50, searchMaxLength)

			_, refuseErr := service.ChangeStatus(context.Background(), testAdmin, tt.target, AccountRefused)
			_, approveErr := service.Approve(context.Background(), testAdmin, tt.target, "123456")

			if !errors.Is(refuseErr, tt.wantErr) || !errors.Is(approveErr, tt.wantErr) {
				t.Fatalf("ChangeStatus() error = %v, Approve() error = %v, want %v", refuseErr, approveErr, tt.wantErr)
			}
		})
	}
}

// searchMaxLength is the account search limit of these tests.
const searchMaxLength = 10

func TestAccountServiceList(t *testing.T) {
	const pageSize = 2
	signedUp := time.Date(2026, 11, 1, 12, 0, 0, 123456000, time.UTC)
	listed := []models.ListAccountsRow{
		{ID: uuid.New(), Email: "a@example.com", DisplayName: "Ana", Status: AccountPending, StatusOrder: 3,
			CreatedAt: signedUp},
		{ID: uuid.New(), Email: "b@example.com", DisplayName: "Ben", Status: AccountPending, StatusOrder: 3,
			CreatedAt: signedUp},
		{ID: uuid.New(), Email: "c@example.com", DisplayName: "Cy", Status: AccountActive, StatusOrder: 2,
			CreatedAt: signedUp},
	}

	t.Run("first page with more after", func(t *testing.T) {
		store := &fakeAccountStore{listed: listed}

		service := NewAccountService(store, &fakeCodeVerifier{}, pageSize, searchMaxLength)

		page, err := service.List(context.Background(), AccountFilter{}, "")

		if err != nil || len(page.Accounts) != pageSize || page.NextCursor == "" {
			t.Fatalf("List() = %+v, %v, want %d accounts and a cursor", page, err, pageSize)
		}
		if page.Accounts[1].DisplayName != "Ben" {
			t.Fatalf("second account = %+v, want Ben with his name", page.Accounts[1])
		}
		if store.listArg.HasCursor || store.listArg.RowLimit != pageSize+1 || store.listArg.Search != nil {
			t.Fatalf("query = %+v, want no cursor, no search and a limit of %d", store.listArg, pageSize+1)
		}

		// The cursor asks for the accounts after the last one of the page.
		if _, err := service.List(context.Background(), AccountFilter{}, page.NextCursor); err != nil {
			t.Fatalf("List() with the cursor: %v", err)
		}
		last := listed[pageSize-1]
		if !store.listArg.HasCursor || store.listArg.AfterStatusOrder != 3 || store.listArg.AfterID != last.ID ||
			!store.listArg.AfterCreatedAt.Equal(last.CreatedAt) {
			t.Fatalf("query = %+v, want after %+v", store.listArg, last)
		}
	})

	t.Run("last page", func(t *testing.T) {
		store := &fakeAccountStore{listed: listed[:pageSize]}

		service := NewAccountService(store, &fakeCodeVerifier{}, pageSize, searchMaxLength)

		page, err := service.List(context.Background(), AccountFilter{}, "")

		if err != nil || len(page.Accounts) != pageSize || page.NextCursor != "" {
			t.Fatalf("List() = %+v, %v, want %d accounts and no cursor", page, err, pageSize)
		}
	})

	t.Run("counts by status, zero for a status without account", func(t *testing.T) {
		store := &fakeAccountStore{counted: []models.CountAccountsByStatusRow{
			{Status: AccountPending, Accounts: 3},
			{Status: AccountActive, Accounts: 12},
			{Status: AccountRefused, Accounts: 1},
		}}

		page, err := NewAccountService(store, &fakeCodeVerifier{}, pageSize, searchMaxLength).
			List(context.Background(), AccountFilter{}, "")

		want := AccountCounts{Pending: 3, Active: 12, Suspended: 0, Refused: 1}
		if err != nil || page.Counts != want {
			t.Fatalf("counts = %+v, %v, want %+v", page.Counts, err, want)
		}
	})
}

func TestAccountServiceListSearch(t *testing.T) {
	tests := []struct {
		name   string
		search string
		want   *string
	}{
		{name: "nothing", search: "", want: nil},
		{name: "only spaces", search: "   ", want: nil},
		{name: "trimmed", search: "  lea ", want: ptr("lea")},
		{name: "wildcards matched as text", search: `10%_off\`, want: ptr(`10\%\_off\\`)},
		{name: "at the limit, in characters", search: "éééééééééé", want: ptr("éééééééééé")},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			store := &fakeAccountStore{}

			_, err := NewAccountService(store, &fakeCodeVerifier{}, 2, searchMaxLength).
				List(context.Background(), AccountFilter{Search: tt.search}, "")

			got := store.listArg.Search
			if err != nil || (got == nil) != (tt.want == nil) || (got != nil && *got != *tt.want) {
				t.Fatalf("search = %v, %v, want %v", got, err, tt.want)
			}
		})
	}
}

func TestAccountServiceListRejectsAnInvalidSearch(t *testing.T) {
	for name, search := range map[string]string{
		"too long":      "abcdefghijk",
		"NUL":           "lea\x00",
		"invalid UTF-8": "lea\xff",
	} {
		t.Run(name, func(t *testing.T) {
			store := &fakeAccountStore{}

			_, err := NewAccountService(store, &fakeCodeVerifier{}, 2, searchMaxLength).
				List(context.Background(), AccountFilter{Search: search}, "")

			if !errors.Is(err, ErrInvalidAccountSearch) || store.listArg.RowLimit != 0 {
				t.Fatalf("List() error = %v, query %+v, want ErrInvalidAccountSearch and no query", err, store.listArg)
			}
		})
	}
}

func TestAccountServiceListRejectsAnInvalidCursor(t *testing.T) {
	id := uuid.New().String()

	cursors := []string{
		"abc", "4.1." + id, "-1.1." + id, "x.1." + id, "1.x." + id, "1.-5." + id, "1.5.not-a-uuid", "1.5." + id + ".7",
	}

	for _, cursor := range cursors {
		t.Run(cursor, func(t *testing.T) {
			store := &fakeAccountStore{}

			_, err := NewAccountService(store, &fakeCodeVerifier{}, 2, searchMaxLength).
				List(context.Background(), AccountFilter{}, cursor)

			if !errors.Is(err, ErrInvalidAccountCursor) || store.listArg.RowLimit != 0 {
				t.Fatalf("List() error = %v, query %+v, want ErrInvalidAccountCursor and no query", err, store.listArg)
			}
		})
	}
}
