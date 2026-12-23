//go:build js

package gl

import (
	"context"
	"errors"
	"syscall/js"
	"unsafe"

	"github.com/Ragnagrok/vef/dom"
)

// Scene is a canvas, with what it already sent to the card: each canvas has
// programs, meshes and textures of its own.
type Scene struct {
	canvas, gl js.Value
	programs   map[[2]string]*program
	buffers    map[*Mesh]js.Value
	textures   map[*Texture]js.Value
	using      *program
	units      int // the textures of the entity being drawn
}

type program struct {
	js.Value
	uniforms, attributes map[string]js.Value
}

// The canvases seen: each has its number in a property of its own.
var scenes []*Scene

func sceneOf(canvas dom.Value) *Scene {
	if n := canvas.Get("vefScene"); n.Type() == js.TypeNumber {
		return scenes[n.Int()]
	}
	gl := canvas.Call("getContext", "webgl", map[string]any{"alpha": true, "antialias": true, "depth": true})
	if gl.IsNull() {
		panic("this browser has no WebGL")
	}
	s := &Scene{canvas: canvas, gl: gl, programs: map[[2]string]*program{}, buffers: map[*Mesh]js.Value{}, textures: map[*Texture]js.Value{}}
	canvas.Set("vefScene", len(scenes))
	scenes = append(scenes, s)
	return s
}

const (
	depthTest      = 0x0B71
	colorAndDepth  = 0x4000 | 0x0100
	arrayBuffer    = 0x8892
	staticDraw     = 0x88E4
	float          = 0x1406
	triangles      = 0x0004
	vertexShader   = 0x8B31
	fragmentShader = 0x8B30
	compileStatus  = 0x8B81
	linkStatus     = 0x8B82
	texture2D      = 0x0DE1
	texture0       = 0x84C0
	rgba           = 0x1908
	unsignedByte   = 0x1401
	flipY          = 0x9240
	magFilter      = 0x2800
	minFilter      = 0x2801
	nearest        = 0x2600
	linear         = 0x2601
	linearMipmap   = 0x2703
)

// Begin clears a canvas, whose size may have changed.
func Begin(canvas dom.Value, r, g, b, a float64) *Scene {
	s := sceneOf(canvas)
	s.gl.Call("viewport", 0, 0, canvas.Get("width"), canvas.Get("height"))
	s.gl.Call("enable", depthTest)
	s.gl.Call("clearColor", r, g, b, a)
	s.gl.Call("clear", colorAndDepth)
	return s
}

func (s *Scene) shader(kind int, source string) js.Value {
	sh := s.gl.Call("createShader", kind)
	s.gl.Call("shaderSource", sh, source)
	s.gl.Call("compileShader", sh)
	if !s.gl.Call("getShaderParameter", sh, compileStatus).Bool() {
		panic("a shader does not compile:\n" + s.gl.Call("getShaderInfoLog", sh).String())
	}
	return sh
}

// Use chooses the programs of the next entity.
func (s *Scene) Use(vertex, fragment string) {
	key := [2]string{vertex, fragment}
	p := s.programs[key]
	if p == nil {
		p = &program{s.gl.Call("createProgram"), map[string]js.Value{}, map[string]js.Value{}}
		s.gl.Call("attachShader", p.Value, s.shader(vertexShader, vertex))
		s.gl.Call("attachShader", p.Value, s.shader(fragmentShader, fragment))
		s.gl.Call("linkProgram", p.Value)
		if !s.gl.Call("getProgramParameter", p.Value, linkStatus).Bool() {
			panic("the two shaders do not fit:\n" + s.gl.Call("getProgramInfoLog", p.Value).String())
		}
		s.programs[key] = p
	}
	s.gl.Call("useProgram", p.Value)
	s.using, s.units = p, 0
}

func (s *Scene) uniform(name string) js.Value {
	u, ok := s.using.uniforms[name]
	if !ok {
		u = s.gl.Call("getUniformLocation", s.using.Value, name)
		if u.IsNull() {
			panic("no shader uses a uniform " + name)
		}
		s.using.uniforms[name] = u
	}
	return u
}

// floats is a Float32Array with these numbers.
func floats(ns []float32) js.Value {
	bytes := js.Global().Get("Uint8Array").New(4 * len(ns))
	if len(ns) > 0 {
		js.CopyBytesToJS(bytes, unsafe.Slice((*byte)(unsafe.Pointer(&ns[0])), 4*len(ns)))
	}
	return js.Global().Get("Float32Array").New(bytes.Get("buffer"))
}

func narrow(ns []float64) js.Value {
	fs := make([]float32, len(ns))
	for i, n := range ns {
		fs[i] = float32(n)
	}
	return floats(fs)
}

func (s *Scene) Matrix(name string, m []float64) {
	s.gl.Call("uniformMatrix4fv", s.uniform(name), false, narrow(m))
}

func (s *Scene) Numbers(name string, ns []float64) {
	s.gl.Call([]string{"uniform1fv", "uniform2fv", "uniform3fv", "uniform4fv"}[len(ns)-1], s.uniform(name), narrow(ns))
}

func (s *Scene) Draw(m *Mesh) {
	b, ok := s.buffers[m]
	if !ok {
		b = s.gl.Call("createBuffer")
		s.gl.Call("bindBuffer", arrayBuffer, b)
		s.gl.Call("bufferData", arrayBuffer, floats(m.data), staticDraw)
		s.buffers[m] = b
	}
	s.gl.Call("bindBuffer", arrayBuffer, b)
	at := 0
	for i, name := range m.names {
		a, ok := s.using.attributes[name]
		if !ok {
			a = s.gl.Call("getAttribLocation", s.using.Value, name)
			if a.Int() < 0 {
				panic("the vertex shader uses no attribute " + name)
			}
			s.using.attributes[name] = a
		}
		s.gl.Call("enableVertexAttribArray", a)
		s.gl.Call("vertexAttribPointer", a, m.sizes[i], float, false, 4*m.stride, 4*at)
		at += m.sizes[i]
	}
	s.gl.Call("drawArrays", triangles, 0, m.corners)
}

// --- textures ---

type Texture struct {
	image  js.Value
	pixels bool
}

// Load waits for an image.
func Load(_ context.Context, url string, pixels bool) (*Texture, error) {
	image := js.Global().Get("Image").New()
	done := make(chan error, 1)
	g := js.FuncOf(func(_ js.Value, args []js.Value) any {
		if args[0].Get("type").String() == "load" {
			done <- nil
		} else {
			done <- errors.New("cannot load " + url)
		}
		return nil
	})
	defer g.Release()
	image.Set("onload", g)
	image.Set("onerror", g)
	image.Set("crossOrigin", "anonymous")
	image.Set("src", url)
	if err := <-done; err != nil {
		return nil, err
	}
	w, h := image.Get("width").Int(), image.Get("height").Int()
	if w == 0 || h == 0 || w&(w-1) != 0 || h&(h-1) != 0 {
		return nil, errors.New(url + ": the sides of a texture are a power of two, as 256")
	}
	return &Texture{image, pixels}, nil
}

func (s *Scene) Texture(name string, t *Texture) {
	s.gl.Call("activeTexture", texture0+s.units)
	made, ok := s.textures[t]
	if !ok {
		made = s.gl.Call("createTexture")
		s.gl.Call("bindTexture", texture2D, made)
		s.gl.Call("pixelStorei", flipY, true)
		s.gl.Call("texImage2D", texture2D, 0, rgba, rgba, unsignedByte, t.image)
		mag, min := linear, linearMipmap
		if t.pixels {
			mag, min = nearest, nearest
		} else {
			s.gl.Call("generateMipmap", texture2D)
		}
		s.gl.Call("texParameteri", texture2D, magFilter, mag)
		s.gl.Call("texParameteri", texture2D, minFilter, min)
		s.textures[t] = made
	}
	s.gl.Call("bindTexture", texture2D, made)
	s.gl.Call("uniform1i", s.uniform(name), s.units)
	s.units++
}
