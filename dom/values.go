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

func (f Files) Len() Int        { return Int(len(f)) }
func (f Files) At(i Int) JSFile { return f[i] }

func steps(path string) []string {
	if path == "" {
		return nil
	}
	return strings.Split(path, ".")
}

// Made is what a part of a page is made from, to know if it is the same.
type Made = any

func MadeOf[T any](x T) Made { return x }

// Same says whether two are equal, as far as Go compares them: a pointer, as
// a list is, is equal only to itself. What holds a function or a slice cannot
// be compared, and is taken as another.
func Same(a, b Made) (same bool) {
	defer func() { _ = recover() }()
	return a == b
}
