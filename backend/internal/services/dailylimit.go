package services

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"

	"github.com/Minatr/travel-larper/backend/internal/models"
)

// ErrDailyLimit is an account that used up its calls to an external service over the last 24 hours.
var ErrDailyLimit = errors.New("daily limit reached")

// DailyLimit caps the calls of one account to one external service over a sliding Window (24 hours: no time zone
// involved). The same rule for every service that has one; the answers of a cache do not count.
type DailyLimit struct {
	Calls  int
	Window time.Duration
}

// APICallCounter counts the calls an account made to a service, for its daily limit.
type APICallCounter interface {
	CountUserAPICallsSince(ctx context.Context, arg models.CountUserAPICallsSinceParams) (int64, error)
}

// dailyLimiter applies the DailyLimit of one service.
type dailyLimiter struct {
	counter APICallCounter
	service APIService
	limit   DailyLimit
	now     func() time.Time
}

func newDailyLimiter(counter APICallCounter, service APIService, limit DailyLimit) dailyLimiter {
	return dailyLimiter{counter: counter, service: service, limit: limit, now: time.Now}
}

// check refuses a call past the account's limit with ErrDailyLimit. Counted in the database, which keeps every call:
// the rows of the last calls may still be on their way (APICallRecorder), a few calls over at most.
func (d dailyLimiter) check(ctx context.Context, userID uuid.UUID) error {
	count, err := d.counter.CountUserAPICallsSince(ctx, models.CountUserAPICallsSinceParams{
		UserID:  &userID,
		Service: string(d.service),
		Since:   d.now().Add(-d.limit.Window),
	})
	if err != nil {
		return fmt.Errorf("count %s calls: %w", d.service, err)
	}
	if count >= int64(d.limit.Calls) {
		return ErrDailyLimit
	}
	return nil
}
