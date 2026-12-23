package services

import (
	"context"
	"fmt"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"

	"github.com/Minatr/travel-larper/backend/internal/models"
)

// allowedTransitions lists, for each status, the statuses an admin can move an account to with ChangeStatus: those
// that take an access away. Giving one (Approve, Unblock) asks for the admin's two-factor code.
var allowedTransitions = map[string][]string{
	AccountPending: {AccountRefused},
	AccountActive:  {AccountSuspended},
}

// cursorSeparator splits the parts of an account cursor; none of them can contain it.
const cursorSeparator = "."

// likeEscaper makes a searched text match itself in a LIKE pattern: "100%" must not find every account.
var likeEscaper = strings.NewReplacer(`\`, `\\`, "%", `\%`, "_", `\_`)

// AccountStore reads and changes the accounts for the admin panel.
type AccountStore interface {
	ListAccounts(ctx context.Context, arg models.ListAccountsParams) ([]models.ListAccountsRow, error)
	CountAccountsByStatus(ctx context.Context) ([]models.CountAccountsByStatusRow, error)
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
	ID              uuid.UUID
	Email           string
	DisplayName     string
	Status          string
	Role            string
	CreatedAt       time.Time
	StatusChangedAt time.Time
}

// AccountFilter narrows the account list. Status nil lists every status; Search empty searches nothing.
type AccountFilter struct {
	Status *string
	Search string
}

// AccountCounts is how many accounts have each status, in the whole list.
type AccountCounts struct {
	Pending, Active, Suspended, Refused int64
}

// AccountPage is a page of accounts, the cursor of the next one (empty on the last page), and the counts by status.
type AccountPage struct {
	Accounts   []Account
	NextCursor string
	Counts     AccountCounts
}

// AccountService lists the accounts and changes their status for the admins.
type AccountService struct {
	store           AccountStore
	codes           CodeVerifier
	pageSize        int
	searchMaxLength int
}

// NewAccountService creates an AccountService that lists pageSize accounts per page, and searches at most
// searchMaxLength characters.
func NewAccountService(store AccountStore, codes CodeVerifier, pageSize, searchMaxLength int) *AccountService {
	return &AccountService{store: store, codes: codes, pageSize: pageSize, searchMaxLength: searchMaxLength}
}

// List returns a page of accounts matching filter, grouped by status (pending, active, suspended, refused) and the
// newest first in each group, with the counts by status.
// cursor is the one of the previous page, empty for the first.
func (s *AccountService) List(ctx context.Context, filter AccountFilter, cursor string) (AccountPage, error) {
	params := models.ListAccountsParams{Status: filter.Status, RowLimit: int64(s.pageSize) + 1}
	search, err := s.searchPattern(filter.Search)
	if err != nil {
		return AccountPage{}, err
	}
	params.Search = search
	if cursor != "" {
		if err := readAccountCursor(cursor, &params); err != nil {
			return AccountPage{}, err
		}
	}
	rows, err := s.store.ListAccounts(ctx, params)
	if err != nil {
		return AccountPage{}, fmt.Errorf("list accounts: %w", err)
	}
	counts, err := s.counts(ctx)
	if err != nil {
		return AccountPage{}, err
	}
	page := AccountPage{Accounts: make([]Account, 0, len(rows)), Counts: counts}
	if len(rows) > s.pageSize {
		rows = rows[:s.pageSize]
		page.NextCursor = accountCursor(rows[len(rows)-1])
	}
	for _, row := range rows {
		page.Accounts = append(page.Accounts, Account{
			ID:              row.ID,
			Email:           row.Email,
			DisplayName:     row.DisplayName,
			Status:          row.Status,
			Role:            row.Role,
			CreatedAt:       row.CreatedAt,
			StatusChangedAt: row.StatusChangedAt,
		})
	}
	return page, nil
}

// searchPattern turns the searched text into the escaped pattern of ListAccounts, nil when there is nothing to search.
// The database refuses invalid UTF-8 and NUL characters: they are refused here, as a wrong input rather than a crash.
func (s *AccountService) searchPattern(search string) (*string, error) {
	search = strings.TrimSpace(search)
	if search == "" {
		return nil, nil
	}
	if !utf8.ValidString(search) || strings.ContainsRune(search, 0) ||
		utf8.RuneCountInString(search) > s.searchMaxLength {
		return nil, ErrInvalidAccountSearch
	}
	pattern := likeEscaper.Replace(search)
	return &pattern, nil
}

func (s *AccountService) counts(ctx context.Context) (AccountCounts, error) {
	rows, err := s.store.CountAccountsByStatus(ctx)
	if err != nil {
		return AccountCounts{}, fmt.Errorf("count accounts: %w", err)
	}
	var counts AccountCounts
	for _, row := range rows {
		switch row.Status {
		case AccountPending:
			counts.Pending = row.Accounts
		case AccountActive:
			counts.Active = row.Accounts
		case AccountSuspended:
			counts.Suspended = row.Accounts
		case AccountRefused:
			counts.Refused = row.Accounts
		}
	}
	return counts, nil
}

// accountCursor holds the sort key of the last account of a page, as it was then: the rank of its status, its sign-up
// time in microseconds (the precision of the database) and its id.
func accountCursor(row models.ListAccountsRow) string {
	order := strconv.Itoa(int(row.StatusOrder))
	micros := strconv.FormatInt(row.CreatedAt.UnixMicro(), 10)
	return strings.Join([]string{order, micros, row.ID.String()}, cursorSeparator)
}

func readAccountCursor(cursor string, params *models.ListAccountsParams) error {
	parts := strings.Split(cursor, cursorSeparator)
	if len(parts) != 3 {
		return ErrInvalidAccountCursor
	}
	order, ok := readStatusOrder(parts[0])
	if !ok {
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
	params.AfterStatusOrder = order
	params.AfterCreatedAt = time.UnixMicro(micros)
	params.AfterID = id
	return nil
}

// readStatusOrder reads the status rank of a cursor (status_order in ListAccounts: 3 for pending, listed first, to 0
// for refused). The four values spelled out rather than a parsed number: nothing else passes, and no conversion can
// overflow.
func readStatusOrder(text string) (int32, bool) {
	switch text {
	case "0":
		return 0, true
	case "1":
		return 1, true
	case "2":
		return 2, true
	case "3":
		return 3, true
	default:
		return 0, false
	}
}

// ChangeStatus refuses or suspends an account; approving and unblocking go through Approve and Unblock. Admin
// accounts and one's own account are protected. Refusing or suspending closes the sessions of the account.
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

// Approve makes a pending account active once the two-factor code of the admin is checked. Admin accounts are
// protected.
func (s *AccountService) Approve(
	ctx context.Context,
	admin SessionUser,
	accountID uuid.UUID,
	code string,
) (Account, error) {
	account, err := s.findTarget(ctx, admin, accountID)
	if err != nil {
		return Account{}, err
	}
	if account.Status != AccountPending {
		return Account{}, ErrInvalidStatusTransition
	}
	if account.Role == RoleAdmin {
		return Account{}, ErrAdminAccountProtected
	}
	if err := s.codes.Verify(ctx, admin, code); err != nil {
		return Account{}, err
	}
	return s.apply(ctx, account, AccountActive)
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
		ID:              changed.ID,
		Email:           changed.Email,
		DisplayName:     changed.DisplayName,
		Status:          changed.Status,
		Role:            changed.Role,
		CreatedAt:       changed.CreatedAt,
		StatusChangedAt: changed.StatusChangedAt,
	}, nil
}
