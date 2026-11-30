package services

import (
	"context"
	"fmt"
)

// AdminInserter stores a new active admin and reports false when the email is already taken.
type AdminInserter interface {
	InsertAdmin(ctx context.Context, email, passwordHash string) (bool, error)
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

// CreateAdmin validates the credentials like a registration and creates an active admin.
func (s *AdminCreationService) CreateAdmin(ctx context.Context, email, password string) error {
	if err := createAccount(ctx, s.hasher, s.admins.InsertAdmin, email, password); err != nil {
		return fmt.Errorf("create admin: %w", err)
	}
	return nil
}
