// Command server starts the Travel Larper API.
//
// Startup sequence: read the configuration, open the database pool, apply the pending migrations (the server stops if
// they fail), wire the layers together (service -> controller -> routes), then serve HTTP until the process receives
// Ctrl+C or SIGTERM (sent by `docker compose stop`).
package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Minatr/travel-larper/backend/internal/config"
	"github.com/Minatr/travel-larper/backend/internal/controllers"
	"github.com/Minatr/travel-larper/backend/internal/db"
	"github.com/Minatr/travel-larper/backend/internal/external"
	"github.com/Minatr/travel-larper/backend/internal/models"
	"github.com/Minatr/travel-larper/backend/internal/router"
	"github.com/Minatr/travel-larper/backend/internal/services"
)

func main() {
	// Logs go to stdout so Docker collects them (`docker compose logs`).
	logger := slog.New(slog.NewTextHandler(os.Stdout, nil))
	if err := run(logger); err != nil {
		logger.Error("server stopped", "error", err)
		os.Exit(1)
	}
}

// run starts the server and blocks until it stops. It returns an error instead of exiting so that deferred cleanups
// (closing the pool) still run.
func run(logger *slog.Logger) error {
	// ctx is cancelled on Ctrl+C or SIGTERM, which triggers the shutdown below.
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	cfg, err := config.Load()
	if err != nil {
		return fmt.Errorf("load config: %w", err)
	}

	pool, err := db.Connect(ctx, cfg.DatabaseURL)
	if err != nil {
		return err
	}
	defer pool.Close()

	if err := db.Migrate(ctx, pool, logger); err != nil {
		return fmt.Errorf("migrate database: %w", err)
	}

	apiCallRecorder := services.NewAPICallRecorder(models.New(pool), config.APICallRecordTimeout, logger)
	// The last counted calls may still be writing at shutdown: waited for before the pool closes (deferred earlier).
	defer apiCallRecorder.Wait()
	handler, err := buildHandler(pool, apiCallRecorder, logger, cfg)
	if err != nil {
		return err
	}
	server := &http.Server{
		Addr:              net.JoinHostPort("", cfg.APIPort),
		Handler:           handler,
		ReadHeaderTimeout: cfg.ReadHeaderTimeout,
		WriteTimeout:      cfg.WriteTimeout,
		IdleTimeout:       cfg.IdleTimeout,
	}

	// ListenAndServe blocks, so it runs in its own goroutine while this one waits for either a server failure or a stop
	// signal. The channel is buffered so the goroutine never blocks if nobody reads its error.
	serverErr := make(chan error, 1)
	go func() {
		logger.Info("server listening", "addr", server.Addr)
		serverErr <- server.ListenAndServe()
	}()

	select {
	case err := <-serverErr:
		return fmt.Errorf("listen: %w", err)
	case <-ctx.Done():
	}

	// Graceful shutdown: stop accepting connections and wait for in-flight requests. A fresh context is needed because
	// ctx is already cancelled.
	logger.Info("shutting down")
	shutdownCtx, cancel := context.WithTimeout(context.Background(), cfg.ShutdownTimeout)
	defer cancel()
	if err := server.Shutdown(shutdownCtx); err != nil && !errors.Is(err, http.ErrServerClosed) {
		return fmt.Errorf("shutdown: %w", err)
	}
	return nil
}

// buildHandler wires the application layers together: each service receives its dependencies, each controller its
// service, and the router the controllers. Go has no dependency-injection container
func buildHandler(
	pool *pgxpool.Pool, apiCallRecorder *services.APICallRecorder, logger *slog.Logger, cfg config.Config,
) (http.Handler, error) {
	healthService := services.NewHealthService(pool)
	healthController := controllers.NewHealthController(healthService, logger)

	queries := models.New(pool)
	passwordHasher := services.NewPasswordHasher(cfg.Argon2, cfg.MaxConcurrentPasswordHashes)
	registrationService := services.NewRegistrationService(queries, passwordHasher)
	registrationController := controllers.NewRegistrationController(registrationService, logger)

	loginAttempts := services.NewLoginAttempts(
		cfg.LoginFailuresPerAccountPerHour, config.LoginFailureWindow, cfg.MaxTrackedLoginAccounts,
	)
	sessionService := services.NewSessionService(
		queries, passwordHasher, loginAttempts, cfg.SessionIdleTimeout, cfg.AdminVerificationDuration,
	)
	sessionController := controllers.NewSessionController(sessionService, cfg.Production, logger)
	photoService, err := services.NewR2PhotoService(cfg.R2, queries, apiCallRecorder, logger)
	if err != nil {
		return nil, err
	}
	photoController := controllers.NewProfilePhotoController(photoService, config.PhotoMaxBytes, logger)
	// The same counter as the logins: a wrong password in the settings blocks the logins too, and the other way round.
	accountSettingsService := services.NewAccountSettingsService(
		queries, passwordHasher, passwordHasher, loginAttempts, photoService,
	)
	accountSettingsController := controllers.NewAccountSettingsController(
		accountSettingsService, cfg.Production, logger,
	)

	catalog, err := models.LoadCountryCatalog()
	if err != nil {
		return nil, err
	}
	countryController := buildCountryController(catalog, apiCallRecorder, logger)
	countryNoteService := services.NewCountryNoteService(queries, catalog, config.CountryNoteMaxLength)
	countryNoteController := controllers.NewCountryNoteController(countryNoteService, logger)
	// One finder for the whole app: it keeps its boundaries in memory.
	timeZones := &services.LazyTimeZones{}
	placeService := services.NewPlaceService(queries, catalog, services.PlaceLimits{
		Name:       config.PlaceNameMaxLength,
		Address:    config.PlaceAddressMaxLength,
		City:       config.PlaceCityMaxLength,
		Website:    config.PlaceWebsiteMaxLength,
		Notes:      config.PlaceNotesMaxLength,
		Phone:      config.PlacePhoneMaxLength,
		PriceCents: config.PlacePriceMaxCents,
	}, timeZones)
	placeController := controllers.NewPlaceController(placeService, logger)
	placeSearchController, placeLinkController := buildPlaceSearchControllers(queries, apiCallRecorder, logger)
	placeHoursController := buildPlaceHoursController(queries, timeZones, apiCallRecorder, logger)

	// Counted apart from the failed logins: a wrong code must not block the password, nor the other way round.
	twoFactorAttempts := services.NewLoginAttempts(
		cfg.TwoFactorFailuresPerAccountPerHour, config.TwoFactorFailureWindow, cfg.MaxTrackedLoginAccounts,
	)
	twoFactorService := services.NewTwoFactorService(queries, twoFactorAttempts, config.TwoFactorIssuer)
	twoFactorController := controllers.NewTwoFactorController(twoFactorService, logger)

	accountService := services.NewAccountService(
		queries, twoFactorService, config.AdminAccountsPageSize, config.AdminAccountSearchMaxLength,
	)
	accountAdminController := controllers.NewAccountAdminController(accountService, logger)

	apiUsagePeriods := map[string]services.UsagePeriod{
		services.UsageLastDay:   {Slices: config.APIUsageDaySlices, SliceLength: time.Hour},
		services.UsageLastMonth: {Slices: config.APIUsageMonthSlices, SliceLength: 24 * time.Hour},
	}
	apiUsageService := services.NewAPIUsageService(queries, apiUsagePeriods, time.Now)
	apiUsageController := controllers.NewAPIUsageController(apiUsageService, logger)
	overviewService := services.NewOverviewService(
		queries, apiUsageService, config.AdminFailingServiceFailures, time.Now,
	)
	overviewController := controllers.NewOverviewController(overviewService, logger)

	handlers := router.Controllers{
		HealthController:          healthController,
		RegistrationController:    registrationController,
		SessionController:         sessionController,
		AccountSettingsController: accountSettingsController,
		ProfilePhotoController:    photoController,
		CountryController:         countryController,
		CountryNoteController:     countryNoteController,
		PlaceController:           placeController,
		PlaceSearchController:     placeSearchController,
		PlaceLinkController:       placeLinkController,
		PlaceHoursController:      placeHoursController,
		TwoFactorController:       twoFactorController,
		AccountAdminController:    accountAdminController,
		APIUsageController:        apiUsageController,
		OverviewController:        overviewController,
	}
	return router.Routes(handlers, sessionService, logger, router.Options{
		RateLimitPerMinute:            cfg.RateLimitPerMinute,
		MaxBodyBytes:                  cfg.MaxBodyBytes,
		HSTS:                          cfg.Production,
		SecureCookies:                 cfg.Production,
		RegisterRateLimitPerHour:      cfg.RegisterRateLimitPerHour,
		LoginRateLimitPerMinute:       cfg.LoginRateLimitPerMinute,
		TwoFactorRateLimitPerMinute:   cfg.TwoFactorRateLimitPerMinute,
		CountryInfoRateLimitPerMinute: config.CountryInfoRateLimitPerMinute,
		PlaceSearchRateLimitPerMinute: config.PlaceSearchRateLimitPerMinute,
		PhotoUploadsPerHour:           config.PhotoUploadsPerHour,
	}), nil
}

// buildPlaceSearchControllers wires the search for new places: Photon, its caches and limits, and the count of its
// calls, which the daily limit reads back; and the Google Maps links, completed by that search.
func buildPlaceSearchControllers(
	queries *models.Queries, calls services.APICallSink, logger *slog.Logger,
) (*controllers.PlaceSearchController, *controllers.PlaceLinkController) {
	photon := external.NewPhoton(external.PhotonURL, external.Options{
		Timeout:          config.ExternalRequestTimeout,
		MinInterval:      config.PhotonMinInterval,
		MaxWait:          config.PhotonMaxWait,
		DefaultBackoff:   config.ExternalDefaultBackoff,
		UserAgent:        config.ExternalUserAgent,
		MaxResponseBytes: config.ExternalMaxResponseBytes,
	})
	service := services.NewPlaceSearchService(
		photon,
		calls,
		queries,
		services.PlaceSearchLimits{
			MinQueryLength: config.PlaceSearchMinQueryLength,
			MaxQueryLength: config.PlaceSearchMaxQueryLength,
			MaxResults:     config.PlaceSearchMaxResults,
			Daily: services.DailyLimit{
				Calls:  config.PlaceSearchDailyLimit,
				Window: config.PlaceSearchDailyWindow,
			},
			AreaDecimals:    config.PlaceSearchAreaDecimals,
			AddressDecimals: config.PlaceAddressDecimals,
			HouseRadiusKm:   config.PlaceAddressHouseRadiusKm,
		},
		services.PlaceSearchCaching{
			SearchTTL:  config.PlaceSearchCacheTTL,
			AddressTTL: config.PlaceAddressCacheTTL,
			StaleTTL:   config.PlaceSearchStaleTTL,
			MaxEntries: config.PlaceSearchCacheMaxEntries,
		},
		logger,
	)
	google := external.NewGoogleMaps(external.Options{
		Timeout:          config.ExternalRequestTimeout,
		MinInterval:      config.GoogleMapsMinInterval,
		MaxWait:          config.GoogleMapsMaxWait,
		DefaultBackoff:   config.ExternalDefaultBackoff,
		UserAgent:        config.ExternalUserAgent,
		MaxResponseBytes: config.ExternalMaxResponseBytes,
	})
	links := services.NewPlaceLinkService(google, service, calls, queries, services.PlaceLinkSettings{
		MaxLength:         config.GoogleLinkMaxLength,
		MatchRadiusMeters: config.GoogleLinkMatchRadiusMeters,
		CacheTTL:          config.GoogleLinkCacheTTL,
		CacheMaxEntries:   config.GoogleLinkCacheMaxEntries,
		Daily: services.DailyLimit{
			Calls:  config.GoogleLinkDailyLimit,
			Window: config.GoogleLinkDailyWindow,
		},
	}, logger)
	return controllers.NewPlaceSearchController(service, logger), controllers.NewPlaceLinkController(links, logger)
}

// buildPlaceHoursController wires what is read of places in OpenStreetMap: Nominatim, the count and the cache of its
// calls.
func buildPlaceHoursController(
	queries *models.Queries, timeZones services.TimeZoneFinder, calls services.APICallSink, logger *slog.Logger,
) *controllers.PlaceHoursController {
	nominatim := external.NewNominatim(external.NominatimURL, external.Options{
		Timeout:          config.ExternalRequestTimeout,
		MinInterval:      config.NominatimMinInterval,
		MaxWait:          config.NominatimMaxWait,
		DefaultBackoff:   config.ExternalDefaultBackoff,
		UserAgent:        config.ExternalUserAgent,
		MaxResponseBytes: config.ExternalMaxResponseBytes,
	})
	service := services.NewPlaceHoursService(nominatim, queries, timeZones, calls, queries, services.PlaceHoursSettings{
		MatchRadiusMeters: config.PlaceHoursMatchRadiusMeters,
		KeyDecimals:       config.PlaceHoursKeyDecimals,
		CacheTTL:          config.PlaceHoursCacheTTL,
		StaleTTL:          config.PlaceHoursStaleTTL,
		CacheMaxEntries:   config.PlaceHoursCacheMaxEntries,
		Daily: services.DailyLimit{
			Calls:  config.PlaceHoursDailyLimit,
			Window: config.PlaceHoursDailyWindow,
		},
		WebsiteMaxLength: config.PlaceWebsiteMaxLength,
		NameMaxLength:    config.PlaceNameMaxLength,
		PhoneMaxLength:   config.PlacePhoneMaxLength,
	}, logger)
	return controllers.NewPlaceHoursController(service, logger)
}

// buildCountryController wires the country fact sheet: its list of countries, Wikivoyage, and the count of its calls.
func buildCountryController(
	catalog *models.CountryCatalog, calls services.APICallSink, logger *slog.Logger,
) *controllers.CountryController {
	options := external.Options{
		Timeout:          config.ExternalRequestTimeout,
		MinInterval:      config.ExternalMinInterval,
		MaxWait:          config.ExternalMaxWait,
		DefaultBackoff:   config.ExternalDefaultBackoff,
		UserAgent:        config.ExternalUserAgent,
		MaxResponseBytes: config.ExternalMaxResponseBytes,
	}
	countryInfoService := services.NewCountryInfoService(
		catalog,
		external.NewWikivoyage(external.WikivoyageURL, options),
		calls,
		config.CountryInfoCacheTTL,
		config.CountryInfoStaleTTL,
		logger,
	)
	return controllers.NewCountryController(countryInfoService, logger)
}
