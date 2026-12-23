//go:build !js

package gl

import (
	"context"
	"encoding/base64"
	"encoding/binary"
	"math"

	"github.com/Ragnagrok/vef/dom"
)

// Texture is an image that the browser of a page has, by its number there.
type Texture struct{ id int }

// Scene is what is to be painted in a canvas, for a page whose browser is
// somewhere else: it goes there, and dom/paint.js paints it. What does not
// change from one time to the next, as a mesh, goes once.
type Scene struct{ *dom.Painting }

// Load waits for an image.
func Load(ctx context.Context, url string, pixels bool) (*Texture, error) {
	id, err := dom.Load(ctx, url, pixels)
	if err != nil {
		return nil, err
	}
	return &Texture{id}, nil
}

func Begin(canvas dom.Value, r, g, b, a float64) *Scene {
	s := &Scene{dom.PaintingOf(canvas)}
	s.Do("begin", r, g, b, a)
	return s
}

func (s *Scene) Use(vertex, fragment string) {
	s.Do("use", s.Once([2]string{vertex, fragment}, func(id int) []any { return []any{"program", id, vertex, fragment} }))
}

func (s *Scene) Matrix(name string, m []float64)   { s.Do("matrix", name, narrow(m)) }
func (s *Scene) Numbers(name string, ns []float64) { s.Do("numbers", name, narrow(ns)) }
func (s *Scene) Texture(name string, t *Texture)   { s.Do("texture", name, t.id) }

func (s *Scene) Draw(m *Mesh) {
	s.Do("draw", s.Once(m, func(id int) []any {
		data := make([]byte, 0, 4*len(m.data))
		for _, n := range m.data {
			data = binary.LittleEndian.AppendUint32(data, math.Float32bits(n))
		}
		return []any{"mesh", id, m.names, m.sizes, m.corners, base64.StdEncoding.EncodeToString(data)}
	}))
}

// narrow has them as the card does, which is also shorter.
func narrow(ns []float64) []float32 {
	fs := make([]float32, len(ns))
	for i, n := range ns {
		fs[i] = float32(n)
	}
	return fs
}
