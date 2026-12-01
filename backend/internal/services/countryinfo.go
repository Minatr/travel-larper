package services

import (
	"context"
	"errors"
	"log/slog"
	"time"

	"github.com/google/uuid"

	"github.com/Minatr/travel-larper/backend/internal/external"
	"github.com/Minatr/travel-larper/backend/internal/models"
)

// Country fact sheet errors.
var (
	ErrCountryNotFound     = errors.New("country not found")
	ErrUnsupportedLanguage = errors.New("unsupported language")
)

// supportedLanguages are the app's languages, which have a Wikivoyage edition. A language goes into a host name: only
// these reach Wikivoyage.
var supportedLanguages = map[string]bool{"en": true, "fr": true}

// CountryCatalog finds the countries of the globe, their facts and Wikivoyage articles.
type CountryCatalog interface {
	Country(code string) (models.Country, bool)
}

// APICallSink keeps a trace of the calls to the external services (APICallRecorder).
type APICallSink interface {
	Record(ctx context.Context, call APICall)
}

// SummarySource gives the summary of a Wikivoyage article.
type SummarySource interface {
	Summary(ctx context.Context, language, title string) (external.Summary, error)
}

// SummaryStatus tells whether a country's summary could be shown.
type SummaryStatus string

// Summary statuses: missing means Wikivoyage has no article in that language; unavailable, that it could not be
// reached and nothing was cached.
const (
	SummaryAvailable   SummaryStatus = "available"
	SummaryMissing     SummaryStatus = "missing"
	SummaryUnavailable SummaryStatus = "unavailable"
)

// CountryInfo is what the fact sheet of a country shows: its currencies (ISO 4217) and languages, always known, and
// its summary, which can be missing.
type CountryInfo struct {
	Code       string
	Currencies []string
	Languages  []CountryLanguage
	Summary    CountrySummary
}

// CountryLanguage is a language spoken in a country: its BCP 47 code and its name in the language asked for.
type CountryLanguage struct {
	Code string
	Name string
}

// CountrySummary is the first paragraph of a country's Wikivoyage article.
type CountrySummary struct {
	Status SummaryStatus
	Text   string
	URL    string
}

// summaryAnswer is a cached Wikivoyage answer: "no article" is an answer too, kept like the others.
type summaryAnswer struct {
	found   bool
	summary external.Summary
}

// CountryInfoService gathers a country's fact sheet: its facts from the versioned list, its summary from Wikivoyage
// through a cache.
type CountryInfoService struct {
	catalog      CountryCatalog
	summaries    SummarySource
	calls        APICallSink
	logger       *slog.Logger
	summaryCache *sourceCache[summaryAnswer]
}

// NewCountryInfoService creates a CountryInfoService. Summaries are fresh for ttl, and still served up to staleTTL
// when Wikivoyage fails; every call to Wikivoyage, and every answer of the cache instead, goes to calls.
func NewCountryInfoService(
	catalog CountryCatalog,
	summaries SummarySource,
	calls APICallSink,
	ttl, staleTTL time.Duration,
	logger *slog.Logger,
) *CountryInfoService {
	return &CountryInfoService{
		catalog:      catalog,
		summaries:    summaries,
		calls:        calls,
		logger:       logger,
		summaryCache: newSourceCache[summaryAnswer](ttl, staleTTL, time.Now),
	}
}

// Find returns the fact sheet of the country `code` (ISO 3166-1 alpha-2, upper case), its summary in `language`.
// Wikivoyage failing leaves the summary unavailable rather than failing the whole sheet. userID is the logged-in user
// who asks, nil for a visitor: the calls to Wikivoyage are counted for them.
func (s *CountryInfoService) Find(ctx context.Context, code, language string, userID *uuid.UUID) (CountryInfo, error) {
	if !supportedLanguages[language] {
		return CountryInfo{}, ErrUnsupportedLanguage
	}
	country, ok := s.catalog.Country(code)
	if !ok {
		return CountryInfo{}, ErrCountryNotFound
	}
	request := summaryRequest{code: code, language: language, title: country.Wikivoyage[language], userID: userID}
	return CountryInfo{
		Code:       code,
		Currencies: country.Currencies,
		Languages:  languagesIn(country.Languages, language),
		Summary:    s.findSummary(ctx, request),
	}, nil
}

// languagesIn names each language in `language`, or in English when the list has no such name.
func languagesIn(languages []models.Language, language string) []CountryLanguage {
	named := make([]CountryLanguage, 0, len(languages))
	for _, spoken := range languages {
		name := spoken.Names[language]
		if name == "" {
			name = spoken.Names["en"]
		}
		named = append(named, CountryLanguage{Code: spoken.Code, Name: name})
	}
	return named
}

// summaryRequest is the summary asked for: a country's article in a language, and who asks.
type summaryRequest struct {
	code, language, title string
	userID                *uuid.UUID
}

func (s *CountryInfoService) findSummary(ctx context.Context, request summaryRequest) CountrySummary {
	code, language := request.code, request.language
	// No article in this language: said as is, without falling back to another language. No call, nothing counted.
	if request.title == "" {
		return CountrySummary{Status: SummaryMissing}
	}
	answer, hit, err := s.summaryCache.get(ctx, language+":"+code, func(ctx context.Context) (summaryAnswer, error) {
		// The time counted includes the wait for a free slot (external.Options.MinInterval).
		start := time.Now()
		summary, err := s.summaries.Summary(ctx, language, request.title)
		if errors.Is(err, external.ErrBusy) {
			// Not called at all: nothing to count.
			s.logger.Warn("country summary skipped: Wikivoyage queue full", "code", code, "language", language)
			return summaryAnswer{}, err
		}
		s.calls.Record(ctx, NewAPICall(APIServiceWikivoyage, request.userID, err, time.Since(start)))
		if errors.Is(err, external.ErrNotFound) {
			return summaryAnswer{found: false}, nil
		}
		if err != nil {
			s.logger.Error("fetch country summary", "code", code, "language", language, "error", err)
			return summaryAnswer{}, err
		}
		return summaryAnswer{found: true, summary: summary}, nil
	})
	if hit {
		s.calls.Record(ctx, NewAPICacheHit(APIServiceWikivoyage, request.userID))
	}
	switch {
	case err != nil:
		return CountrySummary{Status: SummaryUnavailable}
	case !answer.found:
		return CountrySummary{Status: SummaryMissing}
	default:
		return CountrySummary{Status: SummaryAvailable, Text: answer.summary.Text, URL: answer.summary.URL}
	}
}
