import * as THREE from "three";

type Mat = THREE.MeshStandardMaterial | THREE.MeshBasicMaterial | THREE.MeshLambertMaterial;

export type ShaderHook = (shader: THREE.WebGLProgramParametersWithUniforms) => void;

const MAPS = [
  "map", "alphaMap", "aoMap", "bumpMap", "displacementMap", "emissiveMap", "envMap", "lightMap",
  "metalnessMap", "normalMap", "roughnessMap", "specularMap",
] as const;

function hasHandlers(o: THREE.Object3D) {
  const h = (o as THREE.Object3D & { __r3f?: { handlers?: Record<string, unknown> } }).__r3f?.handlers;
  return !!h && Object.keys(h).length > 0;
}

function batchable(o: THREE.Object3D): o is THREE.Mesh<THREE.BufferGeometry, Mat> {
  const mesh = o as THREE.Mesh;
  if (!mesh.isMesh || (mesh as THREE.InstancedMesh).isInstancedMesh || (mesh as THREE.SkinnedMesh).isSkinnedMesh) return false;
  if (mesh.children.length || mesh.userData.batch) return false;
  if (mesh.raycast !== THREE.Mesh.prototype.raycast || mesh.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender) return false;
  if (mesh.customDepthMaterial || mesh.customDistanceMaterial || mesh.layers.mask !== 1) return false;
  const m = mesh.material as Mat & Record<string, unknown>;
  if (!m || Array.isArray(m) || !m.visible) return false;
  if (m.type !== "MeshStandardMaterial" && m.type !== "MeshBasicMaterial" && m.type !== "MeshLambertMaterial") return false;
  if (m.vertexColors || m.wireframe || m.alphaTest > 0 || m.alphaHash || m.clippingPlanes?.length) return false;
  if (m.blending === THREE.CustomBlending || m.stencilWrite || !m.colorWrite) return false;
  if (MAPS.some((k) => m[k])) return false;
  const g = mesh.geometry;
  if (!g?.attributes.position || !g.attributes.normal || g.morphAttributes.position) return false;
  if (g.drawRange.start !== 0 || g.drawRange.count !== Infinity) return false;
  return true;
}

function styleKey(mesh: THREE.Mesh, m: Mat, groupOrder: number) {
  const s = m as THREE.MeshStandardMaterial;
  const shadowable = mesh.userData.shadowable ?? !(m.transparent && m.opacity < 0.95);
  return [
    m.type, +m.transparent, m.blending, m.side, m.shadowSide ?? "-", +m.depthWrite, +m.depthTest, m.depthFunc,
    +m.toneMapped, +m.fog, +m.premultipliedAlpha, +m.dithering, +m.alphaToCoverage, +m.forceSinglePass,
    +!!s.flatShading, m.polygonOffset ? `${m.polygonOffsetFactor}/${m.polygonOffsetUnits}` : 0,
    s.envMapIntensity ?? 1, mesh.renderOrder, groupOrder, +shadowable, +mesh.frustumCulled,
  ].join("|");
}

function versionOf(g: THREE.BufferGeometry) {
  const p = g.attributes.position as THREE.BufferAttribute & THREE.InterleavedBufferAttribute;
  return p.isInterleavedBufferAttribute ? p.data.version : p.version;
}

interface Watch {
  o: THREE.Object3D;
  t: Float64Array;
  moving: boolean;
}

function readT(o: THREE.Object3D, out: Float64Array) {
  out[0] = o.position.x; out[1] = o.position.y; out[2] = o.position.z;
  out[3] = o.quaternion.x; out[4] = o.quaternion.y; out[5] = o.quaternion.z; out[6] = o.quaternion.w;
  out[7] = o.scale.x; out[8] = o.scale.y; out[9] = o.scale.z;
}

function sameT(o: THREE.Object3D, t: Float64Array) {
  return t[0] === o.position.x && t[1] === o.position.y && t[2] === o.position.z &&
    t[3] === o.quaternion.x && t[4] === o.quaternion.y && t[5] === o.quaternion.z && t[6] === o.quaternion.w &&
    t[7] === o.scale.x && t[8] === o.scale.y && t[9] === o.scale.z;
}

interface Part {
  mesh: THREE.Mesh<THREE.BufferGeometry, Mat>;
  mat: Mat;
  geo: THREE.BufferGeometry;
  version: number;
  chain: Watch[];
  key: string;
  start: number;
  count: number;
  live: boolean;
  shown: boolean;
  saved: Uint16Array | Uint32Array | null;
}

interface Batch {
  mesh: THREE.Mesh;
  anchor: THREE.Object3D;
  path: THREE.Object3D[];
  parts: Part[];
  data: Float32Array;
  tex: THREE.DataTexture;
  groupOrder: number;
  width: number;
}

const tmp = new THREE.Matrix4();
const nm = new THREE.Matrix3();
const v3 = new THREE.Vector3();

function relative(o: THREE.Object3D, top: THREE.Object3D, out: THREE.Matrix4) {
  out.identity();
  for (let p: THREE.Object3D | null = o; p && p !== top; p = p.parent) {
    if (p.matrixAutoUpdate) p.updateMatrix();
    out.premultiply(p.matrix);
  }
  return out;
}

function writePart(b: Batch, i: number, m: Mat) {
  const d = b.data;
  const s = m as THREE.MeshStandardMaterial;
  const o0 = i * 4;
  const o1 = (b.width + i) * 4;
  const o2 = (b.width * 2 + i) * 4;
  const c = m.color;
  const e = s.emissive;
  const k = e ? s.emissiveIntensity : 0;
  const er = e ? e.r * k : 0, eg = e ? e.g * k : 0, eb = e ? e.b * k : 0;
  const r = s.roughness ?? 1, mt = s.metalness ?? 0;
  if (d[o0] === Math.fround(c.r) && d[o0 + 1] === Math.fround(c.g) && d[o0 + 2] === Math.fround(c.b) && d[o0 + 3] === Math.fround(m.opacity) &&
    d[o1] === Math.fround(er) && d[o1 + 1] === Math.fround(eg) && d[o1 + 2] === Math.fround(eb) &&
    d[o2] === Math.fround(r) && d[o2 + 1] === Math.fround(mt)) return false;
  d[o0] = c.r; d[o0 + 1] = c.g; d[o0 + 2] = c.b; d[o0 + 3] = m.opacity;
  d[o1] = er; d[o1 + 1] = eg; d[o1 + 2] = eb; d[o1 + 3] = 1;
  d[o2] = r; d[o2 + 1] = mt;
  return true;
}

function hookFor(tex: THREE.DataTexture, type: string): ShaderHook {
  const lit = type !== "MeshBasicMaterial";
  const std = type === "MeshStandardMaterial";
  return (shader) => {
    shader.uniforms.uParts = { value: tex };
    const vary = "varying vec4 vPartA;\nvarying vec3 vPartB;\nvarying vec2 vPartC;\n";
    shader.vertexShader = `uniform highp sampler2D uParts;\nattribute float partId;\n${vary}` + shader.vertexShader.replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>
      int pid = int(partId + 0.5);
      vPartA = texelFetch(uParts, ivec2(pid, 0), 0);
      vPartB = texelFetch(uParts, ivec2(pid, 1), 0).rgb;
      vPartC = texelFetch(uParts, ivec2(pid, 2), 0).rg;`,
    );
    let f = vary + shader.fragmentShader.replace("vec4 diffuseColor = vec4( diffuse, opacity );", "vec4 diffuseColor = vPartA;");
    if (lit) f = f.replace("vec3 totalEmissiveRadiance = emissive;", "vec3 totalEmissiveRadiance = vPartB;");
    if (std) {
      f = f.replace("#include <roughnessmap_fragment>", "float roughnessFactor = vPartC.x;")
        .replace("#include <metalnessmap_fragment>", "float metalnessFactor = vPartC.y;");
    }
    shader.fragmentShader = f;
  };
}

/** Draws the still parts of one building in a few merged meshes that look exactly the same. */
export class Batcher {
  private watches: Watch[] = [];
  private byObj = new Map<THREE.Object3D, Watch>();
  private batches: Batch[] = [];
  private container: THREE.Object3D | null = null;
  private frames = 0;
  private age = 0;
  private built = false;
  private cursor = 0;

  constructor(private root: THREE.Object3D, private dress: (m: THREE.Material, hook: ShaderHook) => void) {}

  /** The building's own click area, so merged parts still answer to its clicks. */
  private findContainer() {
    const only = this.root.children.length === 1 ? this.root.children[0] : null;
    return only && hasHandlers(only) ? only : this.root;
  }

  private each(fn: (o: THREE.Object3D) => void) {
    const walk = (o: THREE.Object3D) => {
      for (const ch of o.children) {
        if (ch.userData.batch || ch.userData.noBatch || hasHandlers(ch)) continue;
        fn(ch);
        walk(ch);
      }
    };
    walk(this.container!);
  }

  private observe() {
    this.container = this.findContainer();
    this.each((o) => {
      const w = { o, t: new Float64Array(10), moving: false };
      readT(o, w.t);
      this.watches.push(w);
      this.byObj.set(o, w);
    });
  }

  update(dt: number) {
    if (!this.container) {
      this.observe();
      return;
    }
    if (!this.built) {
      this.frames++;
      this.age += Math.min(dt, 0.1);
      if (this.frames % 3 === 0) {
        for (const w of this.watches) if (!w.moving && !sameT(w.o, w.t)) w.moving = true;
      }
      if (this.frames >= 20 && this.age >= 1) {
        for (const w of this.watches) if (!w.moving && !sameT(w.o, w.t)) w.moving = true;
        this.build();
      }
      return;
    }
    for (const b of this.batches) this.sync(b);
    this.cursor++;
  }

  private build() {
    this.built = true;
    const container = this.container!;
    const groups = new Map<string, { anchor: THREE.Object3D; key: string; order: number; list: THREE.Mesh<THREE.BufferGeometry, Mat>[] }>();
    this.each((o) => {
      if (!batchable(o)) return;
      const w = this.byObj.get(o);
      if (!w || w.moving) return;
      let anchor: THREE.Object3D = container;
      let order: number | null = null;
      for (let p = o.parent; p && p !== container; p = p.parent) {
        if (!p.visible) return;
        if (order === null && (p as THREE.Group).isGroup) order = p.renderOrder;
        const pw = this.byObj.get(p);
        if (anchor === container && pw?.moving) anchor = p;
      }
      if (order === null) order = (container as THREE.Group).isGroup ? container.renderOrder : 0;
      o.userData.shadowable = !(o.material.transparent && o.material.opacity < 0.95);
      const key = styleKey(o, o.material, order);
      const id = `${anchor.id}:${key}`;
      let g = groups.get(id);
      if (!g) groups.set(id, (g = { anchor, key, order, list: [] }));
      g.list.push(o);
    });
    for (const g of groups.values()) if (g.list.length > 1) this.make(g.anchor, g.key, g.order, g.list);
  }

  private make(anchor: THREE.Object3D, key: string, order: number, list: THREE.Mesh<THREE.BufferGeometry, Mat>[]) {
    const container = this.container!;
    let verts = 0, idx = 0;
    for (const m of list) {
      verts += m.geometry.attributes.position.count;
      idx += m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count;
    }
    const pos = new Float32Array(verts * 3);
    const nor = new Float32Array(verts * 3);
    const ids = new Float32Array(verts);
    const index = verts > 65535 ? new Uint32Array(idx) : new Uint16Array(idx);
    const parts: Part[] = [];
    let vo = 0, io = 0;
    list.forEach((mesh, i) => {
      const g = mesh.geometry;
      const P = g.attributes.position, N = g.attributes.normal;
      relative(mesh, anchor, tmp);
      nm.getNormalMatrix(tmp);
      const flip = tmp.determinant() < 0;
      for (let j = 0; j < P.count; j++) {
        v3.fromBufferAttribute(P, j).applyMatrix4(tmp).toArray(pos, (vo + j) * 3);
        v3.fromBufferAttribute(N, j).applyMatrix3(nm).normalize().toArray(nor, (vo + j) * 3);
        ids[vo + j] = i;
      }
      const n = g.index ? g.index.count : P.count;
      const start = io;
      for (let j = 0; j + 2 < n; j += 3) {
        const a = g.index ? g.index.getX(j) : j;
        const b = g.index ? g.index.getX(j + 1) : j + 1;
        const c = g.index ? g.index.getX(j + 2) : j + 2;
        index[io++] = vo + a;
        index[io++] = vo + (flip ? c : b);
        index[io++] = vo + (flip ? b : c);
      }
      vo += P.count;
      const chain: Watch[] = [];
      for (let p: THREE.Object3D | null = mesh; p && p !== anchor; p = p.parent) chain.push(this.byObj.get(p)!);
      parts.push({ mesh, mat: mesh.material, geo: g, version: versionOf(g), chain, key, start, count: io - start, live: true, shown: true, saved: null });
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
    geo.setAttribute("partId", new THREE.BufferAttribute(ids, 1));
    geo.setIndex(new THREE.BufferAttribute(index, 1));
    geo.computeBoundingSphere();
    geo.computeBoundingBox();

    const first = list[0];
    const src = first.material;
    const mat = src.clone() as Mat;
    mat.color.setRGB(1, 1, 1);
    mat.opacity = 1;
    const s = mat as THREE.MeshStandardMaterial;
    if (s.emissive) {
      s.emissive.setRGB(0, 0, 0);
      s.emissiveIntensity = 1;
    }
    const width = parts.length;
    const data = new Float32Array(width * 4 * 3);
    const tex = new THREE.DataTexture(data, width, 3, THREE.RGBAFormat, THREE.FloatType);
    tex.minFilter = tex.magFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    this.dress(mat, hookFor(tex, mat.type));

    const merged = new THREE.Mesh(geo, mat);
    merged.userData.batch = true;
    merged.renderOrder = first.renderOrder;
    merged.frustumCulled = first.frustumCulled;
    merged.castShadow = first.castShadow;
    merged.receiveShadow = first.receiveShadow;
    merged.matrixAutoUpdate = false;
    const holder = new THREE.Group();
    holder.userData.batch = true;
    holder.renderOrder = order;
    holder.add(merged);
    container.add(holder);

    const path: THREE.Object3D[] = [];
    for (let p: THREE.Object3D | null = anchor; p && p !== container; p = p.parent) path.push(p);
    const batch: Batch = { mesh: merged, anchor, path, parts, data, tex, groupOrder: order, width };
    parts.forEach((p, i) => {
      writePart(batch, i, p.mat);
      p.mesh.layers.mask = 0;
    });
    tex.needsUpdate = true;
    this.batches.push(batch);
    this.sync(batch);
  }

  private show(b: Batch, p: Part, on: boolean) {
    if (p.shown === on) return;
    p.shown = on;
    const index = b.mesh.geometry.index!;
    const arr = index.array as Uint16Array | Uint32Array;
    if (on) arr.set(p.saved!, p.start);
    else {
      p.saved ??= arr.slice(p.start, p.start + p.count);
      arr.fill(0, p.start, p.start + p.count);
    }
    index.addUpdateRange(p.start, p.count);
    index.needsUpdate = true;
  }

  private release(b: Batch, p: Part) {
    p.live = false;
    p.mesh.layers.mask = 1;
    this.show(b, p, false);
  }

  private sync(b: Batch) {
    let visible = true;
    tmp.identity();
    for (const p of b.path) {
      if (!p.visible) visible = false;
      if (p.matrixAutoUpdate) p.updateMatrix();
      tmp.premultiply(p.matrix);
    }
    b.mesh.visible = visible && (b.anchor === this.container || !!b.path[b.path.length - 1]?.parent);
    b.mesh.matrix.copy(tmp);
    b.mesh.matrixWorldNeedsUpdate = true;
    let dirty = false;
    const checkStyle = this.cursor % 20 === 0;
    let lead: Part | null = null;
    for (let i = 0; i < b.parts.length; i++) {
      const p = b.parts[i];
      if (!p.live) continue;
      const m = p.mesh;
      let ok = m.material === p.mat && m.geometry === p.geo && p.mat.visible &&
        versionOf(p.geo) === p.version;
      let shown = true;
      if (ok) {
        for (const w of p.chain) {
          if (!w.o.parent || !sameT(w.o, w.t)) { ok = false; break; }
          if (!w.o.visible) shown = false;
        }
      }
      if (ok && checkStyle && styleKey(m, p.mat, b.groupOrder) !== p.key) ok = false;
      if (!ok) {
        this.release(b, p);
        continue;
      }
      this.show(b, p, shown);
      lead ??= p;
      if (writePart(b, i, p.mat)) dirty = true;
    }
    if (dirty) b.tex.needsUpdate = true;
    if (lead) {
      b.mesh.castShadow = lead.mesh.castShadow;
      b.mesh.receiveShadow = lead.mesh.receiveShadow;
    } else b.mesh.visible = false;
  }

  dispose() {
    for (const b of this.batches) {
      for (const p of b.parts) if (p.live) p.mesh.layers.mask = 1;
      b.mesh.parent?.removeFromParent();
      b.mesh.geometry.dispose();
      (b.mesh.material as THREE.Material).dispose();
      b.tex.dispose();
    }
    this.batches = [];
    this.watches = [];
    this.byObj.clear();
    this.container = null;
    this.built = false;
    this.frames = 0;
    this.age = 0;
  }
}
