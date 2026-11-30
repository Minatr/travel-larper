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
	listed     []models.User
	listArg    models.ListAccountsParams
	applied    *models.ChangeAccountStatusParams
}

func (s *fakeAccountStore) ListAccounts(_ context.Context, arg models.ListAccountsParams) ([]models.User, error) {
	s.listArg = arg
	return s.listed, nil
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
		wantErr       error
		wantClosed    bool
		wantCodeCheck bool
	}{
		{name: "approve", account: user(AccountPending, RoleUser), status: AccountActive},
		{name: "refuse", account: user(AccountPending, RoleUser), status: AccountRefused, wantClosed: true},
		{name: "suspend", account: user(AccountActive, RoleUser), status: AccountSuspended, wantClosed: true},
		{
			name:          "unblock a suspended account",
			account:       user(AccountSuspended, RoleUser),
			status:        AccountActive,
			code:          "123456",
			wantCodeCheck: true,
		},
		{
			name:          "unblock a refused account",
			account:       user(AccountRefused, RoleUser),
			status:        AccountActive,
			code:          "123456",
			wantCodeCheck: true,
		},
		{
			name:    "unblock without a code",
			account: user(AccountSuspended, RoleUser),
			status:  AccountActive,
			wantErr: ErrUnblockCodeRequired,
		},
		{
			name:          "unblock with a wrong code",
			account:       user(AccountSuspended, RoleUser),
			status:        AccountActive,
			code:          "000000",
			codeErr:       ErrInvalidTwoFactorCode,
			wantErr:       ErrInvalidTwoFactorCode,
			wantCodeCheck: true,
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
			wantCodeCheck: true,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			store := &fakeAccountStore{account: tt.account, found: true}
			codes := &fakeCodeVerifier{err: tt.codeErr}

			account, err := NewAccountService(store, codes, 50).ChangeStatus(
				context.Background(), testAdmin, tt.account.ID, tt.status, tt.code,
			)

			if !errors.Is(err, tt.wantErr) {
				t.Fatalf("ChangeStatus() error = %v, want %v", err, tt.wantErr)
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
			_, err := NewAccountService(&tt.store, &fakeCodeVerifier{}, 50).ChangeStatus(
				context.Background(), testAdmin, tt.target, AccountActive, "",
			)

			if !errors.Is(err, tt.wantErr) {
				t.Fatalf("ChangeStatus() error = %v, want %v", err, tt.wantErr)
			}
		})
	}
}

func TestAccountServiceList(t *testing.T) {
	const pageSize = 2
	listed := []models.User{
		{ID: uuid.New(), Email: "a@example.com", CreatedAt: time.Now()},
		{ID: uuid.New(), Email: "b@example.com", CreatedAt: time.Now()},
		{ID: uuid.New(), Email: "c@example.com", CreatedAt: time.Now()},
	}

	tests := []struct {
		name        string
		page        int
		listed      []models.User
		wantOffset  int64
		wantCount   int
		wantHasMore bool
	}{
		{name: "first page with more after", page: 1, listed: listed, wantOffset: 0, wantCount: 2, wantHasMore: true},
		{name: "second page, the last", page: 2, listed: listed[:1], wantOffset: 2, wantCount: 1},
		{name: "page below 1 reads the first", page: 0, listed: listed[:2], wantOffset: 0, wantCount: 2},
		{
			name:       "huge page is capped",
			page:       1 << 62,
			listed:     nil,
			wantOffset: (maxAccountPage - 1) * pageSize,
			wantCount:  0,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			store := &fakeAccountStore{listed: tt.listed}

			accounts, hasMore, err := NewAccountService(store, &fakeCodeVerifier{}, pageSize).List(
				context.Background(), nil, tt.page,
			)

			if err != nil || len(accounts) != tt.wantCount || hasMore != tt.wantHasMore {
				t.Fatalf(
					"List() = %d accounts, %v, %v, want %d, %v",
					len(accounts),
					hasMore,
					err,
					tt.wantCount,
					tt.wantHasMore,
				)
			}
			if store.listArg.RowLimit != pageSize+1 || store.listArg.RowOffset != tt.wantOffset {
				t.Fatalf(
					"query limit, offset = %d, %d, want %d, %d",
					store.listArg.RowLimit,
					store.listArg.RowOffset,
					pageSize+1,
					tt.wantOffset,
				)
			}
		})
	}
}
