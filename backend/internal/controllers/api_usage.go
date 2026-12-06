package controllers

import (
	"context"
	"errors"
	"log/slog"
	"net/http"

	"github.com/Minatr/travel-larper/backend/internal/api"
	"github.com/Minatr/travel-larper/backend/internal/services"
	"github.com/Minatr/travel-larper/backend/internal/views"
)

// APIUsageReader tells how the external services were used.
type APIUsageReader interface {
	List(ctx context.Context, periodName string) ([]services.ServiceUsage, error)
	Detail(ctx context.Context, service services.APIService, periodName string) (services.ServiceUsageDetail, error)
}

// APIUsageController serves the external services section of the admin panel. RequireAdmin guards its routes.
type APIUsageController struct {
	usage  APIUsageReader
	logger *slog.Logger
}

// NewAPIUsageController creates an APIUsageController.
func NewAPIUsageController(usage APIUsageReader, logger *slog.Logger) *APIUsageController {
	return &APIUsageController{usage: usage, logger: logger}
}

// ListAPIUsage answers with the use of every external service over the period.
func (c *APIUsageController) ListAPIUsage(w http.ResponseWriter, r *http.Request, params api.ListAPIUsageParams) {
	period, ok := periodName(params.Period)
	if !ok {
		views.WriteError(w, c.logger, api.ErrorCodeInvalidParameter)
		return
	}
	usages, err := c.usage.List(r.Context(), period)
	if err != nil {
		c.writeError(w, err)
		return
	}
	views.WriteJSON(w, c.logger, http.StatusOK, views.NewAPIUsageList(period, usages))
}

// GetAPIServiceUsage answers with the use of one external service over the period.
func (c *APIUsageController) GetAPIServiceUsage(
	w http.ResponseWriter,
	r *http.Request,
	service string,
	params api.GetAPIServiceUsageParams,
) {
	period, ok := periodName(params.Period)
	if !ok {
		views.WriteError(w, c.logger, api.ErrorCodeInvalidParameter)
		return
	}
	detail, err := c.usage.Detail(r.Context(), services.APIService(service), period)
	if err != nil {
		c.writeError(w, err)
		return
	}
	views.WriteJSON(w, c.logger, http.StatusOK, views.NewAPIServiceUsageDetail(period, detail))
}

// periodName reads the period asked, the last 24 hours when none is.
func periodName(period *api.ApiUsagePeriod) (string, bool) {
	if period == nil {
		return services.UsageLastDay, true
	}
	return string(*period), period.Valid()
}

func (c *APIUsageController) writeError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, services.ErrUnknownUsagePeriod):
		views.WriteError(w, c.logger, api.ErrorCodeInvalidParameter)
	case errors.Is(err, services.ErrUnknownAPIService):
		views.WriteError(w, c.logger, api.ErrorCodeNotFound)
	default:
		c.logger.Error("read api usage", "error", err)
		views.WriteError(w, c.logger, api.ErrorCodeInternalError)
	}
}
