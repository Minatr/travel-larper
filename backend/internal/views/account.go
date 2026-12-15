package views

import (
	"github.com/Minatr/travel-larper/backend/internal/api"
	"github.com/Minatr/travel-larper/backend/internal/services"
)

// NewAdminAccount builds an account as the admin panel shows it: never its password hash nor its two-factor secret.
func NewAdminAccount(account services.Account) api.AdminAccount {
	return api.AdminAccount{
		Id:              account.ID,
		Email:           account.Email,
		DisplayName:     account.DisplayName,
		Status:          api.AccountStatus(account.Status),
		Role:            api.AdminAccountRole(account.Role),
		CreatedAt:       account.CreatedAt.UTC(),
		StatusChangedAt: account.StatusChangedAt.UTC(),
	}
}

// NewAdminAccountPage builds a page of accounts with the counts by status; no next cursor on the last page.
func NewAdminAccountPage(page services.AccountPage) api.AdminAccountPage {
	accounts := make([]api.AdminAccount, len(page.Accounts))
	for i, account := range page.Accounts {
		accounts[i] = NewAdminAccount(account)
	}
	response := api.AdminAccountPage{
		Accounts: accounts,
		Counts: api.AccountCounts{
			Pending:   page.Counts.Pending,
			Active:    page.Counts.Active,
			Suspended: page.Counts.Suspended,
			Refused:   page.Counts.Refused,
		},
	}
	if page.NextCursor != "" {
		response.NextCursor = &page.NextCursor
	}
	return response
}
