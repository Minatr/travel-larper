package views

import (
	"time"

	"github.com/google/uuid"

	"github.com/Minatr/travel-larper/backend/internal/api"
)

// NewAdminAccount builds an account as the admin panel shows it: never its password hash nor its two-factor secret.
func NewAdminAccount(id uuid.UUID, email, status, role string, createdAt time.Time) api.AdminAccount {
	return api.AdminAccount{
		Id:        id,
		Email:     email,
		Status:    api.AccountStatus(status),
		Role:      api.AdminAccountRole(role),
		CreatedAt: createdAt.UTC(),
	}
}

// NewAdminAccountPage builds a page of accounts.
func NewAdminAccountPage(accounts []api.AdminAccount, hasMore bool) api.AdminAccountPage {
	return api.AdminAccountPage{Accounts: accounts, HasMore: hasMore}
}
