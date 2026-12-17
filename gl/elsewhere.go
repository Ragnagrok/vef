//go:build !js

package gl

import "github.com/Ragnagrok/vef/dom"

type Texture struct{}

type Scene struct{}

const needsBrowser = "this needs a browser: build the program with vef web or vef serve"

func Load(string, bool) (*Texture, error)                        { panic(needsBrowser) }
func Begin(dom.Value, float64, float64, float64, float64) *Scene { panic(needsBrowser) }
func (*Scene) Use(string, string)                                {}
func (*Scene) Matrix(string, []float64)                          {}
func (*Scene) Numbers(string, []float64)                         {}
func (*Scene) Texture(string, *Texture)                          {}
func (*Scene) Draw(*Mesh)                                        {}
