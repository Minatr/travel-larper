package models

import (
	"context"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"
)

// UpdateOwnPlace changes a place of arg.UserID, and returns false when that user has no place arg.ID: someone else's
// place is not found, like an unknown one.
func (q *Queries) UpdateOwnPlace(ctx context.Context, arg UpdatePlaceParams) (UpdatePlaceRow, bool, error) {
	row, err := q.UpdatePlace(ctx, arg)
	if errors.Is(err, pgx.ErrNoRows) {
		return UpdatePlaceRow{}, false, nil
	}
	if err != nil {
		return UpdatePlaceRow{}, false, fmt.Errorf("update place: %w", err)
	}
	return row, true, nil
}
