package controllers

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"net/http"

	"github.com/Minatr/travel-larper/backend/internal/api"
)

var errTrailingData = errors.New("data after the JSON body")

// jsonNull is how JSON writes a missing value.
const jsonNull = "null"

// decodeJSONBody reads the request body into target and returns the error code to answer with when it cannot. The
// fields named in `required` (their JSON names) must be present and not null: Go reads a missing field as its zero
// value, and {} would pass for an empty note.
func decodeJSONBody(r *http.Request, target any, required ...string) (api.ErrorCode, bool) {
	body, err := io.ReadAll(r.Body)
	if err == nil {
		err = decodeStrictly(body, target)
	}
	if err == nil && !hasFields(body, required) {
		return api.ErrorCodeInvalidBody, false
	}
	if err == nil {
		return "", true
	}
	// Set by the MaxBodySize middleware when the body has no Content-Length.
	var tooLarge *http.MaxBytesError
	if errors.As(err, &tooLarge) {
		return api.ErrorCodeRequestTooLarge, false
	}
	return api.ErrorCodeInvalidBody, false
}

// decodeStrictly decodes one JSON value into target, refusing unknown fields and anything after the value.
func decodeStrictly(body []byte, target any) error {
	decoder := json.NewDecoder(bytes.NewReader(body))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(target); err != nil {
		return err
	}
	return rejectTrailingData(decoder)
}

// hasFields tells whether the JSON object in body has each of the fields, not null.
func hasFields(body []byte, fields []string) bool {
	if len(fields) == 0 {
		return true
	}
	var object map[string]json.RawMessage
	if err := json.Unmarshal(body, &object); err != nil {
		return false
	}
	for _, field := range fields {
		value, ok := object[field]
		if !ok || string(value) == jsonNull {
			return false
		}
	}
	return true
}

// rejectTrailingData fails when the body holds more than one JSON value:
// Decode stops after the first one and would silently ignore the rest.
func rejectTrailingData(decoder *json.Decoder) error {
	err := decoder.Decode(&struct{}{})
	switch {
	case errors.Is(err, io.EOF):
		return nil
	case err != nil:
		return err
	default:
		return errTrailingData
	}
}
