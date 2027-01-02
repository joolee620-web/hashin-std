(function (global) {
  'use strict';

  const GLB_MAGIC = 0x46546C67; // 'glTF'
  const CHUNK_JSON = 0x4E4F534A; // 'JSON'
  const CHUNK_BIN = 0x004E4942; // 'BIN\0'

  const COMP_SIZES = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
  const TYPE_COUNTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

  function readDataUri(uri) {
    const idx = uri.indexOf(',');
    if (idx < 0) return null;
    const bin = atob(uri.slice(idx + 1));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes.buffer;
  }

  function readAccessor(gltf, binBuf, accessorIdx) {
    if (accessorIdx == null || !gltf.accessors || !gltf.accessors[accessorIdx]) return null;
    const acc = gltf.accessors[accessorIdx];
    const bv = gltf.bufferViews && gltf.bufferViews[acc.bufferView];
    if (!bv || !binBuf) return null;
    const compSize = COMP_SIZES[acc.componentType] || 4;
    const numComp = TYPE_COUNTS[acc.type] || 1;
    const byteOffset = (bv.byteOffset || 0) + (acc.byteOffset || 0);
    const stride = bv.byteStride || (compSize * numComp);
    const count = acc.count || 0;
    const dv = new DataView(binBuf);
    const out = acc.componentType === 5126
      ? new Float32Array(count * numComp)
      : (acc.componentType === 5125 ? new Uint32Array(count * numComp) : new Uint16Array(count * numComp));

    for (let i = 0; i < count; i++) {
      const base = byteOffset + i * stride;
      for (let c = 0; c < numComp; c++) {
        const off = base + c * compSize;
        if (off + compSize > binBuf.byteLength) break;
        let v = 0;
        if (acc.componentType === 5126) v = dv.getFloat32(off, true);
        else if (acc.componentType === 5125) v = dv.getUint32(off, true);
        else if (acc.componentType === 5123) v = dv.getUint16(off, true);
        else if (acc.componentType === 5121) v = dv.getUint8(off);
        else if (acc.componentType === 5122) v = dv.getInt16(off, true);
        else if (acc.componentType === 5120) v = dv.getInt8(off);
        out[i * numComp + c] = v;
      }
    }
    return { array: out, numComp: numComp, count: count };
  }

  function parseGlbBuffer(buf) {
    if (!buf || buf.byteLength < 20) throw new Error('GLB 파일이 너무 작거나 손상되었습니다.');
    const dv = new DataView(buf);
    const magic = dv.getUint32(0, true);
    if (magic === GLB_MAGIC) {
      const version = dv.getUint32(4, true);
      if (version !== 2) throw new Error('glTF 2.0 바이너리(.glb)만 지원합니다.');
      let offset = 12;
      let gltf = null;
      let binBuf = null;
      const decoder = new TextDecoder('utf-8');
      while (offset + 8 <= buf.byteLength) {
        const chunkLen = dv.getUint32(offset, true);
        const chunkType = dv.getUint32(offset + 4, true);
        offset += 8;
        if (offset + chunkLen > buf.byteLength) break;
        if (chunkType === CHUNK_JSON) {
          gltf = JSON.parse(decoder.decode(new Uint8Array(buf, offset, chunkLen)));
        } else if (chunkType === CHUNK_BIN) {
          binBuf = buf.slice(offset, offset + chunkLen);
        }
        offset += chunkLen;
      }
      if (!gltf) throw new Error('GLB JSON 청크를 찾을 수 없습니다.');
      return { gltf: gltf, binBuf: binBuf };
    }
    // Fallback: plain .gltf JSON
    const text = new TextDecoder('utf-8').decode(new Uint8Array(buf));
    const gltf = JSON.parse(text);
    let binBuf = null;
    if (gltf.buffers && gltf.buffers[0] && typeof gltf.buffers[0].uri === 'string' && gltf.buffers[0].uri.startsWith('data:')) {
      binBuf = readDataUri(gltf.buffers[0].uri);
    }
    return { gltf: gltf, binBuf: binBuf };
  }

  function buildThreeGroup(gltf, binBuf) {
    const THREE = global.THREE;
    const root = new THREE.Group();
    root.name = 'meetingGlbRoot';
    const materials = (gltf.materials || []).map((m) => {
      const pbr = m.pbrMetallicRoughness || {};
      const f = Array.isArray(pbr.baseColorFactor) ? pbr.baseColorFactor : [0.78, 0.84, 0.90, 1];
      const color = new THREE.Color(f[0], f[1], f[2]);
      const opacity = typeof f[3] === 'number' ? f[3] : 1;
      return new THREE.MeshStandardMaterial({
        color: color,
        roughness: typeof pbr.roughnessFactor === 'number' ? pbr.roughnessFactor : 0.72,
        metalness: typeof pbr.metallicFactor === 'number' ? pbr.metallicFactor : 0.08,
        transparent: opacity < 0.99,
        opacity: opacity,
        side: m.doubleSided ? THREE.DoubleSide : THREE.FrontSide
      });
    });
    const fallbackMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8, roughness: 0.72, metalness: 0.08, side: THREE.DoubleSide
    });

    let meshCount = 0;
    let triCount = 0;

    function buildMesh(meshIdx) {
      const gm = gltf.meshes && gltf.meshes[meshIdx];
      if (!gm || !Array.isArray(gm.primitives)) return null;
      const g = new THREE.Group();
      g.name = gm.name || ('mesh_' + meshIdx);
      gm.primitives.forEach((prim) => {
        if (!prim.attributes || prim.attributes.POSITION == null) return;
        const pos = readAccessor(gltf, binBuf, prim.attributes.POSITION);
        if (!pos || pos.count === 0) return;
        const geom = new THREE.BufferGeometry();
        geom.setAttribute('position', new THREE.BufferAttribute(pos.array, 3));
        if (prim.attributes.NORMAL != null) {
          const nrm = readAccessor(gltf, binBuf, prim.attributes.NORMAL);
          if (nrm && nrm.array.length === pos.array.length) {
            geom.setAttribute('normal', new THREE.BufferAttribute(nrm.array, 3));
          }
        }
        if (prim.indices != null) {
          const idx = readAccessor(gltf, binBuf, prim.indices);
          if (idx) {
            geom.setIndex(new THREE.BufferAttribute(idx.array, 1));
            triCount += Math.floor(idx.count / 3);
          }
        } else {
          triCount += Math.floor(pos.count / 3);
        }
        if (!geom.attributes.normal) geom.computeVertexNormals();
        const mat = prim.material != null && materials[prim.material] ? materials[prim.material] : fallbackMat;
        g.add(new THREE.Mesh(geom, mat));
        meshCount++;
      });
      return g;
    }

    function addNode(nodeIdx, parent) {
      const n = gltf.nodes && gltf.nodes[nodeIdx];
      if (!n) return;
      const obj = new THREE.Group();
      obj.name = n.name || ('node_' + nodeIdx);
      if (Array.isArray(n.matrix) && n.matrix.length === 16) {
        const mat4 = new THREE.Matrix4().fromArray(n.matrix);
        mat4.decompose(obj.position, obj.quaternion, obj.scale);
      } else {
        if (Array.isArray(n.translation)) obj.position.fromArray(n.translation);
        if (Array.isArray(n.rotation)) obj.quaternion.fromArray(n.rotation);
        if (Array.isArray(n.scale)) obj.scale.fromArray(n.scale);
      }
      if (n.mesh != null) {
        const mObj = buildMesh(n.mesh);
        if (mObj) obj.add(mObj);
      }
      if (Array.isArray(n.children)) {
        n.children.forEach((cid) => addNode(cid, obj));
      }
      parent.add(obj);
    }

    const sceneIdx = typeof gltf.scene === 'number' ? gltf.scene : 0;
    const sc = gltf.scenes && gltf.scenes[sceneIdx];
    if (sc && Array.isArray(sc.nodes)) {
      sc.nodes.forEach((nid) => addNode(nid, root));
    } else if (Array.isArray(gltf.meshes)) {
      gltf.meshes.forEach((_, idx) => {
        const mObj = buildMesh(idx);
        if (mObj) root.add(mObj);
      });
    }

    // glTF uses Y-up, meters -> convert to Hashin Z-up, mm when extent looks like meters
    const box = new THREE.Box3().setFromObject(root);
    if (!box.isEmpty()) {
      const size = box.getSize(new THREE.Vector3());
      const maxDim = Math.max(size.x, size.y, size.z);
      if (maxDim > 0 && maxDim < 200) {
        root.scale.setScalar(1000);
      }
      root.rotation.x = Math.PI / 2;
    }

    return { group: root, meshCount: meshCount, triCount: triCount };
  }

  function createGlbController(world) {
    let activeGroup = null;
    let info = null;

    function clear() {
      if (activeGroup && world && world.scene) {
        world.scene.remove(activeGroup);
        activeGroup.traverse((o) => {
          if (o.geometry) o.geometry.dispose();
          if (o.material) {
            if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose());
            else o.material.dispose();
          }
        });
      }
      activeGroup = null;
      info = null;
      if (world && world.render) world.render();
    }

    function loadArrayBuffer(buf, name) {
      if (!world || world.isFallback || !global.THREE) {
        throw new Error('3D 뷰어가 초기화되지 않았습니다.');
      }
      const parsed = parseGlbBuffer(buf);
      const built = buildThreeGroup(parsed.gltf, parsed.binBuf);
      clear();
      activeGroup = built.group;
      world.scene.add(activeGroup);
      info = {
        name: name || 'model.glb',
        bytes: buf.byteLength,
        meshes: built.meshCount,
        triangles: built.triCount,
        loadedAt: new Date().toISOString()
      };
      if (world.frameObjects) {
        try { world.frameObjects(activeGroup); } catch (_) {}
      }
      if (world.render) world.render();
      return info;
    }

    function loadFile(file) {
      return file.arrayBuffer().then((buf) => loadArrayBuffer(buf, file.name));
    }

    return {
      loadArrayBuffer: loadArrayBuffer,
      loadFile: loadFile,
      clear: clear,
      setVisible: (vis) => { if (activeGroup) { activeGroup.visible = !!vis; if (world && world.render) world.render(); } },
      hasModel: () => !!activeGroup,
      getRootGroup: () => activeGroup,
      getInfo: () => info
    };
  }

  global.HashinGlbLoader = {
    parseGlbBuffer: parseGlbBuffer,
    createGlbController: createGlbController
  };
})(window);
