// Package dom is what Vef's modules call of the browser. It is built for
// GOOS=js; elsewhere, where a program's tests run, only what does not need a
// page works, and the rest panics saying so.
package dom

import (
	"strconv"
	"strings"
)

// Shown is a number as CSS and SVG take it: 400, 0.5.
func Shown(n float64) string { return strconv.FormatFloat(n, 'f', -1, 64) }

// Files are those a user chose.
type Files []JSFile

func (f Files) Len() int        { return len(f) }
func (f Files) At(i int) JSFile { return f[i] }

func steps(path string) []string {
	if path == "" {
		return nil
	}
	return strings.Split(path, ".")
}
