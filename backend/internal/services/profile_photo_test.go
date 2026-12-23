package services

import (
	"bytes"
	"context"
	"errors"
	"image"
	"image/color"
	"image/draw"
	"image/jpeg"
	"image/png"
	"io"
	"log/slog"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Minatr/travel-larper/backend/internal/external"
	"github.com/Minatr/travel-larper/backend/internal/models"
)

// fakeObjects keeps the files in memory; err answers every call when set.
type fakeObjects struct {
	files   map[string][]byte
	err     error
	deleted []string
}

func (f *fakeObjects) Put(_ context.Context, key string, data []byte, _ string) error {
	if f.err != nil {
		return f.err
	}
	f.files[key] = data
	return nil
}

func (f *fakeObjects) Get(_ context.Context, key string, _ int64) ([]byte, error) {
	if f.err != nil {
		return nil, f.err
	}
	data, ok := f.files[key]
	if !ok {
		return nil, &external.StatusError{Status: 404, Err: external.ErrNotFound}
	}
	return data, nil
}

func (f *fakeObjects) Delete(_ context.Context, key string) error {
	f.deleted = append(f.deleted, key)
	delete(f.files, key)
	return f.err
}

// fakePhotoStore holds the photo of one user; err answers every call when set.
type fakePhotoStore struct {
	photoID *string
	found   bool
	err     error
	saved   *models.ReplaceUserPhotoParams
	// used is the space the photos take.
	used int64
}

func (f *fakePhotoStore) SetUserPhoto(_ context.Context, arg models.ReplaceUserPhotoParams) (*string, bool, error) {
	if f.err != nil {
		return nil, false, f.err
	}
	previous := f.photoID
	f.saved, f.photoID = &arg, arg.PhotoID
	return previous, f.found, nil
}

func (f *fakePhotoStore) SumPhotoBytes(context.Context) (int64, error) {
	return f.used, nil
}

func (f *fakePhotoStore) RemoveUserPhoto(context.Context, uuid.UUID) (*string, bool, error) {
	previous := f.photoID
	f.photoID = nil
	return previous, f.found, f.err
}

var testPhotoSettings = PhotoSettings{
	MaxBytes:          300 << 10,
	MinSide:           64,
	MaxSide:           1024,
	JPEGQuality:       85,
	Timeout:           time.Second,
	StorageLimitBytes: 1_000_000,
}

func newTestPhotoService(store *fakePhotoStore, objects PhotoObjects, calls *fakeAPICalls) *ProfilePhotoService {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	return NewProfilePhotoService(store, objects, calls, testPhotoSettings, logger)
}

// squareImage is a plain image of width × height pixels.
func squareImage(width, height int) image.Image {
	img := image.NewRGBA(image.Rect(0, 0, width, height))
	draw.Draw(img, img.Bounds(), image.NewUniform(color.RGBA{R: 200, G: 120, B: 40, A: 255}), image.Point{}, draw.Src)
	return img
}

func encodeJPEG(t *testing.T, img image.Image) []byte {
	t.Helper()
	var buffer bytes.Buffer
	if err := jpeg.Encode(&buffer, img, nil); err != nil {
		t.Fatalf("encode jpeg: %v", err)
	}
	return buffer.Bytes()
}

// exifPayload is an EXIF segment's content, the kind a phone fills with the GPS position.
const exifPayload = "Exif\x00\x00GPS 48.8584 2.2945"

// withExif slips an EXIF segment right after the start of the JPEG; its length counts its own two bytes.
func withExif(data []byte) []byte {
	segment := append([]byte{0xFF, 0xE1, 0, byte(len(exifPayload) + 2)}, exifPayload...)
	return append(append(append([]byte{}, data[:2]...), segment...), data[2:]...)
}

func TestProfilePhotoServiceSet(t *testing.T) {
	user := uuid.New()
	old := "0123456789abcdef0123456789abcdef"
	square := encodeJPEG(t, squareImage(128, 128))
	var pngImage bytes.Buffer
	if err := png.Encode(&pngImage, squareImage(128, 128)); err != nil {
		t.Fatalf("encode png: %v", err)
	}

	tests := []struct {
		name    string
		data    []byte
		wantErr error
	}{
		{name: "square JPEG", data: square},
		{name: "JPEG with an EXIF segment", data: withExif(square)},
		{name: "not square", data: encodeJPEG(t, squareImage(128, 96)), wantErr: ErrInvalidPhoto},
		{name: "too small", data: encodeJPEG(t, squareImage(32, 32)), wantErr: ErrInvalidPhoto},
		{name: "too big a side", data: encodeJPEG(t, squareImage(1100, 1100)), wantErr: ErrInvalidPhoto},
		{name: "PNG", data: pngImage.Bytes(), wantErr: ErrInvalidPhoto},
		{name: "not an image", data: []byte("<svg onload=alert(1)>"), wantErr: ErrInvalidPhoto},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			store := &fakePhotoStore{photoID: &old, found: true}
			objects := &fakeObjects{files: map[string][]byte{photoKey(user, old): []byte("old")}}
			calls := &fakeAPICalls{}

			photoID, err := newTestPhotoService(store, objects, calls).Set(context.Background(), user, tt.data)

			if !errors.Is(err, tt.wantErr) {
				t.Fatalf("Set() error = %v, want %v", err, tt.wantErr)
			}
			if tt.wantErr != nil {
				if store.saved != nil || len(objects.files) != 1 || len(calls.calls) != 0 {
					t.Fatal("a refused photo reached R2 or the database")
				}
				return
			}
			stored := objects.files[photoKey(user, photoID)]
			if _, err := jpeg.Decode(bytes.NewReader(stored)); err != nil {
				t.Fatalf("stored file is not a JPEG: %v", err)
			}
			if bytes.Contains(stored, []byte("Exif")) || bytes.Contains(stored, []byte("GPS")) {
				t.Fatal("the metadata of the upload were kept")
			}
			if store.saved == nil || *store.saved.PhotoID != photoID || int(*store.saved.PhotoBytes) != len(stored) {
				t.Fatalf("saved = %+v, want the new photo and its size", store.saved)
			}
			if _, kept := objects.files[photoKey(user, old)]; kept {
				t.Fatal("the replaced photo's file was kept")
			}
			if outcomes := calls.outcomes(); len(outcomes) != 2 || calls.calls[0].Service != APIServiceR2 {
				t.Fatalf("calls = %+v, want the upload and the deletion counted for R2", calls.calls)
			}
		})
	}
}

func TestProfilePhotoServiceSetFailures(t *testing.T) {
	user := uuid.New()
	square := encodeJPEG(t, squareImage(128, 128))
	errR2 := errors.New("connection reset")
	errDatabase := errors.New("database down")

	t.Run("R2 not set up", func(t *testing.T) {
		service := newTestPhotoService(&fakePhotoStore{found: true}, nil, &fakeAPICalls{})
		if _, err := service.Set(context.Background(), user, square); !errors.Is(err, ErrPhotosUnavailable) {
			t.Fatalf("Set() error = %v, want %v", err, ErrPhotosUnavailable)
		}
	})

	t.Run("R2 failing", func(t *testing.T) {
		store := &fakePhotoStore{found: true}
		service := newTestPhotoService(store, &fakeObjects{files: map[string][]byte{}, err: errR2}, &fakeAPICalls{})
		if _, err := service.Set(context.Background(), user, square); !errors.Is(err, ErrPhotosUnavailable) {
			t.Fatalf("Set() error = %v, want %v", err, ErrPhotosUnavailable)
		}
		if store.saved != nil {
			t.Fatal("the database names a file R2 does not have")
		}
	})

	t.Run("storage full", func(t *testing.T) {
		store := &fakePhotoStore{found: true, used: testPhotoSettings.StorageLimitBytes}
		objects := &fakeObjects{files: map[string][]byte{}}
		service := newTestPhotoService(store, objects, &fakeAPICalls{})
		if _, err := service.Set(context.Background(), user, square); !errors.Is(err, ErrPhotosUnavailable) {
			t.Fatalf("Set() error = %v, want %v", err, ErrPhotosUnavailable)
		}
		if len(objects.files) != 0 || store.saved != nil {
			t.Fatal("a photo was kept past the space allowed")
		}
	})

	t.Run("database failing", func(t *testing.T) {
		objects := &fakeObjects{files: map[string][]byte{}}
		service := newTestPhotoService(&fakePhotoStore{err: errDatabase}, objects, &fakeAPICalls{})
		if _, err := service.Set(context.Background(), user, square); !errors.Is(err, errDatabase) {
			t.Fatalf("Set() error = %v, want %v", err, errDatabase)
		}
		if len(objects.files) != 0 {
			t.Fatal("the new file stayed in R2, named nowhere")
		}
	})
}

func TestProfilePhotoServiceRemove(t *testing.T) {
	user := uuid.New()
	old := "0123456789abcdef0123456789abcdef"
	store := &fakePhotoStore{photoID: &old, found: true}
	objects := &fakeObjects{files: map[string][]byte{photoKey(user, old): []byte("old")}}

	if err := newTestPhotoService(store, objects, &fakeAPICalls{}).Remove(context.Background(), user); err != nil {
		t.Fatalf("Remove() error = %v", err)
	}
	if store.photoID != nil || len(objects.files) != 0 {
		t.Fatalf("photo = %v, files = %v, want both gone", store.photoID, objects.files)
	}
}

func TestProfilePhotoServiceRead(t *testing.T) {
	current, older := "0123456789abcdef0123456789abcdef", "fedcba9876543210fedcba9876543210"
	user := SessionUser{ID: uuid.New(), PhotoID: &current}
	objects := &fakeObjects{files: map[string][]byte{photoKey(user.ID, current): []byte("jpeg")}}
	service := newTestPhotoService(&fakePhotoStore{}, objects, &fakeAPICalls{})

	if data, err := service.Read(context.Background(), user, current); err != nil || string(data) != "jpeg" {
		t.Fatalf("Read() = %q, %v, want the current photo", data, err)
	}
	if _, err := service.Read(context.Background(), user, older); !errors.Is(err, ErrPhotoNotFound) {
		t.Fatalf("Read() of an older photo error = %v, want %v", err, ErrPhotoNotFound)
	}
	delete(objects.files, photoKey(user.ID, current))
	if _, err := service.Read(context.Background(), user, current); !errors.Is(err, ErrPhotoNotFound) {
		t.Fatalf("Read() of a missing file error = %v, want %v", err, ErrPhotoNotFound)
	}
}

func TestPhotoKeyPutsEachUserInAFolder(t *testing.T) {
	user := uuid.MustParse("6f1c2a9e-0d4b-4c1e-9a55-2b7c3d4e5f60")
	key := photoKey(user, "0123456789abcdef0123456789abcdef")
	if !strings.HasPrefix(key, "avatars/"+user.String()+"/") {
		t.Fatalf("photoKey() = %q, want it under the user's folder", key)
	}
}
