// Package cli holds the terminal helpers of the server commands (create-admin, reset-admin-2fa): reading answers,
// drawing a QR code and setting up the two-factor authentication of an admin.
package cli

import (
	"fmt"
	"io"
	"strings"

	"github.com/boombuler/barcode/qr"
)

// The white margin that scanners need around a QR code, in modules.
const quietZone = 2

// WriteQRCode draws content as a QR code with block characters, two module rows per text line. The light modules are
// the drawn ones: on the usual dark terminal they show as white, as a scanner expects.
func WriteQRCode(w io.Writer, content string) error {
	code, err := qr.Encode(content, qr.M, qr.Auto)
	if err != nil {
		return fmt.Errorf("encode QR code: %w", err)
	}
	size := code.Bounds().Dx()
	light := func(x, y int) bool {
		if x < 0 || y < 0 || x >= size || y >= size {
			return true
		}
		red, _, _, _ := code.At(x, y).RGBA()
		return red != 0
	}

	var drawing strings.Builder
	for y := -quietZone; y < size+quietZone; y += 2 {
		for x := -quietZone; x < size+quietZone; x++ {
			drawing.WriteString(halfBlock(light(x, y), light(x, y+1)))
		}
		drawing.WriteByte('\n')
	}
	if _, err := io.WriteString(w, drawing.String()); err != nil {
		return fmt.Errorf("write QR code: %w", err)
	}
	return nil
}

func halfBlock(top, bottom bool) string {
	switch {
	case top && bottom:
		return "█"
	case top:
		return "▀"
	case bottom:
		return "▄"
	default:
		return " "
	}
}
