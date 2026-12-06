package services

import (
	"context"
	"errors"
	"strings"
	"testing"

	"github.com/google/uuid"

	"github.com/Minatr/travel-larper/backend/internal/models"
)

// fakeCountryNotes keeps the notes in memory, by user and country.
type fakeCountryNotes struct {
	notes   map[string]models.GetCountryNoteRow
	err     error
	deleted bool
}

func noteKey(userID uuid.UUID, code string) string {
	return userID.String() + ":" + code
}

func (f *fakeCountryNotes) FindCountryNote(
	_ context.Context,
	userID uuid.UUID,
	code string,
) (models.GetCountryNoteRow, bool, error) {
	note, found := f.notes[noteKey(userID, code)]
	return note, found, f.err
}

func (f *fakeCountryNotes) UpsertCountryNote(
	_ context.Context,
	arg models.UpsertCountryNoteParams,
) (models.UpsertCountryNoteRow, error) {
	if f.err != nil {
		return models.UpsertCountryNoteRow{}, f.err
	}
	row := models.GetCountryNoteRow{Note: arg.Note, UpdatedAt: testStart}
	f.notes[noteKey(arg.UserID, arg.CountryCode)] = row
	return models.UpsertCountryNoteRow(row), nil
}

func (f *fakeCountryNotes) DeleteCountryNote(_ context.Context, arg models.DeleteCountryNoteParams) error {
	if f.err != nil {
		return f.err
	}
	f.deleted = true
	delete(f.notes, noteKey(arg.UserID, arg.CountryCode))
	return nil
}

const testNoteMaxLength = 10

func newTestCountryNoteService() (*CountryNoteService, *fakeCountryNotes) {
	store := &fakeCountryNotes{notes: map[string]models.GetCountryNoteRow{}}
	return NewCountryNoteService(store, testCatalog, testNoteMaxLength), store
}

func TestCountryNoteServiceFind(t *testing.T) {
	service, store := newTestCountryNoteService()
	bob := uuid.New()

	note, err := service.Find(context.Background(), bob, "FR")
	if err != nil || note.Text != "" || note.UpdatedAt != nil {
		t.Fatalf("Find() without a note = %+v, %v; want an empty note", note, err)
	}

	store.notes[noteKey(bob, "FR")] = models.GetCountryNoteRow{Note: "Navigo", UpdatedAt: testStart}
	note, err = service.Find(context.Background(), bob, "FR")
	if err != nil || note.Text != "Navigo" || note.UpdatedAt == nil || !note.UpdatedAt.Equal(testStart) {
		t.Fatalf("Find() = %+v, %v; want the note and its date", note, err)
	}
	if note, err := service.Find(context.Background(), uuid.New(), "FR"); err != nil || note.Text != "" {
		t.Fatalf("Find() for another user = %+v, %v; want an empty note", note, err)
	}
}

func TestCountryNoteServiceSave(t *testing.T) {
	tests := []struct {
		name        string
		text        string
		wantText    string
		wantErr     error
		wantDeleted bool
	}{
		{name: "note", text: "Navigo", wantText: "Navigo"},
		{name: "kept as typed", text: "  a\nb  ", wantText: "  a\nb  "},
		// Ten characters but more bytes: the limit counts characters.
		{
			name:     "accents at the limit",
			text:     strings.Repeat("é", testNoteMaxLength),
			wantText: strings.Repeat("é", testNoteMaxLength),
		},
		{name: "too long", text: strings.Repeat("a", testNoteMaxLength+1), wantErr: ErrNoteTooLong},
		{name: "empty deletes", text: "", wantDeleted: true},
		{name: "blank deletes", text: " \n\t ", wantDeleted: true},
		// PostgreSQL would refuse it, and the save fail.
		{name: "NUL removed", text: "Nav\x00igo", wantText: "Navigo"},
		{name: "only NUL deletes", text: "\x00", wantDeleted: true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			service, store := newTestCountryNoteService()
			bob := uuid.New()
			store.notes[noteKey(bob, "FR")] = models.GetCountryNoteRow{Note: "old", UpdatedAt: testStart}

			note, err := service.Save(context.Background(), bob, "FR", tt.text)

			if !errors.Is(err, tt.wantErr) {
				t.Fatalf("Save() error = %v, want %v", err, tt.wantErr)
			}
			if note.Text != tt.wantText || store.deleted != tt.wantDeleted {
				t.Fatalf("Save() = %+v, deleted %v; want %q, deleted %v",
					note, store.deleted, tt.wantText, tt.wantDeleted)
			}
			if tt.wantErr != nil && store.notes[noteKey(bob, "FR")].Note != "old" {
				t.Fatal("a refused note replaced the old one")
			}
		})
	}
}

func TestCountryNoteServiceRefusesUnknownCountries(t *testing.T) {
	service, _ := newTestCountryNoteService()

	if _, err := service.Find(context.Background(), uuid.New(), "ZZ"); !errors.Is(err, ErrCountryNotFound) {
		t.Fatalf("Find() error = %v, want ErrCountryNotFound", err)
	}
	if _, err := service.Save(context.Background(), uuid.New(), "ZZ", "note"); !errors.Is(err, ErrCountryNotFound) {
		t.Fatalf("Save() error = %v, want ErrCountryNotFound", err)
	}
}

func TestCountryNoteServiceWrapsStoreErrors(t *testing.T) {
	service, store := newTestCountryNoteService()
	store.err = errors.New("connection reset")

	for name, call := range map[string]func() error{
		"find":   func() error { _, err := service.Find(context.Background(), uuid.New(), "FR"); return err },
		"save":   func() error { _, err := service.Save(context.Background(), uuid.New(), "FR", "note"); return err },
		"delete": func() error { _, err := service.Save(context.Background(), uuid.New(), "FR", ""); return err },
	} {
		if err := call(); !errors.Is(err, store.err) {
			t.Errorf("%s error = %v, want the store error wrapped", name, err)
		}
	}
}
