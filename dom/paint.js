// The browser's side of what a program in a server paints in a canvas
// (Vef.WebGL): package gl writes down what it would do here (gl/elsewhere.go),
// and this does it. live.js brings it when a page paints something.
const programs = {}, meshes = {}, images = [], scenes = new WeakMap();

export const load = async (url, pixels) => {
  const image = new Image();
  image.crossOrigin = "anonymous";
  await new Promise((done, bad) => { image.onload = done; image.onerror = () => bad(Error("cannot load " + url)); image.src = url; });
  const { width: w, height: h } = image;
  if (!w || !h || w & (w - 1) || h & (h - 1)) throw Error(url + ": the sides of a texture are a power of two, as 256");
  return images.push({ image, pixels }) - 1;
};

const sceneOf = (canvas) => {
  let s = scenes.get(canvas);
  if (!s) {
    const gl = canvas.getContext("webgl", { alpha: true, antialias: true, depth: true });
    if (!gl) throw Error("this browser has no WebGL");
    scenes.set(canvas, (s = { gl, programs: {}, buffers: {}, textures: {}, using: null, units: 0 }));
  }
  return s;
};

const compiled = (gl, [vertex, fragment]) => {
  const program = gl.createProgram();
  for (const [kind, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const s = gl.createShader(kind);
    gl.shaderSource(s, source);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error("a shader does not compile:\n" + gl.getShaderInfoLog(s));
    gl.attachShader(program, s);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error("the two shaders do not fit:\n" + gl.getProgramInfoLog(program));
  return { program, uniforms: {}, attributes: {} };
};

const uniform = ({ gl, using }, name) => {
  const u = (using.uniforms[name] ??= gl.getUniformLocation(using.program, name));
  if (!u) throw Error("no shader uses a uniform " + name);
  return u;
};

const does = {
  program: (s, id, ...sources) => { programs[id] = sources; },
  mesh: (s, id, names, sizes, corners, data) => {
    meshes[id] = { names, sizes, corners, data: new Float32Array(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)).buffer) };
  },
  begin: ({ gl }, ...colour) => {
    gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
    gl.enable(gl.DEPTH_TEST);
    gl.clearColor(...colour);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  },
  use: (s, id) => {
    s.using = s.programs[id] ??= compiled(s.gl, programs[id]);
    s.gl.useProgram(s.using.program);
    s.units = 0;
  },
  matrix: (s, name, ns) => s.gl.uniformMatrix4fv(uniform(s, name), false, ns),
  numbers: (s, name, ns) => s.gl["uniform" + ns.length + "fv"](uniform(s, name), ns),
  texture: (s, name, id) => {
    const { gl } = s;
    gl.activeTexture(gl.TEXTURE0 + s.units);
    if (s.textures[id]) gl.bindTexture(gl.TEXTURE_2D, s.textures[id]);
    else {
      const { image, pixels } = images[id];
      gl.bindTexture(gl.TEXTURE_2D, (s.textures[id] = gl.createTexture()));
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
      if (!pixels) gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, pixels ? gl.NEAREST : gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, pixels ? gl.NEAREST : gl.LINEAR_MIPMAP_LINEAR);
    }
    gl.uniform1i(uniform(s, name), s.units++);
  },
  draw: (s, id) => {
    const { gl, using } = s, { names, sizes, corners, data } = meshes[id];
    const made = s.buffers[id];
    gl.bindBuffer(gl.ARRAY_BUFFER, (s.buffers[id] ??= gl.createBuffer()));
    if (!made) gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    const stride = 4 * sizes.reduce((a, b) => a + b, 0);
    let from = 0;
    names.forEach((name, i) => {
      const a = (using.attributes[name] ??= gl.getAttribLocation(using.program, name));
      if (a < 0) throw Error("the vertex shader uses no attribute " + name);
      gl.enableVertexAttribArray(a);
      gl.vertexAttribPointer(a, sizes[i], gl.FLOAT, false, stride, from);
      from += 4 * sizes[i];
    });
    gl.drawArrays(gl.TRIANGLES, 0, corners);
  },
};

export const paint = (canvas, what) => {
  const s = sceneOf(canvas);
  for (const [name, ...args] of what) does[name](s, ...args);
};
