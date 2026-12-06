package controllers

import (
	"context"
	"errors"
	"log/slog"
	"net/http"

	"github.com/google/uuid"

	"github.com/Minatr/travel-larper/backend/internal/api"
	"github.com/Minatr/travel-larper/backend/internal/middleware"
	"github.com/Minatr/travel-larper/backend/internal/services"
	"github.com/Minatr/travel-larper/backend/internal/views"
)

// CountryNoteKeeper reads and saves the users' notes on countries.
type CountryNoteKeeper interface {
	Find(ctx context.Context, userID uuid.UUID, code string) (services.CountryNote, error)
	Save(ctx context.Context, userID uuid.UUID, code, text string) (services.CountryNote, error)
}

// CountryNoteController serves the notes of the session user on the countries. RequireSession and
// RequireActiveAccount guard its routes.
type CountryNoteController struct {
	notes  CountryNoteKeeper
	logger *slog.Logger
}

// NewCountryNoteController creates a CountryNoteController.
func NewCountryNoteController(notes CountryNoteKeeper, logger *slog.Logger) *CountryNoteController {
	return &CountryNoteController{notes: notes, logger: logger}
}

// GetCountryNote answers the note of the session user on a country, empty when there is none.
func (c *CountryNoteController) GetCountryNote(w http.ResponseWriter, r *http.Request, code string) {
	user, ok := c.sessionUser(w, r)
	if !ok {
		return
	}
	note, err := c.notes.Find(r.Context(), user.ID, code)
	if err != nil {
		c.writeError(w, "find country note", code, err)
		return
	}
	views.WriteJSON(w, c.logger, http.StatusOK, views.NewCountryNote(note))
}

// PutCountryNote saves the note of the session user on a country.
func (c *CountryNoteController) PutCountryNote(w http.ResponseWriter, r *http.Request, code string) {
	user, ok := c.sessionUser(w, r)
	if !ok {
		return
	}
	var body api.CountryNoteInput
	// Without "note", the body would read as an empty note, which deletes it.
	if errorCode, ok := decodeJSONBody(r, &body, "note"); !ok {
		views.WriteError(w, c.logger, errorCode)
		return
	}
	note, err := c.notes.Save(r.Context(), user.ID, code, body.Note)
	if err != nil {
		c.writeError(w, "save country note", code, err)
		return
	}
	views.WriteJSON(w, c.logger, http.StatusOK, views.NewCountryNote(note))
}

func (c *CountryNoteController) sessionUser(w http.ResponseWriter, r *http.Request) (services.SessionUser, bool) {
	user, ok := middleware.SessionUser(r.Context())
	if !ok {
		c.logger.Error("country note route not protected by RequireSession")
		views.WriteError(w, c.logger, api.ErrorCodeInternalError)
	}
	return user, ok
}

func (c *CountryNoteController) writeError(w http.ResponseWriter, action, code string, err error) {
	switch {
	case errors.Is(err, services.ErrCountryNotFound):
		views.WriteError(w, c.logger, api.ErrorCodeNotFound)
	case errors.Is(err, services.ErrNoteTooLong):
		views.WriteError(w, c.logger, api.ErrorCodeNoteTooLong)
	default:
		c.logger.Error(action, "code", code, "error", err)
		views.WriteError(w, c.logger, api.ErrorCodeInternalError)
	}
}
