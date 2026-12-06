package controllers

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Minatr/travel-larper/backend/internal/api"
)

func TestDecodeJSONBody(t *testing.T) {
	type target struct {
		Note string `json:"note"`
	}
	tests := []struct {
		name     string
		body     string
		required []string
		wantCode api.ErrorCode
	}{
		{name: "valid", body: `{"note":"Navigo"}`, required: []string{"note"}},
		{name: "empty value kept", body: `{"note":""}`, required: []string{"note"}},
		{name: "optional field missing", body: `{}`},
		{name: "required field missing", body: `{}`, required: []string{"note"}, wantCode: api.ErrorCodeInvalidBody},
		{
			name:     "required field null",
			body:     `{"note":null}`,
			required: []string{"note"},
			wantCode: api.ErrorCodeInvalidBody,
		},
		{name: "unknown field", body: `{"note":"a","text":"b"}`, wantCode: api.ErrorCodeInvalidBody},
		{name: "trailing data", body: `{"note":"a"} {}`, wantCode: api.ErrorCodeInvalidBody},
		{name: "not JSON", body: `note=a`, wantCode: api.ErrorCodeInvalidBody},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			request := httptest.NewRequest(http.MethodPut, "/", strings.NewReader(tt.body))
			var got target

			code, ok := decodeJSONBody(request, &got, tt.required...)

			if code != tt.wantCode || ok != (tt.wantCode == "") {
				t.Fatalf("decodeJSONBody() = %q, %v; want %q", code, ok, tt.wantCode)
			}
		})
	}
}

func TestDecodeJSONBodyTooLarge(t *testing.T) {
	recorder := httptest.NewRecorder()
	request := httptest.NewRequest(http.MethodPut, "/", strings.NewReader(`{"note":"Navigo"}`))
	request.Body = http.MaxBytesReader(recorder, request.Body, 4)
	var got struct {
		Note string `json:"note"`
	}

	if code, ok := decodeJSONBody(request, &got, "note"); ok || code != api.ErrorCodeRequestTooLarge {
		t.Fatalf("decodeJSONBody() = %q, %v; want %q", code, ok, api.ErrorCodeRequestTooLarge)
	}
}
