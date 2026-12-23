// Package config reads the application settings from environment variables.
package config

import (
	"errors"
	"fmt"
	"os"
	"strconv"
	"time"
)

const (
	defaultAPIPort            = "8080"
	defaultRateLimitPerMinute = 100
	defaultMaxBodyBytes       = 1 << 20
	productionEnvironment     = "production"

	readHeaderTimeout = 5 * time.Second
	writeTimeout      = 15 * time.Second
	idleTimeout       = 60 * time.Second
	shutdownTimeout   = 10 * time.Second
)

// ErrMissingDatabaseURL is returned when DATABASE_URL is not set.
var ErrMissingDatabaseURL = errors.New("DATABASE_URL is not set")

// Config holds the settings the server needs to start.
type Config struct {
	DatabaseURL        string
	APIPort            string
	Production         bool
	RateLimitPerMinute int
	MaxBodyBytes       int64
	// RegisterRateLimitPerHour is stricter than RateLimitPerMinute because each registration runs an expensive argon2id
	// hash.
	RegisterRateLimitPerHour int
	// LoginRateLimitPerMinute to slow down attacks
	LoginRateLimitPerMinute int
	// LoginFailuresPerAccountPerHour blocks an account, whatever the IP, after
	// that many failed logins within LoginFailureWindow.
	LoginFailuresPerAccountPerHour int
	MaxTrackedLoginAccounts        int
	SessionIdleTimeout             time.Duration
	// AdminVerificationDuration is how long the admin routes stay open after a two-factor code, whatever the activity.
	AdminVerificationDuration          time.Duration
	TwoFactorRateLimitPerMinute        int
	TwoFactorFailuresPerAccountPerHour int
	Argon2                             Argon2Params
	// MaxConcurrentPasswordHashes caps the argon2id hashes running at once.
	MaxConcurrentPasswordHashes int
	ReadHeaderTimeout           time.Duration
	WriteTimeout                time.Duration
	IdleTimeout                 time.Duration
	ShutdownTimeout             time.Duration
	// R2 holds the credentials of the photos' bucket; R2.Configured is false without them.
	R2 R2Settings
}

// Load reads the configuration from the environment.
func Load() (Config, error) {
	databaseURL := os.Getenv("DATABASE_URL")
	if databaseURL == "" {
		return Config{}, ErrMissingDatabaseURL
	}

	apiPort := os.Getenv("API_PORT")
	if apiPort == "" {
		apiPort = defaultAPIPort
	}

	rateLimit, err := positiveInt("RATE_LIMIT_PER_MINUTE", defaultRateLimitPerMinute)
	if err != nil {
		return Config{}, err
	}
	maxBodyBytes, err := positiveInt("MAX_BODY_BYTES", defaultMaxBodyBytes)
	if err != nil {
		return Config{}, err
	}
	registerRateLimit, err := positiveInt("REGISTER_RATE_LIMIT_PER_HOUR", defaultRegisterRateLimitPerHour)
	if err != nil {
		return Config{}, err
	}
	loginRateLimit, err := positiveInt("LOGIN_RATE_LIMIT_PER_MINUTE", defaultLoginRateLimitPerMinute)
	if err != nil {
		return Config{}, err
	}
	loginFailuresPerAccount, err := positiveInt(
		"LOGIN_FAILURES_PER_ACCOUNT_PER_HOUR",
		defaultLoginFailuresPerAccountPerHour,
	)
	if err != nil {
		return Config{}, err
	}
	sessionIdleTimeoutHours, err := positiveInt("SESSION_IDLE_TIMEOUT_HOURS", defaultSessionIdleTimeoutHours)
	if err != nil {
		return Config{}, err
	}
	adminVerificationMinutes, err := positiveInt("ADMIN_VERIFICATION_MINUTES", defaultAdminVerificationMinutes)
	if err != nil {
		return Config{}, err
	}
	production, err := isProduction()
	if err != nil {
		return Config{}, err
	}

	return Config{
		DatabaseURL:                        databaseURL,
		APIPort:                            apiPort,
		Production:                         production,
		RateLimitPerMinute:                 rateLimit,
		MaxBodyBytes:                       int64(maxBodyBytes),
		RegisterRateLimitPerHour:           registerRateLimit,
		LoginRateLimitPerMinute:            loginRateLimit,
		LoginFailuresPerAccountPerHour:     loginFailuresPerAccount,
		MaxTrackedLoginAccounts:            maxTrackedLoginAccounts,
		SessionIdleTimeout:                 time.Duration(sessionIdleTimeoutHours) * time.Hour,
		AdminVerificationDuration:          time.Duration(adminVerificationMinutes) * time.Minute,
		TwoFactorRateLimitPerMinute:        twoFactorRateLimitPerMinute,
		TwoFactorFailuresPerAccountPerHour: twoFactorFailuresPerAccountPerHour,
		Argon2:                             defaultArgon2Params(),
		MaxConcurrentPasswordHashes:        maxConcurrentPasswordHashes,
		ReadHeaderTimeout:                  readHeaderTimeout,
		WriteTimeout:                       writeTimeout,
		IdleTimeout:                        idleTimeout,
		ShutdownTimeout:                    shutdownTimeout,
		R2:                                 loadR2Settings(),
	}, nil
}

func positiveInt(name string, defaultValue int) (int, error) {
	raw := os.Getenv(name)
	if raw == "" {
		return defaultValue, nil
	}
	value, err := strconv.Atoi(raw)
	if err != nil || value <= 0 {
		return 0, fmt.Errorf("%s must be a positive integer, got %q", name, raw)
	}
	return value, nil
}

func isProduction() (bool, error) {
	switch value := os.Getenv("APP_ENV"); value {
	case "":
		return false, nil
	case productionEnvironment:
		return true, nil
	default:
		return false, fmt.Errorf("APP_ENV must be empty or %q, got %q", productionEnvironment, value)
	}
}
