package external

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"

	"github.com/minio/minio-go/v7"
	"github.com/minio/minio-go/v7/pkg/credentials"
)

// r2Region is the only region R2 knows: it places the buckets itself.
const r2Region = "auto"

// R2 keeps files in a Cloudflare R2 bucket, through its S3 API. Its errors are those of the other clients: ErrNotFound
// for a missing file, a StatusError with the HTTP status of any other refusal, a RateLimitedError on HTTP 429.
type R2 struct {
	client *minio.Client
	bucket string
}

// NewR2 connects to the bucket of the Cloudflare account accountID, with a key limited to that bucket.
func NewR2(accountID, accessKeyID, secretAccessKey, bucket string) (*R2, error) {
	client, err := minio.New(accountID+".r2.cloudflarestorage.com", &minio.Options{
		Creds:  credentials.NewStaticV4(accessKeyID, secretAccessKey, ""),
		Secure: true,
		Region: r2Region,
	})
	if err != nil {
		return nil, fmt.Errorf("create r2 client: %w", err)
	}
	return &R2{client: client, bucket: bucket}, nil
}

// Put stores data under key, replacing any file there.
func (s *R2) Put(ctx context.Context, key string, data []byte, contentType string) error {
	_, err := s.client.PutObject(
		ctx,
		s.bucket,
		key,
		bytes.NewReader(data),
		int64(len(data)),
		minio.PutObjectOptions{ContentType: contentType},
	)
	if err != nil {
		return fmt.Errorf("put %s: %w", key, r2Error(err))
	}
	return nil
}

// Get returns the file under key, up to maxBytes: a larger one is ErrInvalidResponse.
func (s *R2) Get(ctx context.Context, key string, maxBytes int64) (data []byte, err error) {
	object, err := s.client.GetObject(ctx, s.bucket, key, minio.GetObjectOptions{})
	if err != nil {
		return nil, fmt.Errorf("get %s: %w", key, r2Error(err))
	}
	defer func() {
		err = errors.Join(err, object.Close())
	}()
	// GetObject only prepares the request: the errors come with the first read.
	data, err = io.ReadAll(io.LimitReader(object, maxBytes+1))
	if err != nil {
		return nil, fmt.Errorf("get %s: %w", key, r2Error(err))
	}
	if int64(len(data)) > maxBytes {
		return nil, fmt.Errorf("get %s: larger than %d bytes: %w", key, maxBytes, ErrInvalidResponse)
	}
	return data, nil
}

// Delete removes the file under key; a missing file is not an error.
func (s *R2) Delete(ctx context.Context, key string) error {
	if err := s.client.RemoveObject(ctx, s.bucket, key, minio.RemoveObjectOptions{}); err != nil {
		return fmt.Errorf("delete %s: %w", key, r2Error(err))
	}
	return nil
}

// r2Error gives an answer of R2 the meaning the other clients give theirs; a network failure or a timeout stays as
// it is.
func r2Error(err error) error {
	var response minio.ErrorResponse
	if !errors.As(err, &response) || response.StatusCode == 0 {
		return err
	}
	switch {
	case response.Code == "NoSuchKey", response.StatusCode == http.StatusNotFound:
		return &StatusError{Status: response.StatusCode, Err: ErrNotFound}
	case response.StatusCode == http.StatusTooManyRequests:
		return &StatusError{Status: response.StatusCode, Err: &RateLimitedError{}}
	default:
		return &StatusError{Status: response.StatusCode, Err: fmt.Errorf("%w: %s", ErrUnexpectedStatus, response.Code)}
	}
}
