package controllers

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/Minatr/travel-larper/backend/internal/api"
	"github.com/Minatr/travel-larper/backend/internal/middleware"
	"github.com/Minatr/travel-larper/backend/internal/services"
)

type fakeCountryNoteKeeper struct {
	note      services.CountryNote
	err       error
	gotUserID uuid.UUID
	gotCode   string
	gotText   string
}

func (k *fakeCountryNoteKeeper) Find(_ context.Context, userID uuid.UUID, code string) (services.CountryNote, error) {
	k.gotUserID, k.gotCode = userID, code
	return k.note, k.err
}

func (k *fakeCountryNoteKeeper) Save(
	_ context.Context,
	userID uuid.UUID,
	code, text string,
) (services.CountryNote, error) {
	k.gotUserID, k.gotCode, k.gotText = userID, code, text
	return k.note, k.err
}

// sendNote calls the note routes through RequireSession, as the router does.
func sendNote(keeper *fakeCountryNoteKeeper, method, body string) *httptest.ResponseRecorder {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	controller := NewCountryNoteController(keeper, logger)
	router := chi.NewRouter()
	protected := router.With(middleware.RequireSession(nil, stubAuthenticator{}, true, logger))
	protected.Get("/countries/{code}/notes", func(w http.ResponseWriter, r *http.Request) {
		controller.GetCountryNote(w, r, chi.URLParam(r, "code"))
	})
	protected.Put("/countries/{code}/notes", func(w http.ResponseWriter, r *http.Request) {
		controller.PutCountryNote(w, r, chi.URLParam(r, "code"))
	})
	request := httptest.NewRequest(method, "/countries/FR/notes", strings.NewReader(body))
	request.Header.Set("Cookie", "session=token")
	recorder := httptest.NewRecorder()
	router.ServeHTTP(recorder, request)
	return recorder
}

func TestCountryNoteControllerGet(t *testing.T) {
	updatedAt := time.Date(2026, 11, 30, 12, 0, 0, 0, time.UTC)
	keeper := &fakeCountryNoteKeeper{note: services.CountryNote{Text: "Navigo", UpdatedAt: &updatedAt}}

	recorder := sendNote(keeper, http.MethodGet, "")

	if recorder.Code != http.StatusOK {
		t.Fatalf("status = %d, want %d", recorder.Code, http.StatusOK)
	}
	var got api.CountryNote
	if err := json.NewDecoder(recorder.Body).Decode(&got); err != nil {
		t.Fatalf("decode answer: %v", err)
	}
	if got.Note != "Navigo" || got.UpdatedAt == nil || !got.UpdatedAt.Equal(updatedAt) {
		t.Fatalf("answer = %+v, want the note and its date", got)
	}
	if keeper.gotUserID != testSessionUser.ID || keeper.gotCode != "FR" {
		t.Fatalf("service asked for %v on %q, want the session user on FR", keeper.gotUserID, keeper.gotCode)
	}
}

func TestCountryNoteControllerPut(t *testing.T) {
	keeper := &fakeCountryNoteKeeper{note: services.CountryNote{Text: "TGV"}}

	recorder := sendNote(keeper, http.MethodPut, `{"note":"TGV"}`)

	if recorder.Code != http.StatusOK {
		t.Fatalf("status = %d, want %d", recorder.Code, http.StatusOK)
	}
	if keeper.gotUserID != testSessionUser.ID || keeper.gotCode != "FR" || keeper.gotText != "TGV" {
		t.Fatalf("service got %v, %q, %q; want the session user, FR and the note", keeper.gotUserID, keeper.gotCode,
			keeper.gotText)
	}
	// An empty note has no date: the field is left out rather than null.
	if strings.Contains(recorder.Body.String(), "updatedAt") {
		t.Fatalf("answer = %s, want no updatedAt", recorder.Body.String())
	}
}

func TestCountryNoteControllerErrors(t *testing.T) {
	tests := []struct {
		name       string
		method     string
		body       string
		err        error
		wantStatus int
		wantCode   api.ErrorCode
	}{
		{
			name:       "unknown country",
			method:     http.MethodGet,
			err:        services.ErrCountryNotFound,
			wantStatus: http.StatusNotFound,
			wantCode:   api.ErrorCodeNotFound,
		},
		{
			name:       "note too long",
			method:     http.MethodPut,
			body:       `{"note":"…"}`,
			err:        services.ErrNoteTooLong,
			wantStatus: http.StatusBadRequest,
			wantCode:   api.ErrorCodeNoteTooLong,
		},
		{
			name:       "invalid body",
			method:     http.MethodPut,
			body:       `{"text":"wrong field"}`,
			wantStatus: http.StatusBadRequest,
			wantCode:   api.ErrorCodeInvalidBody,
		},
		{
			// Read as an empty note, it would delete the note.
			name:       "note missing",
			method:     http.MethodPut,
			body:       `{}`,
			wantStatus: http.StatusBadRequest,
			wantCode:   api.ErrorCodeInvalidBody,
		},
		{
			name:       "note null",
			method:     http.MethodPut,
			body:       `{"note":null}`,
			wantStatus: http.StatusBadRequest,
			wantCode:   api.ErrorCodeInvalidBody,
		},
		{
			name:       "unexpected error",
			method:     http.MethodPut,
			body:       `{"note":"TGV"}`,
			err:        errors.New("connection reset"),
			wantStatus: http.StatusInternalServerError,
			wantCode:   api.ErrorCodeInternalError,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			recorder := sendNote(&fakeCountryNoteKeeper{err: tt.err}, tt.method, tt.body)

			if recorder.Code != tt.wantStatus {
				t.Fatalf("status = %d, want %d", recorder.Code, tt.wantStatus)
			}
			var got api.Error
			if err := json.NewDecoder(recorder.Body).Decode(&got); err != nil || got.Code != tt.wantCode {
				t.Fatalf("error = %+v, %v; want %s", got, err, tt.wantCode)
			}
		})
	}
}
