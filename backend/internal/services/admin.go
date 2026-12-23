package services

import (
	"context"
	"fmt"

	"github.com/google/uuid"

	"github.com/Minatr/travel-larper/backend/internal/models"
)

// AdminInserter stores a new active admin, returns its id, and reports false when the email is already taken.
type AdminInserter interface {
	InsertAdmin(ctx context.Context, email, passwordHash string) (uuid.UUID, bool, error)
}

// AdminCreationService creates admin accounts. Only the create-admin command uses it: NO API route can make an admin.
type AdminCreationService struct {
	admins AdminInserter
	hasher Hasher
}

// NewAdminCreationService creates an AdminCreationService.
func NewAdminCreationService(admins AdminInserter, hasher Hasher) *AdminCreationService {
	return &AdminCreationService{admins: admins, hasher: hasher}
}

// CreateAdmin validates the credentials like a registration, creates an active admin and returns its id, so that its
// two-factor authentication can be set up right away.
func (s *AdminCreationService) CreateAdmin(ctx context.Context, email, password string) (uuid.UUID, error) {
	email, hash, err := prepareAccount(ctx, s.hasher, email, password)
	if err != nil {
		return uuid.UUID{}, fmt.Errorf("create admin: %w", err)
	}
	id, created, err := s.admins.InsertAdmin(ctx, email, hash)
	if err != nil {
		return uuid.UUID{}, fmt.Errorf("create admin: %w", err)
	}
	if !created {
		return uuid.UUID{}, ErrEmailTaken
	}
	return id, nil
}

// AdminRemover deletes an admin and returns its id and photo, and false when no admin has this email.
type AdminRemover interface {
	RemoveAdmin(ctx context.Context, email string) (models.DeleteAdminRow, bool, error)
}

// DeleteAdmin deletes the admin with this email for good (make delete-admin), with its sessions, everything it saved
// and its photo. No API route can: an admin account is managed on the server only.
func DeleteAdmin(ctx context.Context, store AdminRemover, photos PhotoFiles, email string) error {
	admin, removed, err := store.RemoveAdmin(ctx, email)
	if err != nil {
		return fmt.Errorf("delete admin: %w", err)
	}
	if !removed {
		return ErrAdminNotFound
	}
	if admin.PhotoID != nil {
		photos.DeleteFile(ctx, admin.ID, *admin.PhotoID)
	}
	return nil
}
