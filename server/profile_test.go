package main

import (
	"bytes"
	"encoding/base64"
	"image"
	"image/png"
	"testing"
)

func TestDecodeAvatarRejectsIncompleteImage(t *testing.T) {
	var pngFile bytes.Buffer
	if err := png.Encode(&pngFile, image.NewRGBA(image.Rect(0, 0, 2, 2))); err != nil {
		t.Fatal(err)
	}
	encoded := base64.StdEncoding.EncodeToString
	if _, mime, err := decodeAvatar(encoded(pngFile.Bytes())); err != nil || mime != "image/png" {
		t.Fatalf("valid PNG: mime=%q, err=%v", mime, err)
	}
	incomplete := pngFile.Bytes()[:pngFile.Len()-12]
	if _, _, err := decodeAvatar(encoded(incomplete)); err == nil {
		t.Fatal("incomplete PNG accepted")
	}
}
