package services

import (
	"context"
	"fmt"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/Minatr/travel-larper/backend/internal/models"
)

// allowedTransitions lists, for each status, the statuses an admin can move an account to with ChangeStatus.
var allowedTransitions = map[string][]string{
	AccountPending: {AccountActive, AccountRefused},
	AccountActive:  {AccountSuspended},
}

// cursorSeparator splits the parts of an account cursor; none of them can contain it.
const cursorSeparator = "."

// AccountStore reads and changes the accounts for the admin panel.
type AccountStore interface {
	ListAccounts(ctx context.Context, arg models.ListAccountsParams) ([]models.ListAccountsRow, error)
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

// List returns a page of accounts, pending ones first, then the newest, and the cursor of the next page (empty on the
// last one). cursor is the one of the previous page, empty for the first.
func (s *AccountService) List(ctx context.Context, status *string, cursor string) ([]Account, string, error) {
	params := models.ListAccountsParams{Status: status, RowLimit: int64(s.pageSize) + 1}
	if cursor != "" {
		if err := readAccountCursor(cursor, &params); err != nil {
			return nil, "", err
		}
	}
	rows, err := s.store.ListAccounts(ctx, params)
	if err != nil {
		return nil, "", fmt.Errorf("list accounts: %w", err)
	}
	var nextCursor string
	if len(rows) > s.pageSize {
		rows = rows[:s.pageSize]
		nextCursor = accountCursor(rows[len(rows)-1])
	}
	accounts := make([]Account, len(rows))
	for i, row := range rows {
		accounts[i] = Account{
			ID:        row.ID,
			Email:     row.Email,
			Status:    row.Status,
			Role:      row.Role,
			CreatedAt: row.CreatedAt,
		}
	}
	return accounts, nextCursor, nil
}

// accountCursor holds the sort key of the last account of a page, as it was then: whether it was pending, its sign-up
// time in microseconds (the precision of the database) and its id.
func accountCursor(row models.ListAccountsRow) string {
	pending := "0"
	if row.Status == AccountPending {
		pending = "1"
	}
	micros := strconv.FormatInt(row.CreatedAt.UnixMicro(), 10)
	return strings.Join([]string{pending, micros, row.ID.String()}, cursorSeparator)
}

func readAccountCursor(cursor string, params *models.ListAccountsParams) error {
	parts := strings.Split(cursor, cursorSeparator)
	if len(parts) != 3 || (parts[0] != "0" && parts[0] != "1") {
		return ErrInvalidAccountCursor
	}
	// Negative times are refused: some are before the earliest date PostgreSQL accepts.
	micros, err := strconv.ParseInt(parts[1], 10, 64)
	if err != nil || micros < 0 {
		return ErrInvalidAccountCursor
	}
	id, err := uuid.Parse(parts[2])
	if err != nil {
		return ErrInvalidAccountCursor
	}
	params.HasCursor = true
	params.AfterPending = parts[0] == "1"
	params.AfterCreatedAt = time.UnixMicro(micros)
	params.AfterID = id
	return nil
}

// ChangeStatus approves, refuses or suspends an account; unblocking goes through Unblock. Admin accounts and one's own
// account are protected. Refusing or suspending closes the sessions of the account.
func (s *AccountService) ChangeStatus(
	ctx context.Context,
	admin SessionUser,
	accountID uuid.UUID,
	status string,
) (Account, error) {
	account, err := s.findTarget(ctx, admin, accountID)
	if err != nil {
		return Account{}, err
	}
	if !slices.Contains(allowedTransitions[account.Status], status) {
		return Account{}, ErrInvalidStatusTransition
	}
	if account.Role == RoleAdmin {
		return Account{}, ErrAdminAccountProtected
	}
	return s.apply(ctx, account, status)
}

// Unblock makes a suspended or refused account active again, admin accounts included, once the two-factor code of the
// admin is checked.
func (s *AccountService) Unblock(
	ctx context.Context,
	admin SessionUser,
	accountID uuid.UUID,
	code string,
) (Account, error) {
	account, err := s.findTarget(ctx, admin, accountID)
	if err != nil {
		return Account{}, err
	}
	if account.Status != AccountSuspended && account.Status != AccountRefused {
		return Account{}, ErrInvalidStatusTransition
	}
	if err := s.codes.Verify(ctx, admin, code); err != nil {
		return Account{}, err
	}
	return s.apply(ctx, account, AccountActive)
}

// findTarget reads the account an admin acts on; nobody acts on their own account.
func (s *AccountService) findTarget(ctx context.Context, admin SessionUser, accountID uuid.UUID) (models.User, error) {
	account, found, err := s.store.FindUserByID(ctx, accountID)
	if err != nil {
		return models.User{}, fmt.Errorf("find account: %w", err)
	}
	if !found {
		return models.User{}, ErrAccountNotFound
	}
	if account.ID == admin.ID {
		return models.User{}, ErrAdminAccountProtected
	}
	return account, nil
}

func (s *AccountService) apply(ctx context.Context, account models.User, status string) (Account, error) {
	changed, applied, err := s.store.ApplyAccountStatus(ctx, models.ChangeAccountStatusParams{
		AccountID:     account.ID,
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
