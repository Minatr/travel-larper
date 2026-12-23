package views

import (
	"log/slog"
	"net/http"

	"github.com/Minatr/travel-larper/backend/internal/api"
)

// WriteError writes an error in the shared Error format. The message is fixed per code: internal details never reach
// the client.
func WriteError(w http.ResponseWriter, logger *slog.Logger, code api.ErrorCode) {
	status, message := describeError(code)
	WriteJSON(w, logger, status, api.Error{Code: code, Message: message})
}

func describeError(code api.ErrorCode) (int, string) {
	switch code {
	case api.ErrorCodeInvalidParameter:
		return http.StatusBadRequest, "A request parameter is invalid."
	case api.ErrorCodeInvalidBody:
		return http.StatusBadRequest, "The request body is not valid JSON for this route."
	case api.ErrorCodeInvalidDisplayName:
		return http.StatusBadRequest, "The name must have 2 to 30 characters, without invisible or control characters."
	case api.ErrorCodeInvalidEmail:
		return http.StatusBadRequest, "The email address is invalid."
	case api.ErrorCodePasswordTooShort:
		return http.StatusBadRequest, "The password is too short."
	case api.ErrorCodePasswordTooLong:
		return http.StatusBadRequest, "The password is too long."
	case api.ErrorCodeEmailTaken:
		return http.StatusConflict, "This email address is already used by another account."
	case api.ErrorCodeInvalidCredentials:
		return http.StatusUnauthorized, "The email or the password is incorrect."
	case api.ErrorCodeWrongPassword:
		return http.StatusBadRequest, "The password is incorrect."
	case api.ErrorCodeInvalidPhoto:
		return http.StatusBadRequest, "The photo must be a square JPEG of the accepted size."
	case api.ErrorCodePhotosUnavailable:
		return http.StatusServiceUnavailable, "The photos are not available for now."
	case api.ErrorCodeUnauthorized:
		return http.StatusUnauthorized, "You must be logged in."
	case api.ErrorCodeAccountPending:
		return http.StatusForbidden, "Your account is waiting for an admin's approval."
	case api.ErrorCodeAccountRefused:
		return http.StatusForbidden, "Your account was refused."
	case api.ErrorCodeAccountSuspended:
		return http.StatusForbidden, "Your account is suspended."
	case api.ErrorCodeAdminRequired:
		return http.StatusForbidden, "Only an admin can do this."
	case api.ErrorCodeTwoFactorNotEnrolled:
		return http.StatusForbidden, "Set up two-factor authentication to open the admin panel."
	case api.ErrorCodeTwoFactorRequired:
		return http.StatusForbidden, "Enter a two-factor code to open the admin panel."
	case api.ErrorCodeInvalidStatusTransition:
		return http.StatusConflict, "This status change is not allowed for the account."
	case api.ErrorCodeAdminAccountProtected:
		return http.StatusForbidden, "This action is not allowed on this account."
	case api.ErrorCodeInvalidTwoFactorCode:
		return http.StatusBadRequest, "The code is incorrect or already used."
	case api.ErrorCodeNoteTooLong:
		return http.StatusBadRequest, "The note is too long."
	case api.ErrorCodeInvalidPlace:
		return http.StatusBadRequest, "The place is invalid: check its name, category and position."
	case api.ErrorCodeSearchUnavailable:
		return http.StatusServiceUnavailable, "The place search is not answering for now."
	case api.ErrorCodeDailyLimit:
		return http.StatusTooManyRequests, "Too many searches today, try again tomorrow."
	case api.ErrorCodeNotAPlace:
		return http.StatusUnprocessableEntity, "This link shows no precise place."
	case api.ErrorCodeManualHours:
		return http.StatusConflict, "These opening hours were set by hand: delete them before looking them up."
	case api.ErrorCodeNotFound:
		return http.StatusNotFound, "Resource not found."
	case api.ErrorCodeMethodNotAllowed:
		return http.StatusMethodNotAllowed, "Method not allowed on this resource."
	case api.ErrorCodeRequestTooLarge:
		return http.StatusRequestEntityTooLarge, "Request body is too large."
	case api.ErrorCodeRateLimited:
		return http.StatusTooManyRequests, "Too many requests, try again later."
	default:
		return http.StatusInternalServerError, "Internal error."
	}
}
