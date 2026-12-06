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

// NewAdminAccountPage builds a page of accounts; nextCursor is empty on the last page.
func NewAdminAccountPage(accounts []api.AdminAccount, nextCursor string) api.AdminAccountPage {
	page := api.AdminAccountPage{Accounts: accounts}
	if nextCursor != "" {
		page.NextCursor = &nextCursor
	}
	return page
}
