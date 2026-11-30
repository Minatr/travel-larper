package cli

import (
	"github.com/Minatr/travel-larper/backend/internal/config"
	"github.com/Minatr/travel-larper/backend/internal/models"
	"github.com/Minatr/travel-larper/backend/internal/services"
)

// NewTwoFactorService builds the two-factor service of the commands, with the same settings as the server's.
func NewTwoFactorService(cfg config.Config, queries *models.Queries) *services.TwoFactorService {
	attempts := services.NewLoginAttempts(
		cfg.TwoFactorFailuresPerAccountPerHour, config.TwoFactorFailureWindow, cfg.MaxTrackedLoginAccounts,
	)
	return services.NewTwoFactorService(queries, attempts, config.TwoFactorIssuer)
}
