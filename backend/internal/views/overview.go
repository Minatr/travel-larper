package views

import (
	"github.com/Minatr/travel-larper/backend/internal/api"
	"github.com/Minatr/travel-larper/backend/internal/services"
)

// NewAdminOverview builds the overview of the admin panel.
func NewAdminOverview(overview services.Overview) api.AdminOverview {
	response := api.AdminOverview{
		PendingAccounts: overview.PendingAccounts,
		FailingServices: make([]api.AdminFailingService, len(overview.FailingServices)),
		LastDay:         api.AdminLastDay{Signups: overview.Signups, Requests: newAPICallCounts(overview.Requests)},
	}
	if overview.OldestPendingSignup != nil {
		oldest := overview.OldestPendingSignup.UTC()
		response.OldestPendingSignupAt = &oldest
	}
	for i, failing := range overview.FailingServices {
		response.FailingServices[i] = api.AdminFailingService{
			Service:   string(failing.Service),
			Failures:  failing.Failures,
			LastError: newAPILastError(failing.LastError),
		}
	}
	return response
}
