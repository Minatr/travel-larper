package services

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"slices"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Minatr/travel-larper/backend/internal/external"
	"github.com/Minatr/travel-larper/backend/internal/models"
)

type fakeCatalog map[string]models.Country

func (c fakeCatalog) Country(code string) (models.Country, bool) {
	country, ok := c[code]
	return country, ok
}

// fakeSummaries answers err if set, summary otherwise, and counts the calls. With hold set, the article titled
// holdTitle answers only once hold is closed.
type fakeSummaries struct {
	mu          sync.Mutex
	calls       int
	summary     external.Summary
	err         error
	gotTitle    string
	gotLanguage string
	hold        chan struct{}
	holdTitle   string
}

func (f *fakeSummaries) Summary(_ context.Context, language, title string) (external.Summary, error) {
	f.mu.Lock()
	f.calls++
	f.gotLanguage, f.gotTitle = language, title
	hold := f.hold
	f.mu.Unlock()
	if hold != nil && title == f.holdTitle {
		<-hold
	}
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.summary, f.err
}

func (f *fakeSummaries) callCount() int {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.calls
}

var (
	testCatalog = fakeCatalog{
		"FR": {
			Currencies: []string{"EUR"},
			Languages:  []models.Language{{Code: "fr", Names: map[string]string{"en": "French", "fr": "français"}}},
			Wikivoyage: map[string]string{"en": "France", "fr": "France"},
		},
		"TV": {
			Currencies: []string{"AUD", "TVD"},
			Languages:  []models.Language{{Code: "tvl", Names: map[string]string{"en": "Tuvaluan"}}},
			Wikivoyage: map[string]string{"en": "Tuvalu", "fr": ""},
		},
	}
	franceSummary = external.Summary{Text: "La France…", URL: "https://fr.wikivoyage.org/wiki/France"}
	testStart     = time.Date(2026, 11, 25, 12, 0, 0, 0, time.UTC)
)

const (
	testTTL      = 7 * 24 * time.Hour
	testStaleTTL = 30 * 24 * time.Hour
)

// fakeAPICalls keeps the calls recorded, in order.
type fakeAPICalls struct {
	mu    sync.Mutex
	calls []APICall
}

func (f *fakeAPICalls) Record(_ context.Context, call APICall) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.calls = append(f.calls, call)
}

func (f *fakeAPICalls) outcomes() []APICallOutcome {
	f.mu.Lock()
	defer f.mu.Unlock()
	outcomes := make([]APICallOutcome, 0, len(f.calls))
	for _, call := range f.calls {
		outcomes = append(outcomes, call.Outcome)
	}
	return outcomes
}

// newTestCountryInfoService returns the service and a function that moves its clock.
func newTestCountryInfoService(summaries SummarySource) (*CountryInfoService, func(time.Duration)) {
	return newCountedCountryInfoService(summaries, &fakeAPICalls{})
}

// newCountedCountryInfoService is newTestCountryInfoService recording its calls in calls.
func newCountedCountryInfoService(
	summaries SummarySource,
	calls APICallSink,
) (*CountryInfoService, func(time.Duration)) {
	service := NewCountryInfoService(
		testCatalog, summaries, calls, testTTL, testStaleTTL, slog.New(slog.NewTextHandler(io.Discard, nil)),
	)
	now := testStart
	service.summaryCache.now = func() time.Time { return now }
	return service, func(elapsed time.Duration) { now = now.Add(elapsed) }
}

func findFrance(t *testing.T, service *CountryInfoService) CountryInfo {
	t.Helper()
	info, err := service.Find(context.Background(), "FR", "fr", nil)
	if err != nil {
		t.Fatalf("Find() error = %v", err)
	}
	return info
}

func TestCountryInfoServiceFind(t *testing.T) {
	summaries := &fakeSummaries{summary: franceSummary}
	service, _ := newTestCountryInfoService(summaries)

	info := findFrance(t, service)

	if info.Code != "FR" || info.Currencies[0] != "EUR" || info.Languages[0] != (CountryLanguage{"fr", "français"}) {
		t.Errorf("info = %+v, want FR, EUR and français", info)
	}
	wantSummary := CountrySummary{Status: SummaryAvailable, Text: franceSummary.Text, URL: franceSummary.URL}
	if info.Summary != wantSummary {
		t.Errorf("summary = %+v, want %+v", info.Summary, wantSummary)
	}
	if summaries.gotLanguage != "fr" || summaries.gotTitle != "France" {
		t.Errorf("asked Wikivoyage for %q in %q, want France in fr", summaries.gotTitle, summaries.gotLanguage)
	}
}

func TestCountryInfoServiceRefusesUnknownInput(t *testing.T) {
	tests := []struct {
		name     string
		code     string
		language string
		wantErr  error
	}{
		{name: "code outside the globe", code: "ZZ", language: "en", wantErr: ErrCountryNotFound},
		{name: "language without Wikivoyage edition", code: "FR", language: "de", wantErr: ErrUnsupportedLanguage},
		{
			name:     "language that would change the host name",
			code:     "FR",
			language: "evil.com/",
			wantErr:  ErrUnsupportedLanguage,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			summaries := &fakeSummaries{}
			service, _ := newTestCountryInfoService(summaries)

			_, err := service.Find(context.Background(), tt.code, tt.language, nil)

			if !errors.Is(err, tt.wantErr) {
				t.Fatalf("Find() error = %v, want %v", err, tt.wantErr)
			}
			if summaries.calls != 0 {
				t.Fatal("Wikivoyage was called")
			}
		})
	}
}

func TestCountryInfoServiceWithoutArticleInTheLanguage(t *testing.T) {
	summaries := &fakeSummaries{summary: franceSummary}
	service, _ := newTestCountryInfoService(summaries)

	info, err := service.Find(context.Background(), "TV", "fr", nil)

	if err != nil {
		t.Fatalf("Find() error = %v", err)
	}
	// A language without French name keeps its English one.
	if info.Languages[0].Name != "Tuvaluan" {
		t.Errorf("language = %+v, want its English name", info.Languages[0])
	}
	// Missing, not the English article instead; the facts are still there.
	if info.Summary.Status != SummaryMissing || summaries.calls != 0 || len(info.Currencies) != 2 {
		t.Fatalf("info = %+v after %d calls, want facts and a missing summary, Wikivoyage left alone", info,
			summaries.calls)
	}
}

func TestCountryInfoServiceCachesSummaries(t *testing.T) {
	summaries := &fakeSummaries{summary: franceSummary}
	service, advance := newTestCountryInfoService(summaries)

	findFrance(t, service)
	advance(testTTL - time.Minute)
	findFrance(t, service)
	if summaries.calls != 1 {
		t.Fatalf("calls = %d within the cache time, want 1", summaries.calls)
	}

	advance(2 * time.Minute)
	findFrance(t, service)
	if summaries.calls != 2 {
		t.Fatalf("calls = %d once expired, want 2", summaries.calls)
	}
}

func TestCountryInfoServiceServesStaleSummariesWhenWikivoyageFails(t *testing.T) {
	summaries := &fakeSummaries{summary: franceSummary}
	service, advance := newTestCountryInfoService(summaries)
	findFrance(t, service)

	summaries.err = errors.New("connection reset")
	advance(testTTL + time.Hour)
	if info := findFrance(t, service); info.Summary.Status != SummaryAvailable {
		t.Fatalf("summary = %+v, want the expired one", info.Summary)
	}

	advance(testStaleTTL)
	info := findFrance(t, service)
	if info.Summary.Status != SummaryUnavailable || info.Currencies[0] != "EUR" {
		t.Fatalf("info = %+v, want an unavailable summary, the facts still there", info)
	}
}

func TestCountryInfoServiceWaitsAfterRateLimit(t *testing.T) {
	summaries := &fakeSummaries{err: &external.RateLimitedError{RetryAfter: time.Minute}}
	service, advance := newTestCountryInfoService(summaries)

	if info := findFrance(t, service); info.Summary.Status != SummaryUnavailable {
		t.Fatalf("summary = %+v after a 429, want unavailable", info.Summary)
	}
	findFrance(t, service)
	if summaries.calls != 1 {
		t.Fatalf("calls = %d during Retry-After, want 1", summaries.calls)
	}

	advance(2 * time.Minute)
	findFrance(t, service)
	if summaries.calls != 2 {
		t.Fatalf("calls = %d after Retry-After, want 2", summaries.calls)
	}
}

func TestCountryInfoServiceKeepsNoArticleAnswers(t *testing.T) {
	summaries := &fakeSummaries{err: external.ErrNotFound}
	service, _ := newTestCountryInfoService(summaries)

	for range 2 {
		if info := findFrance(t, service); info.Summary.Status != SummaryMissing {
			t.Fatalf("summary = %+v, want missing", info.Summary)
		}
	}
	if summaries.calls != 1 {
		t.Fatalf("calls = %d, want 1: \"no article\" is cached too", summaries.calls)
	}
}

// A slow summary of France must hold neither the other countries nor a visitor who leaves.
func TestCountryInfoServiceDoesNotWaitForASlowSummary(t *testing.T) {
	summaries := &fakeSummaries{summary: franceSummary, hold: make(chan struct{}), holdTitle: "France"}
	service, _ := newTestCountryInfoService(summaries)

	gaveUp, cancel := context.WithCancel(context.Background())
	cancel()
	info, err := service.Find(gaveUp, "FR", "fr", nil)
	if err != nil || info.Summary.Status != SummaryUnavailable || info.Currencies[0] != "EUR" {
		t.Fatalf("Find() = %+v, %v; want the facts at once, the summary unavailable", info, err)
	}

	other := make(chan CountryInfo, 1)
	go func() {
		info, _ := service.Find(context.Background(), "TV", "en", nil)
		other <- info
	}()
	select {
	case info := <-other:
		if info.Summary.Status != SummaryAvailable {
			t.Fatalf("Tuvalu summary = %+v, want available", info.Summary)
		}
	case <-time.After(time.Second):
		t.Fatal("Tuvalu waited for the slow summary of France")
	}

	// The fetch went on without the visitor: once it answers, France is served from the cache.
	close(summaries.hold)
	deadline := time.Now().Add(time.Second)
	for findFrance(t, service).Summary.Status != SummaryAvailable {
		if time.Now().After(deadline) {
			t.Fatal("the summary of France never reached the cache")
		}
		time.Sleep(10 * time.Millisecond)
	}
	if calls := summaries.callCount(); calls != 2 {
		t.Fatalf("calls = %d, want 2: one for France, one for Tuvalu", calls)
	}
}

func TestCountryInfoServiceSharesOneFetchBetweenSimultaneousRequests(t *testing.T) {
	summaries := &fakeSummaries{summary: franceSummary, hold: make(chan struct{}), holdTitle: "France"}
	service, _ := newTestCountryInfoService(summaries)

	const requests = 5
	results := make(chan CountryInfo, requests)
	for range requests {
		go func() {
			info, _ := service.Find(context.Background(), "FR", "fr", nil)
			results <- info
		}()
	}
	for summaries.callCount() == 0 {
		time.Sleep(time.Millisecond)
	}
	close(summaries.hold)
	for range requests {
		if info := <-results; info.Summary.Status != SummaryAvailable {
			t.Fatalf("summary = %+v, want available", info.Summary)
		}
	}
	if calls := summaries.callCount(); calls != 1 {
		t.Fatalf("calls = %d for %d simultaneous requests, want 1", calls, requests)
	}
}

func TestCountryInfoServiceGivesUpWhenWikivoyageIsBusy(t *testing.T) {
	summaries := &fakeSummaries{err: external.ErrBusy}
	service, _ := newTestCountryInfoService(summaries)

	if info := findFrance(t, service); info.Summary.Status != SummaryUnavailable {
		t.Fatalf("summary = %+v, want unavailable", info.Summary)
	}
	summaries.mu.Lock()
	summaries.err = nil
	summaries.summary = franceSummary
	summaries.mu.Unlock()
	if info := findFrance(t, service); info.Summary.Status != SummaryAvailable {
		t.Fatalf("summary = %+v once Wikivoyage is free, want available: a busy answer is not cached", info.Summary)
	}
}

func TestCountryInfoServiceCountsItsCalls(t *testing.T) {
	bob := uuid.New()
	summaries := &fakeSummaries{summary: franceSummary}
	calls := &fakeAPICalls{}
	service, advance := newCountedCountryInfoService(summaries, calls)

	// A call, then the cache, then a call again once expired.
	for range 2 {
		if _, err := service.Find(context.Background(), "FR", "fr", &bob); err != nil {
			t.Fatalf("Find() error = %v", err)
		}
	}
	advance(testTTL + time.Minute)
	findFrance(t, service)

	want := []APICallOutcome{APICallOK, APICallCacheHit, APICallOK}
	if got := calls.outcomes(); !slices.Equal(got, want) {
		t.Fatalf("outcomes = %v, want %v", got, want)
	}
	first, second, third := calls.calls[0], calls.calls[1], calls.calls[2]
	if first.Service != APIServiceWikivoyage || first.UserID == nil || *first.UserID != bob || first.Duration == nil {
		t.Errorf("first call = %+v, want Wikivoyage, Bob and a duration", first)
	}
	if second.UserID == nil || *second.UserID != bob || second.Duration != nil {
		t.Errorf("cache hit = %+v, want Bob and no duration", second)
	}
	if third.UserID != nil {
		t.Errorf("visitor's call = %+v, want no user", third)
	}
}

func TestCountryInfoServiceCountsNothingWithoutACall(t *testing.T) {
	tests := []struct {
		name string
		err  error
		find func(service *CountryInfoService)
	}{
		{
			name: "no article in this language",
			find: func(service *CountryInfoService) { _, _ = service.Find(context.Background(), "TV", "fr", nil) },
		},
		{
			name: "queue full",
			err:  external.ErrBusy,
			find: func(service *CountryInfoService) { _, _ = service.Find(context.Background(), "FR", "fr", nil) },
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			calls := &fakeAPICalls{}
			service, _ := newCountedCountryInfoService(&fakeSummaries{err: tt.err}, calls)

			tt.find(service)

			if got := calls.outcomes(); len(got) != 0 {
				t.Fatalf("outcomes = %v, want none: no call was made", got)
			}
		})
	}
}

func TestCountryInfoServiceCountsTheRateLimitThenNothingDuringThePause(t *testing.T) {
	calls := &fakeAPICalls{}
	rateLimited := &external.RateLimitedError{RetryAfter: time.Minute}
	summaries := &fakeSummaries{err: &external.StatusError{Status: http.StatusTooManyRequests, Err: rateLimited}}
	service, _ := newCountedCountryInfoService(summaries, calls)

	findFrance(t, service)
	findFrance(t, service)

	if got := calls.outcomes(); !slices.Equal(got, []APICallOutcome{APICallRateLimited}) {
		t.Fatalf("outcomes = %v, want one rate_limited, then nothing while paused", got)
	}
	if calls.calls[0].HTTPStatus != http.StatusTooManyRequests || calls.calls[0].ErrorKind != APICallTooManyRequests {
		t.Fatalf("call = %+v, want HTTP 429 and rate_limited", calls.calls[0])
	}
}

// A request that joins a call already under way costs no call: counted as served by the cache.
func TestCountryInfoServiceCountsAJoinedCallAsACacheHit(t *testing.T) {
	calls := &fakeAPICalls{}
	summaries := &fakeSummaries{summary: franceSummary, hold: make(chan struct{}), holdTitle: "France"}
	service, _ := newCountedCountryInfoService(summaries, calls)

	results := make(chan CountryInfo, 2)
	for range 2 {
		go func() {
			info, _ := service.Find(context.Background(), "FR", "fr", nil)
			results <- info
		}()
	}
	for summaries.callCount() == 0 {
		time.Sleep(time.Millisecond)
	}
	// Both requests are in: the second one waits on the first one's call.
	time.Sleep(20 * time.Millisecond)
	close(summaries.hold)
	<-results
	<-results

	got := calls.outcomes()
	slices.Sort(got)
	if want := []APICallOutcome{APICallCacheHit, APICallOK}; !slices.Equal(got, want) {
		t.Fatalf("outcomes = %v, want one call and one cache hit", got)
	}
}

// failingAPICallStore refuses every row, like a database down.
type failingAPICallStore struct{}

func (failingAPICallStore) CreateAPICall(context.Context, models.CreateAPICallParams) error {
	return errors.New("connection refused")
}

func TestCountryInfoServiceShowsTheSheetWhenCountingFails(t *testing.T) {
	recorder := NewAPICallRecorder(failingAPICallStore{}, time.Second, slog.New(slog.NewTextHandler(io.Discard, nil)))
	t.Cleanup(recorder.Wait)
	service, _ := newCountedCountryInfoService(&fakeSummaries{summary: franceSummary}, recorder)

	if info := findFrance(t, service); info.Summary.Status != SummaryAvailable {
		t.Fatalf("summary = %+v, want available: counting must not break the sheet", info.Summary)
	}
}
