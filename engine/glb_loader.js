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

  function mapWrap(THREE, val) {
    if (val === 33071) return THREE.ClampToEdgeWrapping;
    if (val === 33648) return THREE.MirroredRepeatWrapping;
    return THREE.RepeatWrapping; // 10497 default
  }

  function mapMagFilter(THREE, val) {
    return val === 9728 ? THREE.NearestFilter : THREE.LinearFilter;
  }

  function mapMinFilter(THREE, val) {
    if (val === 9728) return THREE.NearestFilter;
    if (val === 9729) return THREE.LinearFilter;
    if (val === 9984) return THREE.NearestMipmapNearestFilter;
    if (val === 9985) return THREE.LinearMipmapNearestFilter;
    if (val === 9986) return THREE.NearestMipmapLinearFilter;
    return THREE.LinearMipmapLinearFilter; // 9987 default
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
    const text = new TextDecoder('utf-8').decode(new Uint8Array(buf));
    const gltf = JSON.parse(text);
    let binBuf = null;
    if (gltf.buffers && gltf.buffers[0] && typeof gltf.buffers[0].uri === 'string' && gltf.buffers[0].uri.startsWith('data:')) {
      binBuf = readDataUri(gltf.buffers[0].uri);
    }
    return { gltf: gltf, binBuf: binBuf };
  }

  function decodeEmbeddedImages(gltf, binBuf) {
    const imgs = Array.isArray(gltf.images) ? gltf.images : [];
    const objectUrls = [];
    const promises = imgs.map((imgDef) => {
      return new Promise((resolve) => {
        let url = null;
        if (imgDef.bufferView != null && gltf.bufferViews && gltf.bufferViews[imgDef.bufferView] && binBuf) {
          const bv = gltf.bufferViews[imgDef.bufferView];
          const slice = new Uint8Array(binBuf, bv.byteOffset || 0, bv.byteLength || 0);
          const blob = new Blob([slice], { type: imgDef.mimeType || 'image/png' });
          url = URL.createObjectURL(blob);
          objectUrls.push(url);
        } else if (typeof imgDef.uri === 'string' && imgDef.uri.startsWith('data:')) {
          url = imgDef.uri;
        }
        if (!url) { resolve(null); return; }
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => resolve(null);
        el.src = url;
      });
    });
    return Promise.all(promises).then((elements) => ({ elements: elements, objectUrls: objectUrls }));
  }

  function buildThreeGroup(gltf, binBuf, decodedImages, createdTextures) {
    const THREE = global.THREE;
    const root = new THREE.Group();
    root.name = 'meetingGlbRoot';
    const textureCache = new Map();

    function getTexture(texInfo, isSRGB) {
      if (!texInfo || texInfo.index == null) return null;
      const tIdx = texInfo.index;
      const key = tIdx + ':' + (isSRGB ? 's' : 'l');
      if (textureCache.has(key)) return textureCache.get(key);
      const tDef = gltf.textures && gltf.textures[tIdx];
      if (!tDef || tDef.source == null) return null;
      const imgEl = decodedImages[tDef.source];
      if (!imgEl) return null;
      const tex = new THREE.Texture(imgEl);
      tex.flipY = false; // CRITICAL for glTF 2.0 UV convention
      const samp = tDef.sampler != null && gltf.samplers ? gltf.samplers[tDef.sampler] : null;
      if (samp) {
        tex.wrapS = mapWrap(THREE, samp.wrapS);
        tex.wrapT = mapWrap(THREE, samp.wrapT);
        if (samp.magFilter != null) tex.magFilter = mapMagFilter(THREE, samp.magFilter);
        if (samp.minFilter != null) tex.minFilter = mapMinFilter(THREE, samp.minFilter);
      } else {
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
      }
      if (isSRGB) {
        if ('colorSpace' in tex && THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
        else if (THREE.sRGBEncoding != null) tex.encoding = THREE.sRGBEncoding;
      }
      tex.anisotropy = 4;
      tex.needsUpdate = true;
      textureCache.set(key, tex);
      createdTextures.push(tex);
      return tex;
    }

    const matMetas = [];
    const materials = (gltf.materials || []).map((m, mIdx) => {
      const pbr = m.pbrMetallicRoughness || {};
      const f = Array.isArray(pbr.baseColorFactor) ? pbr.baseColorFactor : [1, 1, 1, 1];
      const hasMap = !!(pbr.baseColorTexture && pbr.baseColorTexture.index != null);
      const baseColor = hasMap ? new THREE.Color(f[0], f[1], f[2]) : new THREE.Color(
        Array.isArray(pbr.baseColorFactor) ? f[0] : 0.78,
        Array.isArray(pbr.baseColorFactor) ? f[1] : 0.84,
        Array.isArray(pbr.baseColorFactor) ? f[2] : 0.90
      );
      const opacity = typeof f[3] === 'number' ? f[3] : 1;
      const matParams = {
        color: baseColor,
        roughness: typeof pbr.roughnessFactor === 'number' ? pbr.roughnessFactor : 0.72,
        metalness: typeof pbr.metallicFactor === 'number' ? pbr.metallicFactor : 0.08,
        transparent: opacity < 0.99,
        opacity: opacity,
        side: m.doubleSided ? THREE.DoubleSide : THREE.FrontSide
      };
      const map = getTexture(pbr.baseColorTexture, true);
      if (map) matParams.map = map;
      const nrmMap = getTexture(m.normalTexture, false);
      if (nrmMap) {
        matParams.normalMap = nrmMap;
        const sc = m.normalTexture && typeof m.normalTexture.scale === 'number' ? m.normalTexture.scale : 1;
        matParams.normalScale = new THREE.Vector2(sc, sc);
      }
      const mrMap = getTexture(pbr.metallicRoughnessTexture, false);
      if (mrMap) {
        matParams.roughnessMap = mrMap;
        matParams.metalnessMap = mrMap;
      }
      const emMap = getTexture(m.emissiveTexture, true);
      if (emMap) {
        matParams.emissiveMap = emMap;
        const ef = Array.isArray(m.emissiveFactor) ? m.emissiveFactor : [1, 1, 1];
        matParams.emissive = new THREE.Color(ef[0], ef[1], ef[2]);
      }
      matMetas[mIdx] = {
        materialName: (m.name && String(m.name).trim()) || ('Material_' + mIdx),
        hex: '#' + baseColor.getHexString().toUpperCase(),
        roughness: Number(matParams.roughness.toFixed(2)),
        metalness: Number(matParams.metalness.toFixed(2)),
        hasBaseTex: !!map,
        hasNormalTex: !!nrmMap,
        opacity: Number(opacity.toFixed(2))
      };
      return new THREE.MeshStandardMaterial(matParams);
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
        if (prim.attributes.TEXCOORD_0 != null) {
          const uv = readAccessor(gltf, binBuf, prim.attributes.TEXCOORD_0);
          if (uv && uv.count === pos.count) {
            geom.setAttribute('uv', new THREE.BufferAttribute(uv.array, 2));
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
        const hasMat = prim.material != null && materials[prim.material];
        const mat = hasMat ? materials[prim.material] : fallbackMat;
        const mesh = new THREE.Mesh(geom, mat);
        const meta = hasMat && matMetas[prim.material] ? matMetas[prim.material] : {
          materialName: '기본 재질', hex: '#94A3B8', roughness: 0.72, metalness: 0.08, hasBaseTex: false, hasNormalTex: false, opacity: 1
        };
        mesh.userData.hsMatInfo = Object.assign({ nodeName: g.name }, meta);
        g.add(mesh);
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

    const box = new THREE.Box3().setFromObject(root);
    if (!box.isEmpty()) {
      const size = box.getSize(new THREE.Vector3());
      const maxDim = Math.max(size.x, size.y, size.z);
      if (maxDim > 0 && maxDim < 200) {
        root.scale.setScalar(1000);
      }
      root.rotation.x = Math.PI / 2;
    }

    return { group: root, meshCount: meshCount, triCount: triCount, texCount: createdTextures.length };
  }

  function createGlbController(world) {
    let activeGroup = null;
    let info = null;
    let activeUrls = [];
    let activeTextures = [];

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
      activeTextures.forEach((t) => { try { t.dispose(); } catch (_) {} });
      activeTextures = [];
      activeUrls.forEach((u) => { try { URL.revokeObjectURL(u); } catch (_) {} });
      activeUrls = [];
      activeGroup = null;
      info = null;
      if (world && world.render) world.render();
    }

    function loadArrayBuffer(buf, name) {
      if (!world || world.isFallback || !global.THREE) {
        return Promise.reject(new Error('3D 뷰어가 초기화되지 않았습니다.'));
      }
      let parsed;
      try { parsed = parseGlbBuffer(buf); } catch (err) { return Promise.reject(err); }
      return decodeEmbeddedImages(parsed.gltf, parsed.binBuf).then((decoded) => {
        clear();
        const createdTextures = [];
        const built = buildThreeGroup(parsed.gltf, parsed.binBuf, decoded.elements, createdTextures);
        activeGroup = built.group;
        activeUrls = decoded.objectUrls;
        activeTextures = createdTextures;
        world.scene.add(activeGroup);
        info = {
          name: name || 'model.glb',
          bytes: buf.byteLength,
          meshes: built.meshCount,
          triangles: built.triCount,
          textures: built.texCount,
          loadedAt: new Date().toISOString()
        };
        if (world.frameObjects) {
          try { world.frameObjects(activeGroup); } catch (_) {}
        }
        if (world.render) world.render();
        return info;
      });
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
