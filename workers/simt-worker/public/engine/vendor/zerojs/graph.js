// @ts-check

/** @typedef {string | number} NodeId */
/** @typedef {{ from: NodeId, to: NodeId, weight?: number, data?: unknown }} InputEdge */
/** @typedef {{ toIndex: number, to: NodeId, weight: number, data: unknown }} GraphEdge */

const compareIds = (a, b) => {
  const ta = typeof a;
  const tb = typeof b;
  if (ta !== tb) return ta === 'number' ? -1 : 1;
  return a < b ? -1 : a > b ? 1 : 0;
};

/** @param {Iterable<InputEdge>} edges @param {{ directed?: boolean }} [options] */
export function createGraph(edges, options = { directed: false }) {
  const directed = options.directed ?? false;
  const ids = new Set();
  const source = [];
  for (const edge of edges) {
    ids.add(edge.from); ids.add(edge.to);
    source.push({ from: edge.from, to: edge.to, weight: edge.weight ?? 1, data: edge.data });
    if (!directed && edge.from !== edge.to) source.push({ from: edge.to, to: edge.from, weight: edge.weight ?? 1, data: edge.data });
  }
  const nodeIds = [...ids].sort(compareIds);
  const idToIndex = new Map(nodeIds.map((id, i) => [id, i]));
  const adj = nodeIds.map(() => /** @type {GraphEdge[]} */ ([]));
  for (const edge of source) adj[idToIndex.get(edge.from)].push({ toIndex: idToIndex.get(edge.to), to: edge.to, weight: edge.weight, data: edge.data });
  for (const list of adj) list.sort((a, b) => a.toIndex - b.toIndex || a.weight - b.weight);
  return { nodeIds, idToIndex, adj, directed };
}

/**
 * Reusable workspace for shortestPath and aStar to eliminate per-query TypedArray allocations.
 * @param {ReturnType<typeof createGraph>} graph
 */
export function createPathScratch(graph) {
  const n = graph.nodeIds.length;
  const heapCap = Math.max(16, n);
  return {
    costs: new Float64Array(n),
    prev: new Int32Array(n),
    via: new Array(n),
    heapIdx: new Int32Array(heapCap),
    heapCost: new Float64Array(heapCap),
    heapScore: new Float64Array(heapCap),
  };
}

/** @param {ReturnType<typeof createPathScratch>} s @param {number} needed */
function growPathHeap(s, needed) {
  if (needed <= s.heapIdx.length) return;
  const nextCap = Math.max(needed, s.heapIdx.length * 2);
  const nextIdx = new Int32Array(nextCap);
  const nextCost = new Float64Array(nextCap);
  const nextScore = new Float64Array(nextCap);
  nextIdx.set(s.heapIdx);
  nextCost.set(s.heapCost);
  nextScore.set(s.heapScore);
  s.heapIdx = nextIdx;
  s.heapCost = nextCost;
  s.heapScore = nextScore;
}

/** @param {ReturnType<typeof createGraph>} graph @param {NodeId} fromId @param {NodeId} toId @param {{ edgeFilter?: (edge: GraphEdge, fromId: NodeId, toId: NodeId) => boolean, edgeCost?: (edge: GraphEdge, fromId: NodeId, toId: NodeId) => number, scratch?: ReturnType<typeof createPathScratch> }} [options] */
export function shortestPath(graph, fromId, toId, options = {}) {
  const start = graph.idToIndex.get(fromId);
  const goal = graph.idToIndex.get(toId);
  if (start === undefined || goal === undefined) return { found: false, path: [], cost: Infinity, edges: [] };
  if (fromId === toId) return { found: true, path: [fromId], cost: 0, edges: [] };
  const s = options.scratch ?? createPathScratch(graph);
  if (s.costs.length < graph.nodeIds.length || s.prev.length < graph.nodeIds.length || s.via.length < graph.nodeIds.length) {
    throw new RangeError('Path scratch buffer is smaller than graph');
  }
  const costs = s.costs;
  const prev = s.prev;
  const via = s.via;
  costs.fill(Infinity);
  prev.fill(-1);
  let heapSize = 0;
  const push = (index, cost) => {
    if (heapSize >= s.heapIdx.length) growPathHeap(s, heapSize + 1);
    const hIdx = s.heapIdx;
    const hCost = s.heapCost;
    let i = heapSize++;
    while (i > 0) {
      const p = (i - 1) >> 1;
      const pc = hCost[p];
      if (pc < cost || (pc === cost && hIdx[p] <= index)) break;
      hIdx[i] = hIdx[p];
      hCost[i] = pc;
      i = p;
    }
    hIdx[i] = index;
    hCost[i] = cost;
  };
  costs[start] = 0;
  push(start, 0);
  while (heapSize > 0) {
    const hIdx = s.heapIdx;
    const hCost = s.heapCost;
    const curIndex = hIdx[0];
    const curCost = hCost[0];
    const lastIdx = hIdx[--heapSize];
    const lastCost = hCost[heapSize];
    if (heapSize > 0) {
      let i = 0;
      while (true) {
        let c = (i << 1) + 1;
        if (c >= heapSize) break;
        if (c + 1 < heapSize && (hCost[c + 1] < hCost[c] || (hCost[c + 1] === hCost[c] && hIdx[c + 1] < hIdx[c]))) c += 1;
        if (hCost[c] > lastCost || (hCost[c] === lastCost && hIdx[c] >= lastIdx)) break;
        hIdx[i] = hIdx[c];
        hCost[i] = hCost[c];
        i = c;
      }
      hIdx[i] = lastIdx;
      hCost[i] = lastCost;
    }
    if (curCost !== costs[curIndex]) continue;
    if (curIndex === goal) break;
    const from = graph.nodeIds[curIndex];
    const list = graph.adj[curIndex];
    for (let ei = 0; ei < list.length; ei += 1) {
      const edge = list[ei];
      if (options.edgeFilter && !options.edgeFilter(edge, from, edge.to)) continue;
      if (edge.weight < 0) throw new RangeError('Dijkstra does not support negative edge weights');
      const cost = options.edgeCost ? options.edgeCost(edge, from, edge.to) : edge.weight;
      if (cost < 0 && Number.isFinite(cost)) throw new RangeError('Dijkstra does not support negative edge costs');
      if (!Number.isFinite(cost)) continue;
      const next = curCost + cost;
      if (next < costs[edge.toIndex]) {
        costs[edge.toIndex] = next;
        prev[edge.toIndex] = curIndex;
        via[edge.toIndex] = edge;
        push(edge.toIndex, next);
      }
    }
  }
  if (!Number.isFinite(costs[goal])) return { found: false, path: [], cost: Infinity, edges: [] };
  const path = [];
  const edges = [];
  for (let at = goal; at !== -1; at = prev[at]) {
    path.push(graph.nodeIds[at]);
    if (prev[at] !== -1) edges.push(via[at]);
  }
  path.reverse();
  edges.reverse();
  return { found: true, path, cost: costs[goal], edges };
}

/** @param {ReturnType<typeof createGraph>} graph @param {NodeId} startId @param {number} [maxDepth] @param {{ maxNodes?: number, edgeFilter?: (edge: GraphEdge, fromId: NodeId, toId: NodeId) => boolean }} [options] */
export function bfsBounded(graph, startId, maxDepth = Infinity, options = {}) {
  const start = graph.idToIndex.get(startId); if (start === undefined) return { visited: [], truncated: false };
  const limit = options.maxNodes ?? Infinity; const visited = [{ id: startId, depth: 0, parent: null }]; const seen = new Set([start]); const queue = [start]; const depths = new Int32Array(graph.nodeIds.length); depths.fill(-1); depths[start] = 0; let head = 0; let truncated = false;
  while (head < queue.length) {
    const index = queue[head++]; const depth = depths[index];
    for (const edge of graph.adj[index]) {
      if (options.edgeFilter && !options.edgeFilter(edge, graph.nodeIds[index], edge.to)) continue;
      if (seen.has(edge.toIndex)) continue;
      if (depth >= maxDepth) { truncated = true; continue; }
      if (visited.length >= limit) { truncated = true; continue; }
      seen.add(edge.toIndex); visited.push({ id: edge.to, depth: depth + 1, parent: graph.nodeIds[index] }); queue.push(edge.toIndex); depths[edge.toIndex] = depth + 1;
    }
  }
  return { visited, truncated };
}

/** @param {ReturnType<typeof createGraph>} graph */
export function hasCycle(graph) {
  const n = graph.nodeIds.length;
  if (graph.directed) {
    const color = new Uint8Array(n);
    for (let root = 0; root < n; root++) { if (color[root]) continue; color[root] = 1; const stack = [{ index: root, next: 0 }];
      while (stack.length) { const top = stack[stack.length - 1]; const list = graph.adj[top.index]; if (top.next >= list.length) { color[top.index] = 2; stack.pop(); continue; } const to = list[top.next++].toIndex; if (color[to] === 1) return true; if (color[to] === 0) { color[to] = 1; stack.push({ index: to, next: 0 }); } }
    }
    return false;
  }
  const seen = new Uint8Array(n);
  for (let root = 0; root < n; root++) { if (seen[root]) continue; seen[root] = 1; const stack = [{ index: root, parent: -1, parentSkipped: false, next: 0 }];
    while (stack.length) { const top = stack[stack.length - 1]; const list = graph.adj[top.index]; if (top.next >= list.length) { stack.pop(); continue; } const to = list[top.next++].toIndex; if (to === top.index) return true; if (!seen[to]) { seen[to] = 1; stack.push({ index: to, parent: top.index, parentSkipped: false, next: 0 }); } else if (to === top.parent && !top.parentSkipped) top.parentSkipped = true; else return true; }
  }
  return false;
}

/** @param {ReturnType<typeof createGraph>} graph @param {NodeId} fromId @param {NodeId} toId @param {(nodeId: NodeId, toId: NodeId) => number} [heuristic] @param {{ edgeFilter?: (edge: GraphEdge, fromId: NodeId, toId: NodeId) => boolean, edgeCost?: (edge: GraphEdge, fromId: NodeId, toId: NodeId) => number, scratch?: ReturnType<typeof createPathScratch> }} [options] */
export function aStar(graph, fromId, toId, heuristic = () => 0, options = {}) {
  const start = graph.idToIndex.get(fromId);
  const goal = graph.idToIndex.get(toId);
  if (start === undefined || goal === undefined) return { found: false, path: [], cost: Infinity, edges: [] };
  const s = options.scratch ?? createPathScratch(graph);
  if (s.costs.length < graph.nodeIds.length || s.prev.length < graph.nodeIds.length || s.via.length < graph.nodeIds.length) {
    throw new RangeError('Path scratch buffer is smaller than graph');
  }
  const g = s.costs;
  const prev = s.prev;
  const via = s.via;
  g.fill(Infinity);
  prev.fill(-1);
  let heapSize = 0;
  const push = (index, cost, score) => {
    if (heapSize >= s.heapIdx.length) growPathHeap(s, heapSize + 1);
    const hIdx = s.heapIdx;
    const hCost = s.heapCost;
    const hScore = s.heapScore;
    let i = heapSize++;
    while (i > 0) {
      const p = (i - 1) >> 1;
      const ps = hScore[p];
      const pc = hCost[p];
      if (ps < score || (ps === score && (pc < cost || (pc === cost && hIdx[p] <= index)))) break;
      hIdx[i] = hIdx[p];
      hCost[i] = pc;
      hScore[i] = ps;
      i = p;
    }
    hIdx[i] = index;
    hCost[i] = cost;
    hScore[i] = score;
  };
  g[start] = 0;
  const hStart = heuristic(fromId, toId);
  if (Number.isNaN(hStart)) throw new RangeError('A* heuristic must not return NaN');
  if (hStart !== Infinity) push(start, 0, hStart);
  while (heapSize > 0) {
    const hIdx = s.heapIdx;
    const hCost = s.heapCost;
    const hScore = s.heapScore;
    const curIndex = hIdx[0];
    const curCost = hCost[0];
    const lastIdx = hIdx[--heapSize];
    const lastCost = hCost[heapSize];
    const lastScore = hScore[heapSize];
    if (heapSize > 0) {
      let i = 0;
      while (true) {
        let c = (i << 1) + 1;
        if (c >= heapSize) break;
        if (c + 1 < heapSize && (
          hScore[c + 1] < hScore[c] ||
          (hScore[c + 1] === hScore[c] && (hCost[c + 1] < hCost[c] || (hCost[c + 1] === hCost[c] && hIdx[c + 1] < hIdx[c])))
        )) c += 1;
        if (
          hScore[c] > lastScore ||
          (hScore[c] === lastScore && (hCost[c] > lastCost || (hCost[c] === lastCost && hIdx[c] >= lastIdx)))
        ) break;
        hIdx[i] = hIdx[c];
        hCost[i] = hCost[c];
        hScore[i] = hScore[c];
        i = c;
      }
      hIdx[i] = lastIdx;
      hCost[i] = lastCost;
      hScore[i] = lastScore;
    }
    if (curCost !== g[curIndex]) continue;
    if (curIndex === goal) break;
    const from = graph.nodeIds[curIndex];
    const list = graph.adj[curIndex];
    for (let ei = 0; ei < list.length; ei += 1) {
      const edge = list[ei];
      if (options.edgeFilter && !options.edgeFilter(edge, from, edge.to)) continue;
      if (edge.weight < 0) throw new RangeError('A* does not support negative edge weights');
      const c = options.edgeCost ? options.edgeCost(edge, from, edge.to) : edge.weight;
      if (c < 0) throw new RangeError('A* does not support negative edge costs');
      if (!Number.isFinite(c)) continue;
      const next = curCost + c;
      if (next < g[edge.toIndex]) {
        g[edge.toIndex] = next;
        prev[edge.toIndex] = curIndex;
        via[edge.toIndex] = edge;
        const h = heuristic(edge.to, toId);
        if (Number.isNaN(h)) throw new RangeError('A* heuristic must not return NaN');
        if (h === Infinity) continue;
        push(edge.toIndex, next, next + h);
      }
    }
  }
  if (!Number.isFinite(g[goal])) return { found: false, path: [], cost: Infinity, edges: [] };
  const path = [];
  const edges = [];
  for (let at = goal; at !== -1; at = prev[at]) {
    path.push(graph.nodeIds[at]);
    if (prev[at] !== -1) edges.push(via[at]);
  }
  return { found: true, path: path.reverse(), cost: g[goal], edges: edges.reverse() };
}

export function topologicalSort(graph) { if(!graph.directed)throw new RangeError('topologicalSort requires a directed graph');const degree=Array(graph.nodeIds.length).fill(0);for(const list of graph.adj)for(const e of list)degree[e.toIndex]++;const heap=[];const push=x=>{heap.push(x);let i=heap.length-1;while(i){const p=(i-1)>>1;if(heap[p]<=x)break;heap[i]=heap[p];i=p;}heap[i]=x;};const pop=()=>{const a=heap,x=a[0],z=a.pop();if(a.length){let i=0;while(i*2+1<a.length){let c=i*2+1;if(c+1<a.length&&a[c+1]<a[c])c++;if(a[c]>=z)break;a[i]=a[c];i=c;}a[i]=z;}return x;};degree.forEach((d,i)=>{if(!d)push(i);});const order=[];while(heap.length){const i=pop();order.push(graph.nodeIds[i]);for(const e of graph.adj[i])if(--degree[e.toIndex]===0)push(e.toIndex);}return order.length===graph.nodeIds.length?{ok:true,order,cycleNodes:[]}:{ok:false,order:[],cycleNodes:graph.nodeIds.filter((_,i)=>degree[i]>0)}; }

export function connectedComponents(graph) { const seen=new Uint8Array(graph.nodeIds.length),out=[];for(let i=0;i<seen.length;i++){if(seen[i])continue;const stack=[i],part=[];seen[i]=1;while(stack.length){const at=stack.pop();part.push(graph.nodeIds[at]);for(const e of graph.adj[at])if(!seen[e.toIndex]){seen[e.toIndex]=1;stack.push(e.toIndex);}}part.sort(compareIds);out.push(part);}out.sort((a,b)=>compareIds(a[0],b[0]));return out; }
