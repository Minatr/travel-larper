package router

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"gopkg.in/yaml.v3"

	"github.com/Minatr/travel-larper/backend/internal/api"
	"github.com/Minatr/travel-larper/backend/internal/controllers"
	"github.com/Minatr/travel-larper/backend/internal/external"
	"github.com/Minatr/travel-larper/backend/internal/middleware"
	"github.com/Minatr/travel-larper/backend/internal/services"
)

type healthyChecker struct{}

type rejectingAuthenticator struct{}

func (rejectingAuthenticator) Authenticate(context.Context, string) (services.Session, error) {
	return services.Session{}, services.ErrInvalidSession
}

type pendingAuthenticator struct{}

func (pendingAuthenticator) Authenticate(context.Context, string) (services.Session, error) {
	return services.Session{
		Token:     "token",
		ExpiresAt: time.Now().Add(time.Hour),
		User:      services.SessionUser{ID: uuid.New(), Email: "bob@example.com", Status: services.AccountPending},
	}, nil
}

type rejectingSessionManager struct{}

func (rejectingSessionManager) Login(context.Context, string, string, string) (services.Session, error) {
	return services.Session{}, services.ErrInvalidCredentials
}

func (rejectingSessionManager) Logout(context.Context, string) error {
	return nil
}

type unknownCountries struct{}

func (unknownCountries) Find(context.Context, string, string, *uuid.UUID) (services.CountryInfo, error) {
	return services.CountryInfo{}, services.ErrCountryNotFound
}

type acceptingRegistrar struct{}

func (acceptingRegistrar) Register(context.Context, services.NewAccount) error {
	return nil
}

func (healthyChecker) Check(context.Context) error {
	return nil
}

const contractPath = "../../../api/openapi.yaml"

var testOptions = Options{
	RateLimitPerMinute:            1000,
	MaxBodyBytes:                  1 << 20,
	RegisterRateLimitPerHour:      1000,
	LoginRateLimitPerMinute:       1000,
	TwoFactorRateLimitPerMinute:   1000,
	CountryInfoRateLimitPerMinute: 1000,
	PlaceSearchRateLimitPerMinute: 1000,
	PhotoUploadsPerHour:           1000,
}

func discardLogger() *slog.Logger {
	return slog.New(slog.NewTextHandler(io.Discard, nil))
}

func TestRoutes(t *testing.T) {
	handler := Routes(Controllers{
		HealthController:  controllers.NewHealthController(healthyChecker{}, discardLogger()),
		SessionController: controllers.NewSessionController(rejectingSessionManager{}, false, discardLogger()),
		CountryController: controllers.NewCountryController(unknownCountries{}, discardLogger()),
	}, rejectingAuthenticator{}, discardLogger(), testOptions)

	tests := []struct {
		name          string
		method        string
		path          string
		wantStatus    int
		wantErrorCode api.ErrorCode
	}{
		{
			name:       "health route under the base path",
			method:     http.MethodGet,
			path:       "/api/health",
			wantStatus: http.StatusOK,
		},
		{
			name:          "route outside the base path",
			method:        http.MethodGet,
			path:          "/health",
			wantStatus:    http.StatusNotFound,
			wantErrorCode: api.ErrorCodeNotFound,
		},
		{
			name:          "unknown route",
			method:        http.MethodGet,
			path:          "/api/unknown",
			wantStatus:    http.StatusNotFound,
			wantErrorCode: api.ErrorCodeNotFound,
		},
		{
			name:          "wrong method",
			method:        http.MethodPost,
			path:          "/api/health",
			wantStatus:    http.StatusMethodNotAllowed,
			wantErrorCode: api.ErrorCodeMethodNotAllowed,
		},
		{
			name:          "protected route without a session",
			method:        http.MethodGet,
			path:          "/api/auth/me",
			wantStatus:    http.StatusUnauthorized,
			wantErrorCode: api.ErrorCodeUnauthorized,
		},
		{
			// Reaches the controller, which knows no country: public, no 401.
			name:          "country fact sheet without a session",
			method:        http.MethodGet,
			path:          "/api/countries/ZZ?lang=en",
			wantStatus:    http.StatusNotFound,
			wantErrorCode: api.ErrorCodeNotFound,
		},
		{
			name:          "country note without a session",
			method:        http.MethodGet,
			path:          "/api/countries/FR/notes",
			wantStatus:    http.StatusUnauthorized,
			wantErrorCode: api.ErrorCodeUnauthorized,
		},
		{
			name:          "places without a session",
			method:        http.MethodGet,
			path:          "/api/places?country=FR",
			wantStatus:    http.StatusUnauthorized,
			wantErrorCode: api.ErrorCodeUnauthorized,
		},
		{
			name:          "place hours without a session",
			method:        http.MethodPut,
			path:          "/api/places/" + uuid.NewString() + "/hours",
			wantStatus:    http.StatusUnauthorized,
			wantErrorCode: api.ErrorCodeUnauthorized,
		},
		{
			name:          "place search without a session",
			method:        http.MethodGet,
			path:          "/api/places/search?q=louvre&lat=48.86&lon=2.34&lang=fr",
			wantStatus:    http.StatusUnauthorized,
			wantErrorCode: api.ErrorCodeUnauthorized,
		},
		{
			name:          "place address without a session",
			method:        http.MethodGet,
			path:          "/api/places/address?lat=48.86&lon=2.34&lang=fr",
			wantStatus:    http.StatusUnauthorized,
			wantErrorCode: api.ErrorCodeUnauthorized,
		},
		{
			name:          "Google Maps link without a session",
			method:        http.MethodGet,
			path:          "/api/places/google-link?url=https%3A%2F%2Fmaps.app.goo.gl%2Fx&lang=fr",
			wantStatus:    http.StatusUnauthorized,
			wantErrorCode: api.ErrorCodeUnauthorized,
		},
		{
			name:          "country fact sheet without its language",
			method:        http.MethodGet,
			path:          "/api/countries/FR",
			wantStatus:    http.StatusBadRequest,
			wantErrorCode: api.ErrorCodeInvalidParameter,
		},
		{
			name:       "logout without a session",
			method:     http.MethodPost,
			path:       "/api/auth/logout",
			wantStatus: http.StatusNoContent,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			recorder := httptest.NewRecorder()

			handler.ServeHTTP(recorder, httptest.NewRequest(tt.method, tt.path, nil))

			if recorder.Code != tt.wantStatus {
				t.Fatalf("status = %d, want %d", recorder.Code, tt.wantStatus)
			}
			if recorder.Header().Get("X-Content-Type-Options") != "nosniff" {
				t.Fatal("security headers are missing: middlewares not applied")
			}
			if recorder.Header().Get("X-Ratelimit-Limit") == "" {
				t.Fatal("rate limit headers are missing: middlewares not applied")
			}
			if tt.wantErrorCode != "" {
				assertErrorCode(t, recorder, tt.wantErrorCode)
			}
		})
	}
}

func TestRoutesLimitRegistrationOnly(t *testing.T) {
	options := testOptions
	options.RegisterRateLimitPerHour = 2
	handler := Routes(Controllers{
		HealthController:       controllers.NewHealthController(healthyChecker{}, discardLogger()),
		RegistrationController: controllers.NewRegistrationController(acceptingRegistrar{}, discardLogger()),
	}, rejectingAuthenticator{}, discardLogger(), options)
	send := func(method, path, body string) *httptest.ResponseRecorder {
		recorder := httptest.NewRecorder()
		handler.ServeHTTP(recorder, httptest.NewRequest(method, path, strings.NewReader(body)))
		return recorder
	}
	register := func() *httptest.ResponseRecorder {
		return send(http.MethodPost, "/api/auth/register", `{"email":"bob@example.com","password":"12345678"}`)
	}

	for i := range options.RegisterRateLimitPerHour {
		if recorder := register(); recorder.Code != http.StatusCreated {
			t.Fatalf("registration %d: status = %d, want %d", i+1, recorder.Code, http.StatusCreated)
		}
	}
	recorder := register()
	if recorder.Code != http.StatusTooManyRequests {
		t.Fatalf("registration over the limit: status = %d, want %d", recorder.Code, http.StatusTooManyRequests)
	}
	assertErrorCode(t, recorder, api.ErrorCodeRateLimited)

	if recorder := send(http.MethodGet, "/api/health", ""); recorder.Code != http.StatusOK {
		t.Fatalf("health after the registration limit: status = %d, want %d", recorder.Code, http.StatusOK)
	}
}

func TestRoutesLimitLogin(t *testing.T) {
	options := testOptions
	options.LoginRateLimitPerMinute = 2
	handler := Routes(Controllers{
		SessionController: controllers.NewSessionController(rejectingSessionManager{}, false, discardLogger()),
	}, rejectingAuthenticator{}, discardLogger(), options)
	login := func() *httptest.ResponseRecorder {
		recorder := httptest.NewRecorder()
		handler.ServeHTTP(
			recorder,
			httptest.NewRequest(
				http.MethodPost,
				"/api/auth/login",
				strings.NewReader(`{"email":"bob@example.com","password":"guess"}`),
			),
		)
		return recorder
	}

	for i := range options.LoginRateLimitPerMinute {
		if recorder := login(); recorder.Code != http.StatusUnauthorized {
			t.Fatalf("attempt %d: status = %d, want %d", i+1, recorder.Code, http.StatusUnauthorized)
		}
	}
	recorder := login()
	if recorder.Code != http.StatusTooManyRequests {
		t.Fatalf("attempt over the limit: status = %d, want %d", recorder.Code, http.StatusTooManyRequests)
	}
	assertErrorCode(t, recorder, api.ErrorCodeRateLimited)
}

func TestRoutesLimitTheActionsWithACodeOnly(t *testing.T) {
	options := testOptions
	options.TwoFactorRateLimitPerMinute = 2
	handler := Routes(Controllers{}, rejectingAuthenticator{}, discardLogger(), options)
	account := "/api/admin/users/" + uuid.NewString()
	send := func(method, path, body string) *httptest.ResponseRecorder {
		recorder := httptest.NewRecorder()
		handler.ServeHTTP(recorder, httptest.NewRequest(method, path, strings.NewReader(body)))
		return recorder
	}

	// The other actions on an account share its path but check no code: never limited.
	for i := range options.TwoFactorRateLimitPerMinute + 1 {
		recorder := send(http.MethodPatch, account, `{"status":"suspended"}`)
		if recorder.Code != http.StatusUnauthorized {
			t.Fatalf("status change %d: status = %d, want %d", i+1, recorder.Code, http.StatusUnauthorized)
		}
	}
	for _, action := range []string{"/unblock", "/approve"} {
		for i := range options.TwoFactorRateLimitPerMinute {
			recorder := send(http.MethodPost, account+action, `{"code":"123456"}`)
			if recorder.Code != http.StatusUnauthorized {
				t.Fatalf("%s %d: status = %d, want %d", action, i+1, recorder.Code, http.StatusUnauthorized)
			}
		}
		recorder := send(http.MethodPost, account+action, `{"code":"123456"}`)
		if recorder.Code != http.StatusTooManyRequests {
			t.Fatalf("%s over the limit: status = %d, want %d", action, recorder.Code, http.StatusTooManyRequests)
		}
		assertErrorCode(t, recorder, api.ErrorCodeRateLimited)
	}
}

func TestRoutesLimitCountryInfo(t *testing.T) {
	options := testOptions
	options.CountryInfoRateLimitPerMinute = 2
	handler := Routes(Controllers{
		HealthController:  controllers.NewHealthController(healthyChecker{}, discardLogger()),
		CountryController: controllers.NewCountryController(unknownCountries{}, discardLogger()),
	}, rejectingAuthenticator{}, discardLogger(), options)
	send := func(path string) *httptest.ResponseRecorder {
		recorder := httptest.NewRecorder()
		handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, path, nil))
		return recorder
	}

	for i := range options.CountryInfoRateLimitPerMinute {
		if recorder := send("/api/countries/ZZ?lang=en"); recorder.Code != http.StatusNotFound {
			t.Fatalf("request %d: status = %d, want %d", i+1, recorder.Code, http.StatusNotFound)
		}
	}
	recorder := send("/api/countries/ZZ?lang=en")
	if recorder.Code != http.StatusTooManyRequests {
		t.Fatalf("request over the limit: status = %d, want %d", recorder.Code, http.StatusTooManyRequests)
	}
	assertErrorCode(t, recorder, api.ErrorCodeRateLimited)

	if recorder := send("/api/health"); recorder.Code != http.StatusOK {
		t.Fatalf("health after the country limit: status = %d, want %d", recorder.Code, http.StatusOK)
	}
}

// accountAuthenticator authenticates every request as the same active account.
type accountAuthenticator struct{ id uuid.UUID }

func (a accountAuthenticator) Authenticate(context.Context, string) (services.Session, error) {
	return services.Session{
		Token:     "token",
		ExpiresAt: time.Now().Add(time.Hour),
		User:      services.SessionUser{ID: a.id, Email: "bob@example.com", Status: services.AccountActive},
	}, nil
}

// emptyPlaceFinder finds nothing, without calling anyone.
type emptyPlaceFinder struct{}

func (emptyPlaceFinder) Search(
	context.Context, uuid.UUID, string, external.Position, string,
) ([]services.FoundPlace, error) {
	return nil, nil
}

func (emptyPlaceFinder) Address(context.Context, uuid.UUID, external.Position, string) (services.FoundAddress, error) {
	return services.FoundAddress{}, nil
}

// The search and the address share one limit per account: past it, they answer 429.
func TestRoutesLimitPlaceSearchPerAccount(t *testing.T) {
	options := testOptions
	options.PlaceSearchRateLimitPerMinute = 2
	finder := controllers.NewPlaceSearchController(emptyPlaceFinder{}, discardLogger())
	handler := Routes(
		Controllers{PlaceSearchController: finder}, accountAuthenticator{id: uuid.New()}, discardLogger(), options,
	)
	send := func(path string) *httptest.ResponseRecorder {
		request := httptest.NewRequest(http.MethodGet, path, nil)
		request.Header.Set("Cookie", "session=token")
		recorder := httptest.NewRecorder()
		handler.ServeHTTP(recorder, request)
		return recorder
	}
	search := "/api/places/search?q=louvre&lat=48.86&lon=2.34&lang=fr"
	address := "/api/places/address?lat=48.86&lon=2.34&lang=fr"

	for _, path := range []string{search, address} {
		if recorder := send(path); recorder.Code != http.StatusOK {
			t.Fatalf("%s: status = %d, want %d", path, recorder.Code, http.StatusOK)
		}
	}
	recorder := send(search)
	if recorder.Code != http.StatusTooManyRequests {
		t.Fatalf("search over the limit: status = %d, want %d", recorder.Code, http.StatusTooManyRequests)
	}
	assertErrorCode(t, recorder, api.ErrorCodeRateLimited)
}

type emptyHoursFinder struct{}

func (emptyHoursFinder) Lookup(context.Context, uuid.UUID, uuid.UUID) (services.Place, error) {
	return services.Place{}, nil
}

func (emptyHoursFinder) Info(context.Context, uuid.UUID, services.OSMTarget) (services.OSMInfo, error) {
	return services.OSMInfo{}, nil
}

// The lookups of hours share the search's limit per account: they call an external service too.
func TestRoutesLimitHoursLookupPerAccount(t *testing.T) {
	options := testOptions
	options.PlaceSearchRateLimitPerMinute = 1
	hours := controllers.NewPlaceHoursController(emptyHoursFinder{}, discardLogger())
	handler := Routes(
		Controllers{PlaceHoursController: hours}, accountAuthenticator{id: uuid.New()}, discardLogger(), options,
	)
	path := "/api/places/" + uuid.NewString() + "/hours/lookup"
	send := func() *httptest.ResponseRecorder {
		request := httptest.NewRequest(http.MethodPost, path, nil)
		request.Header.Set("Cookie", "session=token")
		recorder := httptest.NewRecorder()
		handler.ServeHTTP(recorder, request)
		return recorder
	}

	if recorder := send(); recorder.Code != http.StatusOK {
		t.Fatalf("first lookup: status = %d, want %d", recorder.Code, http.StatusOK)
	}
	recorder := send()
	if recorder.Code != http.StatusTooManyRequests {
		t.Fatalf("lookup over the limit: status = %d, want %d", recorder.Code, http.StatusTooManyRequests)
	}
	assertErrorCode(t, recorder, api.ErrorCodeRateLimited)
}

// TestPublicRoutesMatchTheContract keeps publicRoutes and openapi.yaml in
// step: a route is public exactly when the contract declares no `security`.
func TestPublicRoutesMatchTheContract(t *testing.T) {
	wantPublic, _ := contractRoutes(t)

	got := slices.Sorted(slices.Values(publicRoutes))
	if !slices.Equal(got, wantPublic) {
		t.Fatalf("publicRoutes = %v, want the routes without security in openapi.yaml: %v", got, wantPublic)
	}
}

// TestNoAdminRouteIsExempt guards the only ways around RequireAdmin: listing an admin route as public or open to any
// account status.
func TestNoAdminRouteIsExempt(t *testing.T) {
	for _, route := range slices.Concat(publicRoutes, anyStatusRoutes) {
		if middleware.IsAdminRoute(route, adminRoutePrefix) {
			t.Errorf("%s is an admin route: it must need a session and an admin", route)
		}
	}
}

// TestAnyStatusRoutesNeedASession catches a route of anyStatusRoutes that is public or gone from the
// contract.
func TestAnyStatusRoutesNeedASession(t *testing.T) {
	_, withSession := contractRoutes(t)

	for _, route := range anyStatusRoutes {
		if !slices.Contains(withSession, route) {
			t.Errorf("anyStatusRoutes has %s, which is not a route with security in openapi.yaml", route)
		}
	}
}

func TestRoutesLetAnInactiveAccountReadItself(t *testing.T) {
	handler := Routes(Controllers{
		SessionController: controllers.NewSessionController(rejectingSessionManager{}, false, discardLogger()),
	}, pendingAuthenticator{}, discardLogger(), testOptions)
	request := httptest.NewRequest(http.MethodGet, "/api/auth/me", nil)
	request.Header.Set("Cookie", "session=token")
	recorder := httptest.NewRecorder()

	handler.ServeHTTP(recorder, request)

	if recorder.Code != http.StatusOK {
		t.Fatalf("status = %d, want %d", recorder.Code, http.StatusOK)
	}
}

// A pending account reaches neither its notes nor anything else that saves data: RequireActiveAccount answers first.
func TestRoutesRefuseCountryNotesToAPendingAccount(t *testing.T) {
	handler := Routes(Controllers{}, pendingAuthenticator{}, discardLogger(), testOptions)

	for _, method := range []string{http.MethodGet, http.MethodPut} {
		request := httptest.NewRequest(method, "/api/countries/FR/notes", strings.NewReader(`{"note":"Navigo"}`))
		request.Header.Set("Cookie", "session=token")
		recorder := httptest.NewRecorder()

		handler.ServeHTTP(recorder, request)

		if recorder.Code != http.StatusForbidden {
			t.Fatalf("%s: status = %d, want %d", method, recorder.Code, http.StatusForbidden)
		}
		assertErrorCode(t, recorder, api.ErrorCodeAccountPending)
	}
}

// A pending account reaches none of the place routes: RequireActiveAccount answers before the controller.
func TestRoutesRefusePlacesToAPendingAccount(t *testing.T) {
	handler := Routes(Controllers{}, pendingAuthenticator{}, discardLogger(), testOptions)
	placePath := "/api/places/" + uuid.NewString()
	requests := []struct{ method, path, body string }{
		{http.MethodGet, "/api/places?country=FR", ""},
		{http.MethodPost, "/api/places", `{"country":"FR","name":"Fourvière","category":"visit"}`},
		{http.MethodPatch, placePath, `{"visited":true}`},
		{http.MethodDelete, placePath, ""},
		{http.MethodPut, placePath + "/hours", `{"days":[[],[],[],[],[],[],[]]}`},
		{http.MethodDelete, placePath + "/hours", ""},
		{http.MethodPost, placePath + "/hours/lookup", ""},
		{http.MethodGet, "/api/places/osm-info?osmRef=way%2F63178753", ""},
		{http.MethodGet, "/api/places/search?q=louvre&lat=48.86&lon=2.34&lang=fr", ""},
		{http.MethodGet, "/api/places/address?lat=48.86&lon=2.34&lang=fr", ""},
		{http.MethodGet, "/api/places/google-link?url=https%3A%2F%2Fmaps.app.goo.gl%2Fx&lang=fr", ""},
	}

	for _, req := range requests {
		request := httptest.NewRequest(req.method, req.path, strings.NewReader(req.body))
		request.Header.Set("Cookie", "session=token")
		recorder := httptest.NewRecorder()

		handler.ServeHTTP(recorder, request)

		if recorder.Code != http.StatusForbidden {
			t.Fatalf("%s %s: status = %d, want %d", req.method, req.path, recorder.Code, http.StatusForbidden)
		}
		assertErrorCode(t, recorder, api.ErrorCodeAccountPending)
	}
}

// contractRoutes returns the routes of openapi.yaml, sorted, split between those without `security` and those with.
func contractRoutes(t *testing.T) (public, withSession []string) {
	t.Helper()
	raw, err := os.ReadFile(contractPath)
	if err != nil {
		t.Fatalf("read contract: %v", err)
	}
	var contract struct {
		Paths map[string]map[string]struct {
			Security []map[string][]string `yaml:"security"`
		} `yaml:"paths"`
	}
	if err := yaml.Unmarshal(raw, &contract); err != nil {
		t.Fatalf("parse contract: %v", err)
	}

	for path, operations := range contract.Paths {
		isPublic := false
		for _, operation := range operations {
			isPublic = isPublic || len(operation.Security) == 0
		}
		if isPublic {
			public = append(public, basePath+path)
		} else {
			withSession = append(withSession, basePath+path)
		}
	}
	slices.Sort(public)
	slices.Sort(withSession)
	return public, withSession
}

func TestInvalidParameterHandlerHidesTheError(t *testing.T) {
	recorder := httptest.NewRecorder()
	internalDetail := "strconv.ParseInt: parsing \"abc\""

	invalidParameterHandler(
		discardLogger(),
	)(
		recorder,
		httptest.NewRequest(http.MethodGet, "/api/health", nil),
		errors.New(internalDetail),
	)

	if recorder.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want %d", recorder.Code, http.StatusBadRequest)
	}
	if strings.Contains(recorder.Body.String(), internalDetail) {
		t.Fatalf("body leaks the internal error: %s", recorder.Body.String())
	}
	assertErrorCode(t, recorder, api.ErrorCodeInvalidParameter)
}

func assertErrorCode(t *testing.T, recorder *httptest.ResponseRecorder, want api.ErrorCode) {
	t.Helper()
	var body api.Error
	if err := json.NewDecoder(recorder.Body).Decode(&body); err != nil {
		t.Fatalf("decode error body: %v", err)
	}
	if body.Code != want {
		t.Fatalf("error code = %q, want %q", body.Code, want)
	}
}

// userAuthenticator authenticates every request as an active account with this role and two-factor state.
type userAuthenticator struct {
	role      string
	twoFactor string
}

func (a userAuthenticator) Authenticate(context.Context, string) (services.Session, error) {
	return services.Session{
		Token:     "token",
		ExpiresAt: time.Now().Add(time.Hour),
		User: services.SessionUser{
			ID:        uuid.New(),
			Email:     "bob@example.com",
			Status:    services.AccountActive,
			Role:      a.role,
			TwoFactor: a.twoFactor,
		},
	}, nil
}

type emptyAccountManager struct{}

func (emptyAccountManager) List(context.Context, services.AccountFilter, string) (services.AccountPage, error) {
	return services.AccountPage{}, nil
}

func (emptyAccountManager) ChangeStatus(
	context.Context,
	services.SessionUser,
	uuid.UUID,
	string,
) (services.Account, error) {
	return services.Account{}, nil
}

func (emptyAccountManager) Approve(context.Context, services.SessionUser, uuid.UUID, string) (services.Account, error) {
	return services.Account{}, nil
}

func (emptyAccountManager) Unblock(context.Context, services.SessionUser, uuid.UUID, string) (services.Account, error) {
	return services.Account{}, nil
}

// TestAdminRoutesNeedAVerifiedAdmin checks the real admin routes end to end: RequireAdmin is wired in the router.
func TestAdminRoutesNeedAVerifiedAdmin(t *testing.T) {
	tests := []struct {
		name          string
		authenticator middleware.Authenticator
		wantStatus    int
		wantErrorCode api.ErrorCode
	}{
		{
			name:          "user",
			authenticator: userAuthenticator{role: services.RoleUser},
			wantStatus:    http.StatusForbidden,
			wantErrorCode: api.ErrorCodeAdminRequired,
		},
		{
			name:          "admin without a code",
			authenticator: userAuthenticator{role: services.RoleAdmin, twoFactor: services.TwoFactorRequired},
			wantStatus:    http.StatusForbidden,
			wantErrorCode: api.ErrorCodeTwoFactorRequired,
		},
		{
			name:          "inactive account",
			authenticator: pendingAuthenticator{},
			wantStatus:    http.StatusForbidden,
			wantErrorCode: api.ErrorCodeAccountPending,
		},
		{
			name:          "visitor",
			authenticator: rejectingAuthenticator{},
			wantStatus:    http.StatusUnauthorized,
			wantErrorCode: api.ErrorCodeUnauthorized,
		},
		{
			name:          "verified admin",
			authenticator: userAuthenticator{role: services.RoleAdmin, twoFactor: services.TwoFactorVerified},
			wantStatus:    http.StatusOK,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			handler := Routes(Controllers{
				AccountAdminController: controllers.NewAccountAdminController(emptyAccountManager{}, discardLogger()),
			}, tt.authenticator, discardLogger(), testOptions)
			// The list, and approving: an action that gives an access.
			requests := []*http.Request{
				httptest.NewRequest(http.MethodGet, "/api/admin/users", nil),
				httptest.NewRequest(
					http.MethodPost,
					"/api/admin/users/"+uuid.NewString()+"/approve",
					strings.NewReader(`{"code":"123456"}`),
				),
			}
			for _, request := range requests {
				request.Header.Set("Cookie", "session=token")
				recorder := httptest.NewRecorder()

				handler.ServeHTTP(recorder, request)

				if recorder.Code != tt.wantStatus {
					t.Fatalf("%s %s: status = %d, want %d", request.Method, request.URL.Path, recorder.Code,
						tt.wantStatus)
				}
				if tt.wantErrorCode != "" {
					assertErrorCode(t, recorder, tt.wantErrorCode)
				}
			}
		})
	}
}

// fakeAccountSettings answers every password check with err; the language is always saved.
type fakeAccountSettings struct {
	err error
}

func (fakeAccountSettings) SetLanguage(context.Context, uuid.UUID, string) error {
	return nil
}

func (fakeAccountSettings) Rename(_ context.Context, _ uuid.UUID, name string) (string, error) {
	return name, nil
}

func (f fakeAccountSettings) ChangePassword(context.Context, services.SessionUser, string, string) error {
	return f.err
}

func (f fakeAccountSettings) DeleteAccount(context.Context, services.SessionUser, string) error {
	return f.err
}

func accountSettingsController(err error) *controllers.AccountSettingsController {
	return controllers.NewAccountSettingsController(fakeAccountSettings{err: err}, false, discardLogger())
}

// A pending account may delete its sign-up, and change nothing else: RequireActiveAccount answers the other routes.
func TestRoutesLetAPendingAccountDeleteItselfOnly(t *testing.T) {
	handler := Routes(
		Controllers{AccountSettingsController: accountSettingsController(nil)},
		pendingAuthenticator{},
		discardLogger(),
		testOptions,
	)
	requests := []struct {
		method, path, body string
		wantStatus         int
	}{
		{http.MethodDelete, "/api/account", `{"password":"12345678"}`, http.StatusNoContent},
		{http.MethodPatch, "/api/account/preferences", `{"language":"fr"}`, http.StatusForbidden},
		{http.MethodPut, "/api/account/photo", "jpeg", http.StatusForbidden},
		{http.MethodGet, "/api/account/photo/0123456789abcdef0123456789abcdef", "", http.StatusForbidden},
		{
			http.MethodPut,
			"/api/account/password",
			`{"currentPassword":"12345678","newPassword":"87654321"}`,
			http.StatusForbidden,
		},
	}

	for _, req := range requests {
		request := httptest.NewRequest(req.method, req.path, strings.NewReader(req.body))
		request.Header.Set("Cookie", "session=token")
		recorder := httptest.NewRecorder()

		handler.ServeHTTP(recorder, request)

		if recorder.Code != req.wantStatus {
			t.Fatalf("%s %s: status = %d, want %d", req.method, req.path, recorder.Code, req.wantStatus)
		}
		if req.wantStatus == http.StatusForbidden {
			assertErrorCode(t, recorder, api.ErrorCodeAccountPending)
		}
	}
}

// The routes that check a password share the limit by IP of the login.
func TestRoutesLimitPasswordChecks(t *testing.T) {
	options := testOptions
	options.LoginRateLimitPerMinute = 2
	handler := Routes(
		Controllers{AccountSettingsController: accountSettingsController(services.ErrWrongPassword)},
		userAuthenticator{role: services.RoleUser},
		discardLogger(),
		options,
	)
	requests := []struct{ method, path, body string }{
		{http.MethodPut, "/api/account/password", `{"currentPassword":"guess","newPassword":"87654321"}`},
		{http.MethodDelete, "/api/account", `{"password":"guess"}`},
	}

	for _, req := range requests {
		send := func() *httptest.ResponseRecorder {
			request := httptest.NewRequest(req.method, req.path, strings.NewReader(req.body))
			request.Header.Set("Cookie", "session=token")
			recorder := httptest.NewRecorder()
			handler.ServeHTTP(recorder, request)
			return recorder
		}
		for i := range options.LoginRateLimitPerMinute {
			if recorder := send(); recorder.Code != http.StatusBadRequest {
				t.Fatalf("%s attempt %d: status = %d, want %d", req.path, i+1, recorder.Code, http.StatusBadRequest)
			}
		}
		recorder := send()
		if recorder.Code != http.StatusTooManyRequests {
			t.Fatalf("%s over the limit: status = %d, want %d", req.path, recorder.Code, http.StatusTooManyRequests)
		}
		assertErrorCode(t, recorder, api.ErrorCodeRateLimited)
	}
}
