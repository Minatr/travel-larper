package services

import (
	"context"
	"fmt"
	"slices"
	"time"

	"github.com/google/uuid"

	"github.com/Minatr/travel-larper/backend/internal/models"
)

// maxAccountPage is far beyond any real number of accounts; a larger page reads as an empty one.
const maxAccountPage = 1_000_000

// allowedTransitions lists, for each status, the statuses an admin can move an account to.
var allowedTransitions = map[string][]string{
	AccountPending:   {AccountActive, AccountRefused},
	AccountActive:    {AccountSuspended},
	AccountSuspended: {AccountActive},
	AccountRefused:   {AccountActive},
}

// AccountStore reads and changes the accounts for the admin panel.
type AccountStore interface {
	ListAccounts(ctx context.Context, arg models.ListAccountsParams) ([]models.User, error)
	FindUserByID(ctx context.Context, id uuid.UUID) (models.User, bool, error)
	ApplyAccountStatus(
		ctx context.Context,
		arg models.ChangeAccountStatusParams,
	) (models.ChangeAccountStatusRow, bool, error)
}

// CodeVerifier checks a two-factor code of an admin.
type CodeVerifier interface {
	Verify(ctx context.Context, user SessionUser, code string) error
}

// Account is an account as the admin panel shows it.
type Account struct {
	ID        uuid.UUID
	Email     string
	Status    string
	Role      string
	CreatedAt time.Time
}

// AccountService lists the accounts and changes their status for the admins.
type AccountService struct {
	store    AccountStore
	codes    CodeVerifier
	pageSize int
}

// NewAccountService creates an AccountService that lists pageSize accounts per page.
func NewAccountService(store AccountStore, codes CodeVerifier, pageSize int) *AccountService {
	return &AccountService{store: store, codes: codes, pageSize: pageSize}
}

// List returns a page of accounts, from 1, pending ones first, and whether a next page exists.
func (s *AccountService) List(ctx context.Context, status *string, page int) ([]Account, bool, error) {
	// The page comes from the request: capped, so that the offset can never overflow.
	page = min(max(page, 1), maxAccountPage)
	users, err := s.store.ListAccounts(ctx, models.ListAccountsParams{
		Status:    status,
		RowLimit:  int64(s.pageSize) + 1,
		RowOffset: int64(page-1) * int64(s.pageSize),
	})
	if err != nil {
		return nil, false, fmt.Errorf("list accounts: %w", err)
	}
	hasMore := len(users) > s.pageSize
	users = users[:min(len(users), s.pageSize)]
	accounts := make([]Account, len(users))
	for i, user := range users {
		accounts[i] = Account{
			ID:        user.ID,
			Email:     user.Email,
			Status:    user.Status,
			Role:      user.Role,
			CreatedAt: user.CreatedAt,
		}
	}
	return accounts, hasMore, nil
}

// ChangeStatus moves an account to status, if allowed. Unblocking (back to active from suspended or refused) needs
// the two-factor code of the admin. An admin account can only be unblocked, and nobody acts on their own account.
// Refusing or suspending closes the sessions of the account.
func (s *AccountService) ChangeStatus(
	ctx context.Context,
	admin SessionUser,
	accountID uuid.UUID,
	status, code string,
) (Account, error) {
	account, found, err := s.store.FindUserByID(ctx, accountID)
	if err != nil {
		return Account{}, fmt.Errorf("change account status: %w", err)
	}
	if !found {
		return Account{}, ErrAccountNotFound
	}
	if account.ID == admin.ID {
		return Account{}, ErrAdminAccountProtected
	}
	if !slices.Contains(allowedTransitions[account.Status], status) {
		return Account{}, ErrInvalidStatusTransition
	}
	unblock := status == AccountActive && account.Status != AccountPending
	if account.Role == RoleAdmin && !unblock {
		return Account{}, ErrAdminAccountProtected
	}
	if unblock {
		if code == "" {
			return Account{}, ErrUnblockCodeRequired
		}
		if err := s.codes.Verify(ctx, admin, code); err != nil {
			return Account{}, err
		}
	}

	changed, applied, err := s.store.ApplyAccountStatus(ctx, models.ChangeAccountStatusParams{
		AccountID:     accountID,
		FromStatus:    account.Status,
		ToStatus:      status,
		CloseSessions: status == AccountRefused || status == AccountSuspended,
	})
	if err != nil {
		return Account{}, fmt.Errorf("change account status: %w", err)
	}
	// Another admin changed the status in the meantime.
	if !applied {
		return Account{}, ErrInvalidStatusTransition
	}
	return Account{
		ID:        changed.ID,
		Email:     changed.Email,
		Status:    changed.Status,
		Role:      changed.Role,
		CreatedAt: changed.CreatedAt,
	}, nil
}
