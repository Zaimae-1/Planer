package main

import (
	"encoding/json"
	"testing"
)

func TestDocumentRichContentValidation(t *testing.T) {
	for _, tc := range []struct {
		name    string
		content string
		valid   bool
	}{
		{"empty page", `{"type":"doc","content":[{"type":"paragraph"}]}`, true},
		{"formatted text", `{"type":"doc","content":[{"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"Judul","marks":[{"type":"bold"}]}]},{"type":"horizontalRule"}]}`, true},
		{"nested text blocks", `{"type":"doc","content":[{"type":"table","content":[{"type":"tableRow","content":[{"type":"tableCell","content":[{"type":"taskList","content":[{"type":"taskItem","attrs":{"checked":true},"content":[{"type":"paragraph"}]}]}]}]}]}]}`, true},
		{"unknown block", `{"type":"doc","content":[{"type":"unknown"}]}`, false},
		{"wrong nesting", `{"type":"doc","content":[{"type":"paragraph","content":[{"type":"tableRow"}]}]}`, false},
		{"missing text", `{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text"}]}]}`, false},
		{"unknown mark", `{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Contoh","marks":[{"type":"unknown"}]}]}]}`, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			note := document{Title: "Catatan", Content: json.RawMessage(tc.content)}
			if err := note.validate(); (err == nil) != tc.valid {
				t.Fatalf("validate() = %v, want valid=%t", err, tc.valid)
			}
		})
	}
}
