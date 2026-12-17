// vef builds a page written in Hago with Vef.
//
//	vef web DIR [-o OUT]      build the program in DIR as a web page into OUT (DIR/web by default)
//	vef serve DIR [PORT]      build it and show it on localhost (8080 by default)
//
// DIR has the program, Main.hgo, with the modules it imports and the files the
// page asks for (images, data), which are copied next to it. If there is an
// index.html it is the page; if not, one that only starts the program, in the
// element whose id is vef. HAGO is the Hago compiler, hago on the PATH if it
// is not set.
package main

import (
	_ "embed"
	"errors"
	"fmt"
	"io/fs"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
)

//go:embed index.html
var index string

const usage = `usage: vef web DIR [-o OUT]    build the program in DIR as a web page
       vef serve DIR [PORT]   build it and show it on localhost (8080)`

func main() {
	args := os.Args[1:]
	var err error
	switch {
	case len(args) == 2 && args[0] == "web":
		err = web(args[1], filepath.Join(args[1], "web"))
	case len(args) == 4 && args[0] == "web" && args[2] == "-o":
		err = web(args[1], args[3])
	case (len(args) == 2 || len(args) == 3) && args[0] == "serve":
		err = serve(args[1], append(args, "8080")[2])
	default:
		fmt.Fprintln(os.Stderr, usage)
		os.Exit(2)
	}
	if err != nil {
		// what hago and go say is already there
		if !errors.As(err, new(*exec.ExitError)) {
			fmt.Fprintln(os.Stderr, "vef:", err)
		}
		os.Exit(1)
	}
}

func web(dir, out string) error {
	program := filepath.Join(dir, "Main.hgo")
	if _, err := os.Stat(program); err != nil {
		return fmt.Errorf("%s has no Main.hgo", dir)
	}
	// the Go is built in the program's Go module, for the packages it uses
	root, err := output(dir, "go", "env", "GOMOD")
	if err != nil {
		return err
	}
	if root == "" || root == os.DevNull {
		return fmt.Errorf("%s is in no Go module: go mod init, and then go get github.com/Ragnagrok/vef", dir)
	}
	root = filepath.Dir(root)
	build := filepath.Join(dir, ".vef")
	if err := os.MkdirAll(build, 0o755); err != nil {
		return err
	}
	defer os.RemoveAll(build)
	hago := os.Getenv("HAGO")
	if hago == "" {
		hago = "hago"
	}
	compile := []string{"build"}
	if _, err := os.Stat(filepath.Join(root, "Vef.hgo")); err == nil {
		compile = append(compile, "-i", root) // one of Vef's own examples
	}
	main := filepath.Join(build, "main.go")
	// GOOS also for hago: the Go of a program with threads is another for a browser
	if err := run("", []string{"GOOS=js"}, hago, append(compile, program, "-o", main)...); err != nil {
		return err
	}
	if err := os.MkdirAll(out, 0o755); err != nil {
		return err
	}
	out, err = filepath.Abs(out)
	if err != nil {
		return err
	}
	// without this machine's paths or a build ID, so that the same program is the same bytes
	if err := run(build, []string{"GOOS=js", "GOARCH=wasm"}, "go", "build", "-trimpath", "-ldflags=-s -w -buildid=", "-o", filepath.Join(out, "page.wasm"), "main.go"); err != nil {
		return err
	}
	goroot, err := output(dir, "go", "env", "GOROOT")
	if err != nil {
		return err
	}
	start, err := os.ReadFile(filepath.Join(goroot, "lib", "wasm", "wasm_exec.js"))
	if err != nil {
		return err
	}
	if err := os.WriteFile(filepath.Join(out, "wasm_exec.js"), start, 0o644); err != nil {
		return err
	}
	full, err := filepath.Abs(dir)
	if err != nil {
		return err
	}
	page := strings.ReplaceAll(index, "VEF_TITLE", filepath.Base(full))
	if err := os.WriteFile(filepath.Join(out, "index.html"), []byte(page), 0o644); err != nil {
		return err
	}
	return files(full, out)
}

// files copies those the page asks for: all but Hago's and Go's source, what
// is hidden, and the pages built.
func files(dir, out string) error {
	return filepath.WalkDir(dir, func(path string, d fs.DirEntry, err error) error {
		if err != nil || path == dir {
			return err
		}
		name := d.Name()
		if d.IsDir() {
			if name[0] == '.' || path == out || path == filepath.Join(dir, "web") {
				return fs.SkipDir
			}
			return nil
		}
		ext := filepath.Ext(name)
		if name[0] == '.' || ext == ".hgo" || ext == ".go" || name == "go.mod" || name == "go.sum" {
			return nil
		}
		rel, err := filepath.Rel(dir, path)
		if err != nil {
			return err
		}
		b, err := os.ReadFile(path)
		if err != nil {
			return err
		}
		to := filepath.Join(out, rel)
		if err := os.MkdirAll(filepath.Dir(to), 0o755); err != nil {
			return err
		}
		return os.WriteFile(to, b, 0o644)
	})
}

func serve(dir, port string) error {
	out, err := os.MkdirTemp("", "vef-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(out)
	if err := web(dir, out); err != nil {
		return err
	}
	at := "localhost:" + port
	fmt.Println("http://" + at)
	server := http.FileServer(http.Dir(out))
	return http.ListenAndServe(at, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// a page just built is not the one the browser has
		w.Header().Set("Cache-Control", "no-store")
		server.ServeHTTP(w, r)
	}))
}

func run(dir string, env []string, name string, args ...string) error {
	c := exec.Command(name, args...)
	c.Dir, c.Env, c.Stderr = dir, append(os.Environ(), env...), os.Stderr
	return c.Run()
}

func output(dir, name string, args ...string) (string, error) {
	c := exec.Command(name, args...)
	c.Dir, c.Stderr = dir, os.Stderr
	b, err := c.Output()
	return strings.TrimSpace(string(b)), err
}
