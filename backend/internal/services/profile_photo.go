package services

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"image/jpeg"
	"log/slog"
	"time"

	"github.com/google/uuid"

	"github.com/Minatr/travel-larper/backend/internal/config"
	"github.com/Minatr/travel-larper/backend/internal/external"
	"github.com/Minatr/travel-larper/backend/internal/models"
)

const (
	// photoIDBytes is 128 random bits, written in hex: the name of a photo's file cannot be guessed.
	photoIDBytes = 16
	// photoContentType is the only format kept: the browser's canvas encodes JPEG everywhere, Safari included.
	photoContentType = "image/jpeg"
)

// PhotoObjects keeps the files of the photos (Cloudflare R2, external.R2).
type PhotoObjects interface {
	Put(ctx context.Context, key string, data []byte, contentType string) error
	Get(ctx context.Context, key string, maxBytes int64) ([]byte, error)
	Delete(ctx context.Context, key string) error
}

// ProfilePhotoStore saves which photo each user has.
type ProfilePhotoStore interface {
	SetUserPhoto(ctx context.Context, arg models.ReplaceUserPhotoParams) (*string, bool, error)
	RemoveUserPhoto(ctx context.Context, id uuid.UUID) (*string, bool, error)
	SumPhotoBytes(ctx context.Context) (int64, error)
}

// PhotoSettings bound an uploaded photo (its size in bytes, the side of the square in pixels) and the calls to R2.
type PhotoSettings struct {
	MaxBytes         int
	MinSide, MaxSide int
	// JPEGQuality is the quality of the JPEG encoded again.
	JPEGQuality int
	// Timeout bounds each call to R2.
	Timeout time.Duration
	// StorageLimitBytes is the space all the photos may take: past it, new photos are refused.
	StorageLimitBytes int64
}

// ProfilePhotoService keeps the profile photos: the file in R2, its name in the database. Each photo gets a new name,
// so that its address can be cached for good; the file it replaces is deleted. Every call to R2 is counted under
// APIServiceR2. Without R2 (objects nil, no keys), each method returns ErrPhotosUnavailable.
type ProfilePhotoService struct {
	store   ProfilePhotoStore
	objects PhotoObjects
	calls   APICallSink
	limits  PhotoSettings
	logger  *slog.Logger
}

// NewProfilePhotoService creates a ProfilePhotoService; objects is nil when R2 is not set up.
func NewProfilePhotoService(
	store ProfilePhotoStore,
	objects PhotoObjects,
	calls APICallSink,
	limits PhotoSettings,
	logger *slog.Logger,
) *ProfilePhotoService {
	return &ProfilePhotoService{store: store, objects: objects, calls: calls, limits: limits, logger: logger}
}

// NewR2PhotoService builds the ProfilePhotoService of the app from its settings: R2 when its keys are there, the
// photos off otherwise.
func NewR2PhotoService(
	r2 config.R2Settings,
	store ProfilePhotoStore,
	calls APICallSink,
	logger *slog.Logger,
) (*ProfilePhotoService, error) {
	settings := PhotoSettings{
		MaxBytes:          config.PhotoMaxBytes,
		MinSide:           config.PhotoMinSide,
		MaxSide:           config.PhotoMaxSide,
		JPEGQuality:       config.PhotoJPEGQuality,
		Timeout:           config.R2Timeout,
		StorageLimitBytes: config.PhotoStorageLimitBytes,
	}
	if !r2.Configured() {
		logger.Info("profile photos off: R2 is not set up (R2_* in .env)")
		return NewProfilePhotoService(store, nil, calls, settings, logger), nil
	}
	objects, err := external.NewR2(r2.AccountID, r2.AccessKeyID, r2.SecretAccessKey, r2.Bucket)
	if err != nil {
		return nil, err
	}
	return NewProfilePhotoService(store, objects, calls, settings, logger), nil
}

// Set makes data, a square JPEG, the photo of the user, and returns its id. The image is decoded and encoded again:
// whatever the file carried besides the pixels (GPS position, camera) is gone.
func (s *ProfilePhotoService) Set(ctx context.Context, userID uuid.UUID, data []byte) (string, error) {
	if s.objects == nil {
		return "", ErrPhotosUnavailable
	}
	clean, err := s.cleanPhoto(data)
	if err != nil {
		return "", err
	}
	if err := s.checkStorage(ctx); err != nil {
		return "", err
	}
	photoID, err := newPhotoID()
	if err != nil {
		return "", fmt.Errorf("set photo: %w", err)
	}
	key := photoKey(userID, photoID)
	if err := s.call(ctx, userID, func(ctx context.Context) error {
		return s.objects.Put(ctx, key, clean, photoContentType)
	}); err != nil {
		return "", fmt.Errorf("set photo: %w: %w", ErrPhotosUnavailable, err)
	}
	size := clampToInt32(int64(len(clean)))
	previous, found, err := s.store.SetUserPhoto(ctx, models.ReplaceUserPhotoParams{
		PhotoID:    &photoID,
		PhotoBytes: &size,
		UserID:     userID,
	})
	if err != nil || !found {
		// Nobody points to the new file: it goes, rather than staying in the bucket for nothing.
		s.DeleteFile(ctx, userID, photoID)
		if err == nil {
			return "", ErrInvalidSession
		}
		return "", fmt.Errorf("set photo: %w", err)
	}
	if previous != nil {
		s.DeleteFile(ctx, userID, *previous)
	}
	return photoID, nil
}

// Remove takes the photo of the user away; without one, nothing changes.
func (s *ProfilePhotoService) Remove(ctx context.Context, userID uuid.UUID) error {
	if s.objects == nil {
		return ErrPhotosUnavailable
	}
	previous, found, err := s.store.RemoveUserPhoto(ctx, userID)
	if err != nil {
		return fmt.Errorf("remove photo: %w", err)
	}
	if !found {
		return ErrInvalidSession
	}
	if previous != nil {
		s.DeleteFile(ctx, userID, *previous)
	}
	return nil
}

// Read returns the file of the photo photoID of user: ErrPhotoNotFound unless it is the user's current photo.
func (s *ProfilePhotoService) Read(ctx context.Context, user SessionUser, photoID string) ([]byte, error) {
	if user.PhotoID == nil || *user.PhotoID != photoID {
		return nil, ErrPhotoNotFound
	}
	if s.objects == nil {
		return nil, ErrPhotosUnavailable
	}
	var data []byte
	err := s.call(ctx, user.ID, func(ctx context.Context) error {
		var err error
		data, err = s.objects.Get(ctx, photoKey(user.ID, photoID), int64(s.limits.MaxBytes))
		return err
	})
	if errors.Is(err, external.ErrNotFound) {
		return nil, ErrPhotoNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("read photo: %w: %w", ErrPhotosUnavailable, err)
	}
	return data, nil
}

// DeleteFile deletes the file of a photo nobody points to any more: replaced, removed, or its account deleted. A
// failure is logged, never returned: the action asked for is done, and a lost file only takes some space.
func (s *ProfilePhotoService) DeleteFile(ctx context.Context, userID uuid.UUID, photoID string) {
	if s.objects == nil {
		s.logger.Warn("photo file left in R2: R2 not set up", "user", userID, "photo", photoID)
		return
	}
	// Deleted even if the user left meanwhile: nothing would come back for it.
	if err := s.call(context.WithoutCancel(ctx), userID, func(ctx context.Context) error {
		return s.objects.Delete(ctx, photoKey(userID, photoID))
	}); err != nil {
		s.logger.Error("delete photo file", "user", userID, "photo", photoID, "error", err)
	}
}

// checkStorage refuses a new photo once the photos take the space allowed: R2 has no cap of its own, and past its
// free plan it bills. A photo replacing another counts in full, so the limit holds even while the old one goes.
func (s *ProfilePhotoService) checkStorage(ctx context.Context) error {
	used, err := s.store.SumPhotoBytes(ctx)
	if err != nil {
		return fmt.Errorf("check photo storage: %w", err)
	}
	if used >= s.limits.StorageLimitBytes {
		s.logger.Warn(
			"photo refused: the photos take the space allowed",
			"used", used,
			"limit", s.limits.StorageLimitBytes,
		)
		return ErrPhotoStorageFull
	}
	return nil
}

// cleanPhoto checks that data is a square JPEG of an accepted size, and encodes it again without anything else.
func (s *ProfilePhotoService) cleanPhoto(data []byte) ([]byte, error) {
	if len(data) > s.limits.MaxBytes {
		return nil, ErrInvalidPhoto
	}
	// The size first, from the header: a huge image would take a lot of memory once decoded.
	header, err := jpeg.DecodeConfig(bytes.NewReader(data))
	if err != nil || header.Width != header.Height || header.Width < s.limits.MinSide ||
		header.Width > s.limits.MaxSide {
		return nil, ErrInvalidPhoto
	}
	img, err := jpeg.Decode(bytes.NewReader(data))
	if err != nil {
		return nil, ErrInvalidPhoto
	}
	var clean bytes.Buffer
	if err := jpeg.Encode(&clean, img, &jpeg.Options{Quality: s.limits.JPEGQuality}); err != nil {
		return nil, fmt.Errorf("encode photo: %w", err)
	}
	return clean.Bytes(), nil
}

// call runs one request to R2 under its timeout, and counts it.
func (s *ProfilePhotoService) call(
	ctx context.Context,
	userID uuid.UUID,
	request func(ctx context.Context) error,
) error {
	ctx, cancel := context.WithTimeout(ctx, s.limits.Timeout)
	defer cancel()
	start := time.Now()
	err := request(ctx)
	s.calls.Record(ctx, NewAPICall(APIServiceR2, &userID, err, time.Since(start)))
	return err
}

// photoKey is where the file of a photo is in the bucket: one folder per user.
func photoKey(userID uuid.UUID, photoID string) string {
	return fmt.Sprintf("avatars/%s/%s.jpg", userID, photoID)
}

func newPhotoID() (string, error) {
	random := make([]byte, photoIDBytes)
	if _, err := rand.Read(random); err != nil {
		return "", fmt.Errorf("generate photo id: %w", err)
	}
	return hex.EncodeToString(random), nil
}
