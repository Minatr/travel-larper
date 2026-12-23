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

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/Minatr/travel-larper/backend/internal/api"
	"github.com/Minatr/travel-larper/backend/internal/middleware"
	"github.com/Minatr/travel-larper/backend/internal/services"
)

const testPhotoID = "0123456789abcdef0123456789abcdef"

type fakeProfilePhotos struct {
	err      error
	received []byte
	removed  bool
}

func (f *fakeProfilePhotos) Set(_ context.Context, _ uuid.UUID, data []byte) (string, error) {
	f.received = data
	return testPhotoID, f.err
}

func (f *fakeProfilePhotos) Remove(context.Context, uuid.UUID) error {
	f.removed = true
	return f.err
}

func (f *fakeProfilePhotos) Read(context.Context, services.SessionUser, string) ([]byte, error) {
	return []byte("jpeg"), f.err
}

// servePhotoRequest sends the request through RequireSession, which puts testSessionUser in its context.
func servePhotoRequest(
	photos ProfilePhotos,
	request *http.Request,
	route func(chi.Router, *ProfilePhotoController),
) *httptest.ResponseRecorder {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	controller := NewProfilePhotoController(photos, 16, logger)
	router := chi.NewRouter()
	route(router.With(middleware.RequireSession(nil, stubAuthenticator{}, true, logger)), controller)
	request.Header.Set("Cookie", "session=token")
	recorder := httptest.NewRecorder()
	router.ServeHTTP(recorder, request)
	return recorder
}

func uploadRoute(router chi.Router, c *ProfilePhotoController) {
	router.Put("/api/account/photo", c.UploadProfilePhoto)
}

func TestProfilePhotoControllerUpload(t *testing.T) {
	tests := []struct {
		name        string
		contentType string
		body        string
		err         error
		wantStatus  int
		wantCode    api.ErrorCode
	}{
		{name: "uploaded", contentType: "image/jpeg", body: "jpeg", wantStatus: http.StatusOK},
		{
			name:        "not a JPEG",
			contentType: "image/svg+xml",
			body:        "<svg/>",
			wantStatus:  http.StatusBadRequest,
			wantCode:    api.ErrorCodeInvalidPhoto,
		},
		{
			name:        "larger than allowed",
			contentType: "image/jpeg",
			body:        strings.Repeat("x", 17),
			wantStatus:  http.StatusRequestEntityTooLarge,
			wantCode:    api.ErrorCodeRequestTooLarge,
		},
		{
			name:        "refused by the service",
			contentType: "image/jpeg",
			body:        "jpeg",
			err:         services.ErrInvalidPhoto,
			wantStatus:  http.StatusBadRequest,
			wantCode:    api.ErrorCodeInvalidPhoto,
		},
		{
			name:        "R2 unavailable",
			contentType: "image/jpeg",
			body:        "jpeg",
			err:         services.ErrPhotosUnavailable,
			wantStatus:  http.StatusServiceUnavailable,
			wantCode:    api.ErrorCodePhotosUnavailable,
		},
		{
			name:        "unexpected error",
			contentType: "image/jpeg",
			body:        "jpeg",
			err:         errors.New("connection reset"),
			wantStatus:  http.StatusInternalServerError,
			wantCode:    api.ErrorCodeInternalError,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			photos := &fakeProfilePhotos{err: tt.err}
			request := httptest.NewRequest(http.MethodPut, "/api/account/photo", strings.NewReader(tt.body))
			request.Header.Set("Content-Type", tt.contentType)

			recorder := servePhotoRequest(photos, request, uploadRoute)

			if recorder.Code != tt.wantStatus {
				t.Fatalf("status = %d, want %d", recorder.Code, tt.wantStatus)
			}
			if tt.wantCode != "" {
				assertErrorBody(t, recorder, tt.wantCode)
				return
			}
			if string(photos.received) != "jpeg" {
				t.Fatalf("service received %q, want the body", photos.received)
			}
			var user api.CurrentUser
			if err := json.NewDecoder(recorder.Body).Decode(&user); err != nil {
				t.Fatalf("decode body: %v", err)
			}
			if user.PhotoUrl == nil || *user.PhotoUrl != "/api/account/photo/"+testPhotoID {
				t.Fatalf("photoUrl = %v, want the new photo", user.PhotoUrl)
			}
		})
	}
}

func TestProfilePhotoControllerDelete(t *testing.T) {
	photos := &fakeProfilePhotos{}
	request := httptest.NewRequest(http.MethodDelete, "/api/account/photo", nil)

	recorder := servePhotoRequest(photos, request, func(router chi.Router, c *ProfilePhotoController) {
		router.Delete("/api/account/photo", c.DeleteProfilePhoto)
	})

	if recorder.Code != http.StatusOK || !photos.removed {
		t.Fatalf("status = %d, removed = %v, want 200 and the photo removed", recorder.Code, photos.removed)
	}
	var user api.CurrentUser
	if err := json.NewDecoder(recorder.Body).Decode(&user); err != nil || user.PhotoUrl != nil {
		t.Fatalf("user = %+v (%v), want no photo", user, err)
	}
}

func TestProfilePhotoControllerGet(t *testing.T) {
	tests := []struct {
		name       string
		err        error
		wantStatus int
	}{
		{name: "current photo", wantStatus: http.StatusOK},
		{name: "older photo", err: services.ErrPhotoNotFound, wantStatus: http.StatusNotFound},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			request := httptest.NewRequest(http.MethodGet, "/api/account/photo/"+testPhotoID, nil)

			recorder := servePhotoRequest(
				&fakeProfilePhotos{err: tt.err},
				request,
				func(router chi.Router, c *ProfilePhotoController) {
					router.Get("/api/account/photo/{photoId}", func(w http.ResponseWriter, r *http.Request) {
						c.GetProfilePhoto(w, r, chi.URLParam(r, "photoId"))
					})
				},
			)

			if recorder.Code != tt.wantStatus {
				t.Fatalf("status = %d, want %d", recorder.Code, tt.wantStatus)
			}
			if tt.err != nil {
				return
			}
			if recorder.Body.String() != "jpeg" || recorder.Header().Get("Content-Type") != "image/jpeg" ||
				!strings.Contains(recorder.Header().Get("Cache-Control"), "immutable") {
				t.Fatalf("answer = %q %v, want the JPEG, cached for good", recorder.Body.String(), recorder.Header())
			}
		})
	}
}
