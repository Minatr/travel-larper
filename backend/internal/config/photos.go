package config

import (
	"fmt"
	"os"
	"time"
)

// Settings of the profile photos, kept in Cloudflare R2.
const (
	// PhotoMaxBytes caps an uploaded photo: a 1024-pixel JPEG from the browser's canvas stays well below.
	PhotoMaxBytes = 300 << 10
	// PhotoMinSide and PhotoMaxSide bound the side of the square photo, in pixels: the browser sends 512.
	PhotoMinSide = 64
	PhotoMaxSide = 1024
	// PhotoJPEGQuality is the quality of the JPEG the server encodes again, which drops the metadata.
	PhotoJPEGQuality = 85
	// PhotoUploadsPerHour is per account, uploads and removals together: far above trying a few crops.
	PhotoUploadsPerHour = 10
	// R2Timeout bounds each call to R2: a small file, sent from the same continent.
	R2Timeout = 10 * time.Second
	// PhotoStorageLimitBytes is the space past which new photos are refused: below R2's free 10 GB (decimal, as
	// Cloudflare counts them), which R2 itself cannot cap.
	PhotoStorageLimitBytes int64 = 9_000_000_000
)

// R2Settings are the credentials of the bucket of the photos. The bucket and its key differ between the local dev and
// the production; the key is limited to its bucket.
type R2Settings struct {
	AccountID       string
	AccessKeyID     string
	SecretAccessKey string
	Bucket          string
}

// String hides the two keys, so that no log, error or failed test prints them; the account and the bucket are not
// secret.
func (s R2Settings) String() string {
	return fmt.Sprintf("{AccountID:%s Bucket:%s keys set:%t}", s.AccountID, s.Bucket,
		s.AccessKeyID != "" && s.SecretAccessKey != "")
}

// Configured tells whether every setting is there: without them, the photos are off and the rest of the app works.
func (s R2Settings) Configured() bool {
	return s.AccountID != "" && s.AccessKeyID != "" && s.SecretAccessKey != "" && s.Bucket != ""
}

func loadR2Settings() R2Settings {
	return R2Settings{
		AccountID:       os.Getenv("R2_ACCOUNT_ID"),
		AccessKeyID:     os.Getenv("R2_ACCESS_KEY_ID"),
		SecretAccessKey: os.Getenv("R2_SECRET_ACCESS_KEY"),
		Bucket:          os.Getenv("R2_BUCKET"),
	}
}
