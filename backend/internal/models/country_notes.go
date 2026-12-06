package models

import (
	"context"
	"errors"
	"fmt"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// FindCountryNote returns the note of a user on a country, and false when there is none.
func (q *Queries) FindCountryNote(
	ctx context.Context,
	userID uuid.UUID,
	countryCode string,
) (GetCountryNoteRow, bool, error) {
	row, err := q.GetCountryNote(ctx, GetCountryNoteParams{UserID: userID, CountryCode: countryCode})
	if errors.Is(err, pgx.ErrNoRows) {
		return GetCountryNoteRow{}, false, nil
	}
	if err != nil {
		return GetCountryNoteRow{}, false, fmt.Errorf("find country note: %w", err)
	}
	return row, true, nil
}
