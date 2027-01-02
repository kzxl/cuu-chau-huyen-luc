// @ts-check

/** @typedef {{ cellSize?: number, maxEntities?: number, tableSize?: number }} SpatialHashOptions */
/** @typedef {{ x: number, y: number, width: number, height: number }} Rect */
/** @typedef {{ id: number, x: number, y: number }} QuadPoint */
/** @typedef {{ bounds: Rect, points: QuadPoint[], children: QuadNode[] | null, depth: number }} QuadNode */

/**
 * Flat typed-array spatial hash grid with O(1) insert/update/remove and zero-allocation queries.
 * @param {SpatialHashOptions} [options]
 */
export function createSpatialHash({ cellSize, maxEntities = 4096, tableSize = 4096 } = {}) {
  if (cellSize === undefined || !Number.isFinite(cellSize) || cellSize <= 0) {
    throw new RangeError('cellSize must be positive');
  }
  if (!Number.isInteger(maxEntities) || maxEntities < 1) {
    throw new RangeError('maxEntities must be at least 1');
  }
  if (!Number.isInteger(tableSize) || tableSize < 1) {
    throw new RangeError('tableSize must be positive');
  }

  let size = 1;
  while (size < tableSize) size <<= 1;
  const mask = size - 1;
  const invCell = 1 / cellSize;

  const xs = new Float64Array(maxEntities);
  const ys = new Float64Array(maxEntities);
  const rs = new Float64Array(maxEntities);
  const slotId = new Float64Array(maxEntities);
  const alive = new Uint8Array(maxEntities);
  const firstNode = new Int32Array(maxEntities).fill(-1);
  const seenStamp = new Uint32Array(maxEntities);
  const freeSlots = new Int32Array(maxEntities);
  let freeSlotTop = maxEntities;
  for (let i = 0; i < maxEntities; i += 1) freeSlots[i] = maxEntities - 1 - i;

  const cellHead = new Int32Array(size).fill(-1);
  let nextNode = new Int32Array(Math.max(16, maxEntities * 4));
  let nodeEntity = new Int32Array(nextNode.length);
  let nodeCell = new Int32Array(nextNode.length);
  let nextEntityNode = new Int32Array(nextNode.length);
  let freeHead = -1;
  let nodeCount = 0;
  let stamp = 0;
  let count = 0;

  /** @type {Map<number, number>} */
  const slots = new Map();

  /** @param {number} v */
  const cell = (v) => Math.floor(v * invCell);
  /** @param {number} cx @param {number} cy */
  const hash = (cx, cy) => (Math.imul(cx, 73856093) ^ Math.imul(cy, 19349663)) & mask;

  function growNodes() {
    const n = nextNode.length * 2;
    const nn = new Int32Array(n);
    const ne = new Int32Array(n);
    const nc = new Int32Array(n);
    const en = new Int32Array(n);
    nn.set(nextNode);
    ne.set(nodeEntity);
    nc.set(nodeCell);
    en.set(nextEntityNode);
    nextNode = nn;
    nodeEntity = ne;
    nodeCell = nc;
    nextEntityNode = en;
  }

  function allocateNode() {
    if (freeHead >= 0) {
      const k = freeHead;
      freeHead = nextNode[k];
      return k;
    }
    if (nodeCount === nextNode.length) growNodes();
    return nodeCount++;
  }

  /** @param {number} slot */
  function unlink(slot) {
    let n = firstNode[slot];
    while (n >= 0) {
      const bucket = nodeCell[n];
      let p = -1;
      let cur = cellHead[bucket];
      while (cur >= 0 && cur !== n) {
        p = cur;
        cur = nextNode[cur];
      }
      if (cur >= 0) {
        if (p < 0) cellHead[bucket] = nextNode[cur];
        else nextNode[p] = nextNode[cur];
      }
      const following = nextEntityNode[n];
      nextNode[n] = freeHead;
      freeHead = n;
      n = following;
    }
    firstNode[slot] = -1;
  }

  /** @param {number} slot */
  function link(slot) {
    const px = xs[slot];
    const py = ys[slot];
    const radius = rs[slot];
    const minX = cell(px - radius);
    const maxX = cell(px + radius);
    const minY = cell(py - radius);
    const maxY = cell(py + radius);
    for (let cy = minY; cy <= maxY; cy += 1) {
      for (let cx = minX; cx <= maxX; cx += 1) {
        const n = allocateNode();
        const bucket = hash(cx, cy);
        nodeEntity[n] = slot;
        nodeCell[n] = bucket;
        nextNode[n] = cellHead[bucket];
        cellHead[bucket] = n;
        nextEntityNode[n] = firstNode[slot];
        firstNode[slot] = n;
      }
    }
  }

  /** @param {number} id @param {number} px @param {number} py @param {number} radius */
  function put(id, px, py, radius) {
    if (
      !Number.isFinite(id) ||
      !Number.isFinite(px) ||
      !Number.isFinite(py) ||
      !Number.isFinite(radius) ||
      radius < 0
    ) {
      throw new RangeError('coordinates, id and radius must be finite; radius must be nonnegative');
    }
    let slot = slots.get(id);
    if (slot !== undefined) {
      unlink(slot);
    } else {
      if (freeSlotTop === 0) throw new RangeError('spatial hash is full');
      slot = freeSlots[--freeSlotTop];
      slots.set(id, slot);
      slotId[slot] = id;
      alive[slot] = 1;
      count += 1;
    }
    xs[slot] = px;
    ys[slot] = py;
    rs[slot] = radius;
    link(slot);
  }

  function nextStamp() {
    stamp = (stamp + 1) >>> 0;
    if (stamp === 0) {
      seenStamp.fill(0);
      stamp = 1;
    }
    return stamp;
  }

  return {
    /** @param {number} id @param {number} px @param {number} py @param {number} [radius] */
    insert(id, px, py, radius = 0) {
      put(id, px, py, radius);
    },
    /** @param {number} id @param {number} px @param {number} py @param {number} [radius] */
    update(id, px, py, radius = 0) {
      if (!slots.has(id)) return false;
      put(id, px, py, radius);
      return true;
    },
    /** @param {number} id */
    remove(id) {
      const slot = slots.get(id);
      if (slot === undefined) return false;
      unlink(slot);
      slots.delete(id);
      alive[slot] = 0;
      freeSlots[freeSlotTop++] = slot;
      count -= 1;
      return true;
    },
    /**
     * @param {number} cx @param {number} cy @param {number} radius @param {number[]} [out]
     * @returns {number[]}
     */
    queryRadius(cx, cy, radius, out = []) {
      if (!Number.isFinite(cx) || !Number.isFinite(cy) || !Number.isFinite(radius) || radius < 0) {
        throw new RangeError('coordinates and radius must be finite; radius must be nonnegative');
      }
      out.length = 0;
      const st = nextStamp();
      const minX = cell(cx - radius);
      const maxX = cell(cx + radius);
      const minY = cell(cy - radius);
      const maxY = cell(cy + radius);
      for (let cyi = minY; cyi <= maxY; cyi += 1) {
        for (let cxi = minX; cxi <= maxX; cxi += 1) {
          for (let n = cellHead[hash(cxi, cyi)]; n >= 0; n = nextNode[n]) {
            const slot = nodeEntity[n];
            if (alive[slot] && seenStamp[slot] !== st) {
              seenStamp[slot] = st;
              const dx = xs[slot] - cx;
              const dy = ys[slot] - cy;
              const lim = radius + rs[slot];
              if (dx * dx + dy * dy <= lim * lim) out.push(slotId[slot]);
            }
          }
        }
      }
      return out;
    },
    /**
     * @param {number} minX @param {number} minY @param {number} maxX @param {number} maxY @param {number[]} [out]
     * @returns {number[]}
     */
    queryRect(minX, minY, maxX, maxY, out = []) {
      if (!Number.isFinite(minX) || !Number.isFinite(minY) || !Number.isFinite(maxX) || !Number.isFinite(maxY)) {
        throw new RangeError('rect bounds must be finite');
      }
      out.length = 0;
      const st = nextStamp();
      const cMinX = cell(minX);
      const cMaxX = cell(maxX);
      const cMinY = cell(minY);
      const cMaxY = cell(maxY);
      for (let cyi = cMinY; cyi <= cMaxY; cyi += 1) {
        for (let cxi = cMinX; cxi <= cMaxX; cxi += 1) {
          for (let n = cellHead[hash(cxi, cyi)]; n >= 0; n = nextNode[n]) {
            const slot = nodeEntity[n];
            if (alive[slot] && seenStamp[slot] !== st) {
              seenStamp[slot] = st;
              const rad = rs[slot];
              if (
                xs[slot] + rad >= minX &&
                xs[slot] - rad <= maxX &&
                ys[slot] + rad >= minY &&
                ys[slot] - rad <= maxY
              ) {
                out.push(slotId[slot]);
              }
            }
          }
        }
      }
      return out;
    },
    /**
     * @param {number} cx @param {number} cy @param {number} [maxRadius]
     * @returns {{ id: number, dist2: number } | null}
     */
    nearest(cx, cy, maxRadius = Infinity) {
      if (!Number.isFinite(cx) || !Number.isFinite(cy) || Number.isNaN(maxRadius) || maxRadius < 0) {
        throw new RangeError('coordinates must be finite and maxRadius must be nonnegative');
      }
      if (count === 0) return null;
      let bestId = -1;
      let hasBest = false;
      let best2 = maxRadius === Infinity ? Infinity : maxRadius * maxRadius;
      const originX = cell(cx);
      const originY = cell(cy);
      const maxRing = maxRadius === Infinity ? -1 : Math.ceil(maxRadius * invCell) + 1;
      const st = nextStamp();

      /** @param {number} cxi @param {number} cyi */
      const scanCell = (cxi, cyi) => {
        for (let n = cellHead[hash(cxi, cyi)]; n >= 0; n = nextNode[n]) {
          const slot = nodeEntity[n];
          if (alive[slot] && seenStamp[slot] !== st) {
            seenStamp[slot] = st;
            const dx = xs[slot] - cx;
            const dy = ys[slot] - cy;
            const d2 = dx * dx + dy * dy;
            if (d2 <= best2 && (!hasBest || d2 < best2)) {
              hasBest = true;
              bestId = slotId[slot];
              best2 = d2;
            }
          }
        }
      };

      // Expand concentric cell rings around (cx, cy). Once ring's min possible distance exceeds best2, stop.
      let ring = 0;
      while (true) {
        if (ring === 0) {
          scanCell(originX, originY);
        } else {
          const minPossibleDist = (ring - 1) * cellSize;
          if (hasBest && minPossibleDist * minPossibleDist > best2) break;
          if (maxRing >= 0 && ring > maxRing) break;
          // Fall back to direct slot scan when unbounded search expands across more cells than entities.
          if (maxRing < 0 && (ring * 2 + 1) * 4 > count) {
            for (const [id, s] of slots) {
              const dx = xs[s] - cx;
              const dy = ys[s] - cy;
              const d2 = dx * dx + dy * dy;
              if (d2 <= best2 && (!hasBest || d2 < best2)) {
                hasBest = true;
                bestId = id;
                best2 = d2;
              }
            }
            break;
          }
          const minX = originX - ring;
          const maxX = originX + ring;
          const minY = originY - ring;
          const maxY = originY + ring;
          for (let cxi = minX; cxi <= maxX; cxi += 1) {
            scanCell(cxi, minY);
            scanCell(cxi, maxY);
          }
          for (let cyi = minY + 1; cyi < maxY; cyi += 1) {
            scanCell(minX, cyi);
            scanCell(maxX, cyi);
          }
        }
        ring += 1;
      }
      return hasBest ? { id: bestId, dist2: best2 } : null;
    },
    clear() {
      cellHead.fill(-1);
      alive.fill(0);
      firstNode.fill(-1);
      slots.clear();
      freeSlotTop = maxEntities;
      for (let i = 0; i < maxEntities; i += 1) freeSlots[i] = maxEntities - 1 - i;
      freeHead = -1;
      nodeCount = 0;
      count = 0;
    },
    get count() {
      return count;
    },
  };
}

/**
 * 2D point quadtree with direct AABB and circle-AABB culling.
 * @param {{ x: number, y: number, width: number, height: number, maxPerNode?: number, maxDepth?: number }} options
 */
export function createQuadtree({ x, y, width, height, maxPerNode = 8, maxDepth = 8 }) {
  if (
    !Number.isFinite(x) ||
    !Number.isFinite(y) ||
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    !Number.isFinite(maxPerNode) ||
    !Number.isFinite(maxDepth) ||
    width <= 0 ||
    height <= 0 ||
    maxPerNode < 1 ||
    maxDepth < 0
  ) {
    throw new RangeError('invalid quadtree bounds or limits');
  }
  const rootBounds = { x, y, width, height };
  /**
   * @param {Rect} bounds
   * @param {number} depth
   * @returns {QuadNode}
   */
  const make = (bounds, depth) => ({ bounds, points: [], children: null, depth });
  let root = make(rootBounds, 0);
  let count = 0;

  /** @param {Rect} b @param {number} px @param {number} py */
  const contains = (b, px, py) => px >= b.x && py >= b.y && px <= b.x + b.width && py <= b.y + b.height;

  /** @param {QuadNode} n */
  function split(n) {
    const hw = n.bounds.width * 0.5;
    const hh = n.bounds.height * 0.5;
    const bx = n.bounds.x;
    const by = n.bounds.y;
    const nd = n.depth + 1;
    const children = [
      make({ x: bx, y: by, width: hw, height: hh }, nd),
      make({ x: bx + hw, y: by, width: hw, height: hh }, nd),
      make({ x: bx, y: by + hh, width: hw, height: hh }, nd),
      make({ x: bx + hw, y: by + hh, width: hw, height: hh }, nd),
    ];
    n.children = children;
    for (let i = 0; i < n.points.length; i += 1) {
      const p = n.points[i];
      for (let c = 0; c < 4; c += 1) {
        if (contains(children[c].bounds, p.x, p.y)) {
          children[c].points.push(p);
          break;
        }
      }
    }
    n.points.length = 0;
  }

  /** @param {QuadNode} n @param {QuadPoint} p */
  function add(n, p) {
    if (n.children !== null) {
      for (let c = 0; c < 4; c += 1) {
        if (contains(n.children[c].bounds, p.x, p.y)) {
          add(n.children[c], p);
          return;
        }
      }
    }
    n.points.push(p);
    if (n.children === null && n.points.length > maxPerNode && n.depth < maxDepth) {
      split(n);
    }
  }

  return {
    /** @param {number} id @param {number} px @param {number} py */
    insert(id, px, py) {
      if (!contains(rootBounds, px, py)) return false;
      add(root, { id, x: px, y: py });
      count += 1;
      return true;
    },
    /** @param {Rect} rect @param {number[]} [out] @returns {number[]} */
    queryRect(rect, out = []) {
      out.length = 0;
      const rx1 = rect.x;
      const ry1 = rect.y;
      const rx2 = rx1 + rect.width;
      const ry2 = ry1 + rect.height;
      /** @param {QuadNode} n */
      function walk(n) {
        const b = n.bounds;
        if (b.x > rx2 || b.x + b.width < rx1 || b.y > ry2 || b.y + b.height < ry1) return;
        const pts = n.points;
        for (let i = 0; i < pts.length; i += 1) {
          const p = pts[i];
          if (p.x >= rx1 && p.x <= rx2 && p.y >= ry1 && p.y <= ry2) out.push(p.id);
        }
        const ch = n.children;
        if (ch !== null) {
          walk(ch[0]);
          walk(ch[1]);
          walk(ch[2]);
          walk(ch[3]);
        }
      }
      walk(root);
      return out;
    },
    /** @param {number} cx @param {number} cy @param {number} radius @param {number[]} [out] @returns {number[]} */
    queryRadius(cx, cy, radius, out = []) {
      if (!Number.isFinite(cx) || !Number.isFinite(cy) || !Number.isFinite(radius) || radius < 0) {
        throw new RangeError('coordinates and radius must be finite; radius must be nonnegative');
      }
      out.length = 0;
      const r2 = radius * radius;
      /** @param {QuadNode} n */
      function walk(n) {
        const b = n.bounds;
        const nx = cx < b.x ? b.x : cx > b.x + b.width ? b.x + b.width : cx;
        const ny = cy < b.y ? b.y : cy > b.y + b.height ? b.y + b.height : cy;
        const cdx = cx - nx;
        const cdy = cy - ny;
        if (cdx * cdx + cdy * cdy > r2) return;
        const pts = n.points;
        for (let i = 0; i < pts.length; i += 1) {
          const p = pts[i];
          const dx = p.x - cx;
          const dy = p.y - cy;
          if (dx * dx + dy * dy <= r2) out.push(p.id);
        }
        const ch = n.children;
        if (ch !== null) {
          walk(ch[0]);
          walk(ch[1]);
          walk(ch[2]);
          walk(ch[3]);
        }
      }
      walk(root);
      return out;
    },
    clear() {
      root = make(rootBounds, 0);
      count = 0;
    },
    get count() {
      return count;
    },
  };
}
