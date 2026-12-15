package models

import (
	"context"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"
)

// FindLastAPIError returns the last failure of a service in the period, and false when it had none.
func (q *Queries) FindLastAPIError(ctx context.Context, arg GetLastAPIErrorParams) (GetLastAPIErrorRow, bool, error) {
	failure, err := q.GetLastAPIError(ctx, arg)
	if errors.Is(err, pgx.ErrNoRows) {
		return GetLastAPIErrorRow{}, false, nil
	}
	if err != nil {
		return GetLastAPIErrorRow{}, false, fmt.Errorf("find last api error: %w", err)
	}
	return failure, true, nil
}
