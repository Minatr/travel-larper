package controllers

import (
	"bytes"
	"context"
	"errors"
	"io"
	"log/slog"
	"mime"
	"net/http"
	"time"

	"github.com/google/uuid"

	"github.com/Minatr/travel-larper/backend/internal/api"
	"github.com/Minatr/travel-larper/backend/internal/middleware"
	"github.com/Minatr/travel-larper/backend/internal/services"
	"github.com/Minatr/travel-larper/backend/internal/views"
)

const (
	photoContentType = "image/jpeg"
	// photoCacheControl lets the browser keep a photo for good: a new photo gets a new address. Private, as it is
	// served to its owner's session.
	photoCacheControl = "private, max-age=31536000, immutable"
)

// ProfilePhotos keeps the profile photos.
type ProfilePhotos interface {
	Set(ctx context.Context, userID uuid.UUID, data []byte) (string, error)
	Remove(ctx context.Context, userID uuid.UUID) error
	Read(ctx context.Context, user services.SessionUser, photoID string) ([]byte, error)
}

// ProfilePhotoController serves the profile photo: its upload, its removal and the file itself.
type ProfilePhotoController struct {
	photos   ProfilePhotos
	maxBytes int64
	logger   *slog.Logger
}

// NewProfilePhotoController creates a ProfilePhotoController accepting files up to maxBytes.
func NewProfilePhotoController(photos ProfilePhotos, maxBytes int64, logger *slog.Logger) *ProfilePhotoController {
	return &ProfilePhotoController{photos: photos, maxBytes: maxBytes, logger: logger}
}

// UploadProfilePhoto replaces the photo with the JPEG of the body and answers with the user.
func (c *ProfilePhotoController) UploadProfilePhoto(w http.ResponseWriter, r *http.Request) {
	user, ok := c.sessionUser(w, r)
	if !ok {
		return
	}
	if mediaType, _, err := mime.ParseMediaType(r.Header.Get("Content-Type")); err != nil ||
		mediaType != photoContentType {
		views.WriteError(w, c.logger, api.ErrorCodeInvalidPhoto)
		return
	}
	data, err := io.ReadAll(io.LimitReader(r.Body, c.maxBytes+1))
	var tooLarge *http.MaxBytesError
	switch {
	case errors.As(err, &tooLarge), err == nil && int64(len(data)) > c.maxBytes:
		views.WriteError(w, c.logger, api.ErrorCodeRequestTooLarge)
		return
	case err != nil:
		views.WriteError(w, c.logger, api.ErrorCodeInvalidBody)
		return
	}
	photoID, err := c.photos.Set(r.Context(), user.ID, data)
	if err != nil {
		c.writePhotoError(w, "upload profile photo", err)
		return
	}
	user.PhotoID = &photoID
	views.WriteJSON(w, c.logger, http.StatusOK, views.NewCurrentUser(user))
}

// DeleteProfilePhoto removes the photo and answers with the user.
func (c *ProfilePhotoController) DeleteProfilePhoto(w http.ResponseWriter, r *http.Request) {
	user, ok := c.sessionUser(w, r)
	if !ok {
		return
	}
	if err := c.photos.Remove(r.Context(), user.ID); err != nil {
		c.writePhotoError(w, "delete profile photo", err)
		return
	}
	user.PhotoID = nil
	views.WriteJSON(w, c.logger, http.StatusOK, views.NewCurrentUser(user))
}

// GetProfilePhoto sends the file of the photo, for the browser to keep.
func (c *ProfilePhotoController) GetProfilePhoto(w http.ResponseWriter, r *http.Request, photoID string) {
	user, ok := c.sessionUser(w, r)
	if !ok {
		return
	}
	data, err := c.photos.Read(r.Context(), user, photoID)
	if err != nil {
		c.writePhotoError(w, "get profile photo", err)
		return
	}
	header := w.Header()
	// Set before ServeContent, which then never guesses the type from the bytes; nosniff (SecurityHeaders) keeps the
	// browser from guessing either.
	header.Set("Content-Type", photoContentType)
	header.Set("Cache-Control", photoCacheControl)
	// ServeContent writes the length and answers HEAD and ranges; no modification time: the address names the version.
	http.ServeContent(w, r, "", time.Time{}, bytes.NewReader(data))
}

func (c *ProfilePhotoController) sessionUser(w http.ResponseWriter, r *http.Request) (services.SessionUser, bool) {
	user, ok := middleware.SessionUser(r.Context())
	if !ok {
		c.logger.Error("profile photo: route not protected by RequireSession")
		views.WriteError(w, c.logger, api.ErrorCodeInternalError)
	}
	return user, ok
}

func (c *ProfilePhotoController) writePhotoError(w http.ResponseWriter, action string, err error) {
	switch {
	case errors.Is(err, services.ErrInvalidPhoto):
		views.WriteError(w, c.logger, api.ErrorCodeInvalidPhoto)
	case errors.Is(err, services.ErrPhotoNotFound):
		views.WriteError(w, c.logger, api.ErrorCodeNotFound)
	case errors.Is(err, services.ErrInvalidSession):
		views.WriteError(w, c.logger, api.ErrorCodeUnauthorized)
	case errors.Is(err, services.ErrPhotosUnavailable):
		c.logger.Warn(action, "error", err)
		views.WriteError(w, c.logger, api.ErrorCodePhotosUnavailable)
	default:
		c.logger.Error(action, "error", err)
		views.WriteError(w, c.logger, api.ErrorCodeInternalError)
	}
}
