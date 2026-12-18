// Package gl is what Vef.WebGL calls of WebGL.
package gl

// Mesh is the corners of some triangles: for each, the numbers of each
// attribute, one after the other.
type Mesh struct {
	names   []string
	sizes   []int
	stride  int
	corners int
	data    []float32
}

func NewMesh(names []string, sizes []Int, data []float64) *Mesh {
	m := &Mesh{names: names, data: make([]float32, len(data))}
	for _, n := range sizes {
		m.sizes = append(m.sizes, int(n))
		m.stride += int(n)
	}
	if m.stride > 0 {
		m.corners = len(data) / m.stride
	}
	for i, n := range data {
		m.data[i] = float32(n)
	}
	return m
}
