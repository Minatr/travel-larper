package controllers

import (
	"context"
	"log/slog"
	"net/http"

	"github.com/Minatr/travel-larper/backend/internal/api"
	"github.com/Minatr/travel-larper/backend/internal/services"
	"github.com/Minatr/travel-larper/backend/internal/views"
)

// OverviewReader gathers the overview of the admin panel.
type OverviewReader interface {
	Overview(ctx context.Context) (services.Overview, error)
}

// OverviewController serves the overview, the landing page of the admin panel. RequireAdmin guards its route.
type OverviewController struct {
	overview OverviewReader
	logger   *slog.Logger
}

// NewOverviewController creates an OverviewController.
func NewOverviewController(overview OverviewReader, logger *slog.Logger) *OverviewController {
	return &OverviewController{overview: overview, logger: logger}
}

// GetAdminOverview answers with what needs an admin and the last 24 hours.
func (c *OverviewController) GetAdminOverview(w http.ResponseWriter, r *http.Request) {
	overview, err := c.overview.Overview(r.Context())
	if err != nil {
		c.logger.Error("read admin overview", "error", err)
		views.WriteError(w, c.logger, api.ErrorCodeInternalError)
		return
	}
	views.WriteJSON(w, c.logger, http.StatusOK, views.NewAdminOverview(overview))
}
