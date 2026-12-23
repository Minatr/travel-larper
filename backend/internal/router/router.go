// Package router declares the HTTP routes: which URL and method is served by which controller method.
package router

import (
	"log/slog"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	chimiddleware "github.com/go-chi/chi/v5/middleware"

	"github.com/Minatr/travel-larper/backend/internal/api"
	"github.com/Minatr/travel-larper/backend/internal/controllers"
	"github.com/Minatr/travel-larper/backend/internal/middleware"
	"github.com/Minatr/travel-larper/backend/internal/views"
)

// basePath prefixes every API route so the reverse proxy (Vite in dev) can forward them with a single rule. It matches
// `servers` in openapi.yaml.
const basePath = "/api"

// Chi patterns of the routes that get their own rate limit.
const (
	registerRoute         = basePath + "/auth/register"
	loginRoute            = basePath + "/auth/login"
	twoFactorVerifyRoute  = basePath + "/auth/totp/verify"
	passwordRoute         = basePath + "/account/password"
	accountRoute          = basePath + "/account"
	photoRoute            = basePath + "/account/photo"
	unblockAccountRoute   = basePath + "/admin/users/{id}/unblock"
	approveAccountRoute   = basePath + "/admin/users/{id}/approve"
	countryInfoRoute      = basePath + "/countries/{code}"
	placeSearchRoute      = basePath + "/places/search"
	placeAddressRoute     = basePath + "/places/address"
	placeLinkRoute        = basePath + "/places/google-link"
	placeHoursLookupRoute = basePath + "/places/{id}/hours/lookup"
	placeOsmInfoRoute     = basePath + "/places/osm-info"
)

// publicRoutes are the only routes reachable without a session; every other route requires one. They are the routes
// without `security` in openapi.yaml.
var publicRoutes = []string{
	basePath + "/health",
	registerRoute,
	loginRoute,
	basePath + "/auth/logout",
	// Like the globe: the country fact sheet is the app's shop window. Wikivoyage has no quota and the cache bounds its
	// calls, so no session is needed (CLAUDE.md, Comptes et accès).
	countryInfoRoute,
}

// anyStatusRoutes need a session but accept any account status: the app shows an inactive account why it is blocked,
// and a pending account may delete itself (the service refuses the refused and suspended ones). Every other route with
// a session requires an active account.
var anyStatusRoutes = []string{basePath + "/auth/me", accountRoute}

// adminRoutePrefix is the route of the admin panel and the start of all its other routes: they are all reserved to
// admins.
const adminRoutePrefix = basePath + "/admin"

// Controllers bundles the controllers into a single api.ServerInterface.
type Controllers struct {
	*controllers.HealthController
	*controllers.RegistrationController
	*controllers.SessionController
	*controllers.AccountSettingsController
	*controllers.ProfilePhotoController
	*controllers.CountryController
	*controllers.CountryNoteController
	*controllers.PlaceController
	*controllers.PlaceSearchController
	*controllers.PlaceLinkController
	*controllers.PlaceHoursController
	*controllers.TwoFactorController
	*controllers.AccountAdminController
	*controllers.APIUsageController
	*controllers.OverviewController
}

// Compile-time check: a route of openapi.yaml without a controller method breaks the build instead of failing at
// runtime.
var _ api.ServerInterface = Controllers{}

// Options holds the settings of the middlewares shared by every route.
type Options struct {
	RateLimitPerMinute int
	MaxBodyBytes       int64
	HSTS               bool
	// SecureCookies is false in local dev, which runs over HTTP.
	SecureCookies bool

	RegisterRateLimitPerHour int
	LoginRateLimitPerMinute  int
	// TwoFactorRateLimitPerMinute applies to each route that checks a two-factor code.
	TwoFactorRateLimitPerMinute int
	// CountryInfoRateLimitPerMinute applies to the country fact sheet, which may call Wikivoyage.
	CountryInfoRateLimitPerMinute int
	// PlaceSearchRateLimitPerMinute is per account, for the search for new places, the address, the Google Maps links
	// and the lookups in OpenStreetMap together: each calls Photon, Google or Nominatim.
	PlaceSearchRateLimitPerMinute int
	// PhotoUploadsPerHour is per account, for the uploads and removals of the profile photo together.
	PhotoUploadsPerHour int
}

// Routes builds the HTTP handler that maps every route of openapi.yaml to its controller method.
func Routes(
	handlers Controllers,
	authenticator middleware.Authenticator,
	logger *slog.Logger,
	options Options,
) http.Handler {
	router := chi.NewRouter()
	router.Use(
		chimiddleware.RequestID,
		// TODO(TL-71): behind the production reverse proxy, read the client IP from the header it sets
		// (chimiddleware.ClientIPFromXFF).
		chimiddleware.ClientIPFromRemoteAddr,
		middleware.RequestLogger(logger),
		middleware.Recoverer(logger),
		middleware.SecurityHeaders(options.HSTS),
		middleware.RateLimit(options.RateLimitPerMinute, logger),
		middleware.MaxBodySize(options.MaxBodyBytes, logger),
	)
	router.NotFound(func(w http.ResponseWriter, _ *http.Request) {
		views.WriteError(w, logger, api.ErrorCodeNotFound)
	})
	router.MethodNotAllowed(func(w http.ResponseWriter, _ *http.Request) {
		views.WriteError(w, logger, api.ErrorCodeMethodNotAllowed)
	})
	return api.HandlerWithOptions(handlers, api.ChiServerOptions{
		BaseURL:    basePath,
		BaseRouter: router,
		// Applied in reverse order: the rate limits by IP run first, then the session check, the account status
		// check, the admin check and the rate limits by account.
		Middlewares: []api.MiddlewareFunc{
			middleware.UserRateLimit([]string{photoRoute}, options.PhotoUploadsPerHour, time.Hour, logger),
			middleware.UserRateLimit(
				[]string{placeSearchRoute, placeAddressRoute, placeLinkRoute, placeHoursLookupRoute, placeOsmInfoRoute},
				options.PlaceSearchRateLimitPerMinute,
				time.Minute,
				logger,
			),
			middleware.RequireAdmin(adminRoutePrefix, logger),
			middleware.RequireActiveAccount(publicRoutes, anyStatusRoutes, logger),
			middleware.RequireSession(publicRoutes, authenticator, options.SecureCookies, logger),
			middleware.RouteRateLimit(registerRoute, options.RegisterRateLimitPerHour, time.Hour, logger),
			middleware.RouteRateLimit(loginRoute, options.LoginRateLimitPerMinute, time.Minute, logger),
			// They check a password too.
			middleware.RouteRateLimit(passwordRoute, options.LoginRateLimitPerMinute, time.Minute, logger),
			middleware.RouteRateLimit(accountRoute, options.LoginRateLimitPerMinute, time.Minute, logger),
			middleware.RouteRateLimit(twoFactorVerifyRoute, options.TwoFactorRateLimitPerMinute, time.Minute, logger),
			middleware.RouteRateLimit(unblockAccountRoute, options.TwoFactorRateLimitPerMinute, time.Minute, logger),
			middleware.RouteRateLimit(approveAccountRoute, options.TwoFactorRateLimitPerMinute, time.Minute, logger),
			middleware.RouteRateLimit(countryInfoRoute, options.CountryInfoRateLimitPerMinute, time.Minute, logger),
		},
		ErrorHandlerFunc: invalidParameterHandler(logger),
	})
}

// invalidParameterHandler answers the parameter errors raised by the generated code, keeping their detail in the logs
// only.
func invalidParameterHandler(logger *slog.Logger) func(http.ResponseWriter, *http.Request, error) {
	return func(w http.ResponseWriter, r *http.Request, err error) {
		logger.Info("invalid request parameter", "path", r.URL.Path, "error", err)
		views.WriteError(w, logger, api.ErrorCodeInvalidParameter)
	}
}
