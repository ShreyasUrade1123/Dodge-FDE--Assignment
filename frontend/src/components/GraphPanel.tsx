import { useEffect, useRef, useCallback, useMemo, useState } from 'react';
import ForceGraph2D from 'react-force-graph-2d';
import { useStore } from '../store';
import type { GraphNode } from '../types';

import { API_BASE } from '../config';

// Vibrant colors — blue family for process nodes, warm for entity nodes
const TYPE_COLORS: Record<string, string> = {
  SalesOrder: '#4f46e5',
  Delivery: '#2563eb',
  BillingDocument: '#3b82f6',
  JournalEntry: '#6366f1',
  Payment: '#e11d48',
  Customer: '#ec4899',
  Product: '#f43f5e',
  Plant: '#8b5cf6',
};

const TYPE_DISPLAY: Record<string, string> = {
  SalesOrder: 'Sales Order',
  Delivery: 'Delivery',
  BillingDocument: 'Billing Doc',
  JournalEntry: 'Journal Entry',
  Payment: 'Payment',
  Customer: 'Customer',
  Product: 'Product',
  Plant: 'Plant',
};

// Cluster grid positions for 8 types in a ~3x3 layout
const CLUSTER_POSITIONS: Record<string, [number, number]> = {
  SalesOrder: [0, 0],
  Delivery: [1, 0],
  BillingDocument: [2, 0],
  JournalEntry: [0, 1],
  Payment: [1, 1],
  Customer: [2, 1],
  Product: [0, 2],
  Plant: [1, 2],
};

// Edge colors by relationship type
const EDGE_COLORS: Record<string, string> = {
  HAS_ITEM: '#8b5cf6',
  SOLD_TO: '#ec4899',
  DELIVERED_BY: '#2563eb',
  BILLED_IN: '#3b82f6',
  POSTED_AS: '#6366f1',
  CLEARED_BY: '#e11d48',
  FROM_PLANT: '#22c55e',
};

interface Props {
  showLabels: boolean;
}

export default function GraphPanel({ showLabels }: Props) {
  const {
    nodes,
    edges,
    graphLoading,
    highlightedNodeIds,
    selectedNode,
    setGraphData,
    addGraphData,
    setSelectedNode,
    setGraphLoading,
    setNodeTypes,
    graphSearch,
    darkMode,
    groupByType,
    setGroupByType,
    activeFilters,
    toggleFilter,
    setActiveFilters,
    pathHighlight,
    setPathHighlight,
    advancePathAnimation,
  } = useStore();

  // Compute search-matched node IDs
  const searchMatchIds = useMemo(() => {
    if (!graphSearch.trim()) return new Set<string>();
    const q = graphSearch.toLowerCase();
    return new Set(
      nodes.filter(n =>
        n.id.toLowerCase().includes(q) ||
        n.label.toLowerCase().includes(q) ||
        n.type.toLowerCase().includes(q)
      ).map(n => n.id)
    );
  }, [graphSearch, nodes]);

  const graphRef = useRef<any>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [dimensions, setDimensions] = useState({ width: 800, height: 600 });
  const prevHighlightRef = useRef<Set<string>>(new Set());

  // Track container size
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const obs = new ResizeObserver((entries) => {
      const { width, height } = entries[0].contentRect;
      setDimensions({ width, height });
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  // Customize d3 forces + clustering
  useEffect(() => {
    const fg = graphRef.current;
    if (!fg) return;

    if (groupByType) {
      // Add cluster force
      const cx = dimensions.width / 2;
      const cy = dimensions.height / 2;
      const spacing = 180;

      fg.d3Force('charge')?.strength(-80);
      fg.d3Force('link')?.distance(20).strength(0.3);
      fg.d3Force('center')?.strength(0.02);

      // Custom cluster force
      fg.d3Force('cluster', (alpha: number) => {
        const k = alpha * 0.3;
        for (const node of fg.graphData().nodes) {
          const pos = CLUSTER_POSITIONS[node.type] || [1, 1];
          const tx = (pos[0] - 1) * spacing + cx;
          const ty = (pos[1] - 1) * spacing + cy;
          node.vx = (node.vx || 0) + (tx - (node.x || 0)) * k;
          node.vy = (node.vy || 0) + (ty - (node.y || 0)) * k;
        }
      });
    } else {
      fg.d3Force('cluster', null);
      fg.d3Force('charge')?.strength(-200);
      fg.d3Force('link')?.distance(35).strength(0.5);
      fg.d3Force('center')?.strength(0.05);
    }

    fg.d3ReheatSimulation();
  }, [nodes, groupByType, dimensions]);

  // Path animation — sequentially light up nodes 300ms apart
  useEffect(() => {
    if (!pathHighlight || pathHighlight.animatedIndex >= pathHighlight.nodes.length) return;
    const timer = setTimeout(() => {
      advancePathAnimation();
    }, 300);
    return () => clearTimeout(timer);
  }, [pathHighlight, advancePathAnimation]);

  // Auto-zoom to highlighted nodes when chat highlights change
  useEffect(() => {
    const fg = graphRef.current;
    if (!fg || highlightedNodeIds.size === 0) return;
    const prev = prevHighlightRef.current;
    const changed = highlightedNodeIds.size !== prev.size ||
      [...highlightedNodeIds].some(id => !prev.has(id));
    if (!changed) return;
    prevHighlightRef.current = new Set(highlightedNodeIds);

    const hlNodes = nodes.filter(n => highlightedNodeIds.has(n.id));
    if (hlNodes.length === 0) return;

    if (hlNodes.length === 1) {
      const n = hlNodes[0];
      if (n.x != null && n.y != null) {
        fg.centerAt(n.x, n.y, 800);
        fg.zoom(4, 800);
      }
      return;
    }

    const validNodes = hlNodes.filter(n => n.x != null && n.y != null);
    if (validNodes.length === 0) return;

    const xs = validNodes.map(n => n.x!);
    const ys = validNodes.map(n => n.y!);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
    const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    fg.centerAt(cx, cy, 800);
    const spread = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), 50);
    fg.zoom(Math.min(8, Math.max(1.5, 400 / spread)), 800);
  }, [highlightedNodeIds, nodes]);

  const handleEngineStop = useCallback(() => {
    const fg = graphRef.current;
    if (!fg) return;
    fg.zoomToFit(400, 40);
  }, []);

  // Fetch initial graph data
  useEffect(() => {
    const fetchGraph = async () => {
      try {
        const [graphRes, typesRes] = await Promise.all([
          fetch(`${API_BASE}/api/graph?limit=800`),
          fetch(`${API_BASE}/api/node-types`),
        ]);
        const graphData = await graphRes.json();
        const typesData = await typesRes.json();

        setNodeTypes(typesData);
        setGraphData(
          graphData.nodes.map((n: GraphNode) => ({
            ...n,
            color: TYPE_COLORS[n.type] || '#94a3b8',
          })),
          graphData.edges,
          graphData.total
        );
      } catch (err) {
        console.error('Failed to fetch graph:', err);
        setGraphLoading(false);
      }
    };
    fetchGraph();
  }, [setGraphData, setGraphLoading, setNodeTypes]);

  const handleNodeClick = useCallback(
    async (node: any) => {
      setSelectedNode(node as GraphNode);
      try {
        const res = await fetch(
          `${API_BASE}/api/expand?nodeId=${encodeURIComponent(node.id)}`
        );
        const data = await res.json();
        if (data.nodes?.length) {
          addGraphData(
            data.nodes.map((n: GraphNode) => ({
              ...n,
              color: TYPE_COLORS[n.type] || '#94a3b8',
            })),
            data.edges || []
          );
        }
      } catch (err) {
        console.error('Failed to expand node:', err);
      }
    },
    [addGraphData, setSelectedNode]
  );

  // Type counts for filter chips
  const typeCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const n of nodes) {
      counts[n.type] = (counts[n.type] || 0) + 1;
    }
    return counts;
  }, [nodes]);

  const allTypes = useMemo(() => Object.keys(typeCounts).sort(), [typeCounts]);

  const connectionCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const e of edges) {
      counts[e.source] = (counts[e.source] || 0) + 1;
      counts[e.target] = (counts[e.target] || 0) + 1;
    }
    return counts;
  }, [edges]);

  // Path animation sets
  const pathNodeSet = useMemo(() => {
    if (!pathHighlight) return new Set<string>();
    return new Set(pathHighlight.nodes.slice(0, pathHighlight.animatedIndex));
  }, [pathHighlight]);

  const pathEdgeSet = useMemo(() => {
    if (!pathHighlight) return new Set<string>();
    const set = new Set<string>();
    for (let i = 0; i < pathHighlight.animatedIndex - 1; i++) {
      const e = pathHighlight.edges[i];
      if (e) set.add(`${e.source}→${e.target}`);
    }
    return set;
  }, [pathHighlight]);

  const hasPath = pathHighlight && pathHighlight.nodes.length > 0;

  // Canvas rendering for nodes
  const paintNode = useCallback(
    (node: any, ctx: CanvasRenderingContext2D, globalScale: number) => {
      const isHighlighted = highlightedNodeIds.has(node.id);
      const isSearchMatch = searchMatchIds.has(node.id);
      const isSelected = selectedNode?.id === node.id;
      const isPathNode = pathNodeSet.has(node.id);
      const isFiltered = activeFilters.has(node.type);
      const conns = connectionCounts[node.id] || 0;

      // Skip hidden nodes (filtered out)
      if (!isFiltered) {
        // Still need to render invisible for force layout, but make transparent
        return;
      }

      // Opacity based on path state
      const hasActivePath = hasPath;
      const nodeOpacity = hasActivePath ? (isPathNode ? 1 : 0.15) : 1;
      ctx.globalAlpha = nodeOpacity;

      const baseRadius = isPathNode ? 8 : (isHighlighted || isSearchMatch) ? 6 : isSelected ? 5.5 : Math.max(3, Math.min(5, 2.5 + conns * 0.3));
      const color = node.color || '#94a3b8';

      // Path node pulsing ring
      if (isPathNode) {
        ctx.beginPath();
        ctx.arc(node.x, node.y, baseRadius + 10, 0, 2 * Math.PI);
        ctx.fillStyle = '#E04E39' + '15';
        ctx.fill();

        ctx.beginPath();
        ctx.arc(node.x, node.y, baseRadius + 6, 0, 2 * Math.PI);
        ctx.fillStyle = '#E04E39' + '25';
        ctx.fill();

        ctx.beginPath();
        ctx.arc(node.x, node.y, baseRadius + 3, 0, 2 * Math.PI);
        ctx.strokeStyle = '#E04E39';
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      // Highlighted glow rings
      if ((isHighlighted || isSearchMatch) && !isPathNode) {
        ctx.beginPath();
        ctx.arc(node.x, node.y, baseRadius + 12, 0, 2 * Math.PI);
        ctx.fillStyle = color + '10';
        ctx.fill();

        ctx.beginPath();
        ctx.arc(node.x, node.y, baseRadius + 7, 0, 2 * Math.PI);
        ctx.fillStyle = color + '20';
        ctx.fill();

        ctx.beginPath();
        ctx.arc(node.x, node.y, baseRadius + 3, 0, 2 * Math.PI);
        ctx.fillStyle = color + '35';
        ctx.fill();
      }

      // Selected ring
      if (isSelected) {
        ctx.beginPath();
        ctx.arc(node.x, node.y, baseRadius + 3, 0, 2 * Math.PI);
        ctx.strokeStyle = color + '50';
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      // Solid filled node
      ctx.beginPath();
      ctx.arc(node.x, node.y, baseRadius, 0, 2 * Math.PI);
      ctx.fillStyle = color;
      ctx.fill();

      // Border
      ctx.strokeStyle = (isHighlighted || isSearchMatch || isPathNode) ? (darkMode ? '#ffffff' : '#111111') : darkMode ? '#333333' : '#d1d1d1';
      ctx.lineWidth = (isHighlighted || isSearchMatch || isPathNode) ? 2 : isSelected ? 1.5 : 0.8;
      ctx.stroke();

      // Labels
      const shouldShowLabel = isPathNode || isHighlighted || isSearchMatch || (showLabels && globalScale > 1.2);
      if (shouldShowLabel) {
        const label = (isPathNode || isHighlighted || isSearchMatch)
          ? node.label || node.id
          : TYPE_DISPLAY[node.type] || node.type || '';
        const fontSize = (isPathNode || isHighlighted)
          ? Math.max(12 / globalScale, 3)
          : Math.max(10 / globalScale, 2.5);
        ctx.font = `600 ${fontSize}px 'Chivo Mono', monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';

        if (isPathNode || isHighlighted || isSearchMatch) {
          const metrics = ctx.measureText(label);
          const pad = 2 / globalScale;
          ctx.fillStyle = darkMode ? 'rgba(17,17,17,0.85)' : 'rgba(244,244,244,0.85)';
          ctx.fillRect(
            node.x - metrics.width / 2 - pad,
            node.y + baseRadius + 1,
            metrics.width + pad * 2,
            fontSize + pad
          );
        }

        ctx.fillStyle = (isPathNode) ? '#E04E39' : (isHighlighted || isSearchMatch) ? (darkMode ? '#ffffff' : '#111111') : (darkMode ? '#888888' : '#888888');
        ctx.fillText(label, node.x, node.y + baseRadius + 2);
      }

      ctx.globalAlpha = 1;
    },
    [highlightedNodeIds, searchMatchIds, selectedNode, showLabels, connectionCounts, darkMode, pathNodeSet, hasPath, activeFilters]
  );

  // Canvas post-render for cluster circles
  const paintClusterCircles = useCallback(
    (ctx: CanvasRenderingContext2D, globalScale: number) => {
      if (!groupByType) return;

      const cx = dimensions.width / 2;
      const cy = dimensions.height / 2;
      const spacing = 180;

      for (const [type, [gx, gy]] of Object.entries(CLUSTER_POSITIONS)) {
        if (!typeCounts[type]) continue;
        const x = (gx - 1) * spacing + cx;
        const y = (gy - 1) * spacing + cy;
        const color = TYPE_COLORS[type] || '#94a3b8';

        // Faint circle background
        ctx.beginPath();
        ctx.arc(x, y, 80, 0, 2 * Math.PI);
        ctx.fillStyle = color + '14'; // 8% opacity
        ctx.fill();
        ctx.strokeStyle = color + '30';
        ctx.lineWidth = 1;
        ctx.stroke();

        // Type label in center
        ctx.font = `600 ${14 / globalScale}px 'Chivo Mono', monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = darkMode ? '#888888' : '#888888';
        ctx.fillText(TYPE_DISPLAY[type] || type, x, y - 70);
      }
    },
    [groupByType, dimensions, typeCounts, darkMode]
  );

  // Filtered graph data
  const graphData = useMemo(
    () => ({
      nodes: nodes
        .filter(n => activeFilters.has(n.type))
        .map((n) => ({ ...n })),
      links: edges
        .filter(e => {
          const srcType = nodes.find(n => n.id === e.source)?.type;
          const tgtType = nodes.find(n => n.id === e.target)?.type;
          return srcType && tgtType && activeFilters.has(srcType) && activeFilters.has(tgtType);
        })
        .map((e) => ({ source: e.source, target: e.target, type: e.type })),
    }),
    [nodes, edges, activeFilters]
  );

  // Stats
  const visibleNodeCount = graphData.nodes.length;
  const visibleEdgeCount = graphData.links.length;

  if (graphLoading) {
    return (
      <div className="graph-panel loading" ref={containerRef}>
        <div className="spinner" />
        <p>Loading graph data...</p>
      </div>
    );
  }

  return (
    <div className="graph-panel" ref={containerRef}>
      {/* Filter chips toolbar */}
      <div className="filter-toolbar">
        <div className="filter-quick">
          <button
            className={`filter-quick-btn${activeFilters.size === allTypes.length ? ' active' : ''}`}
            onClick={() => setActiveFilters(new Set(allTypes))}
          >All</button>
          <button
            className={`filter-quick-btn${activeFilters.size === 0 ? ' active' : ''}`}
            onClick={() => setActiveFilters(new Set())}
          >None</button>
        </div>
        <div className="filter-chips">
          {allTypes.map(type => (
            <button
              key={type}
              className={`filter-chip${activeFilters.has(type) ? '' : ' inactive'}`}
              onClick={() => toggleFilter(type)}
            >
              <span
                className="filter-chip-dot"
                style={{ background: activeFilters.has(type) ? (TYPE_COLORS[type] || '#94a3b8') : '#94a3b8' }}
              />
              {TYPE_DISPLAY[type] || type}
              <span className="filter-chip-count">{typeCounts[type] || 0}</span>
            </button>
          ))}
        </div>
        <button
          className={`cluster-toggle${groupByType ? ' active' : ''}`}
          onClick={() => setGroupByType(!groupByType)}
          title="Group nodes by entity type"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="5" cy="5" r="3" />
            <circle cx="19" cy="5" r="3" />
            <circle cx="12" cy="19" r="3" />
            <line x1="5" y1="8" x2="12" y2="16" />
            <line x1="19" y1="8" x2="12" y2="16" />
          </svg>
          Group
        </button>
      </div>

      {/* Path clear button */}
      {hasPath && (
        <button
          className="clear-path-btn"
          onClick={() => setPathHighlight(null)}
        >
          ✕ Clear path
        </button>
      )}

      <ForceGraph2D
        ref={graphRef}
        graphData={graphData}
        width={dimensions.width}
        height={dimensions.height}
        nodeCanvasObject={paintNode}
        nodePointerAreaPaint={(node: any, color: string, ctx: CanvasRenderingContext2D) => {
          if (!activeFilters.has(node.type)) return;
          ctx.beginPath();
          ctx.arc(node.x, node.y, 10, 0, 2 * Math.PI);
          ctx.fillStyle = color;
          ctx.fill();
        }}
        onRenderFramePost={(ctx: CanvasRenderingContext2D, globalScale: number) => {
          paintClusterCircles(ctx, globalScale);
        }}
        linkColor={(link: any) => {
          const srcId = typeof link.source === 'object' ? link.source.id : link.source;
          const tgtId = typeof link.target === 'object' ? link.target.id : link.target;
          const edgeKey = `${srcId}→${tgtId}`;
          const linkType = link.type || '';

          if (hasPath) {
            if (pathEdgeSet.has(edgeKey)) return '#E04E39';
            return darkMode ? 'rgba(51,51,51,0.2)' : 'rgba(209,209,209,0.2)';
          }

          const isHl = highlightedNodeIds.has(srcId) && highlightedNodeIds.has(tgtId);
          if (isHl) return EDGE_COLORS[linkType] || '#E04E39';
          return EDGE_COLORS[linkType] ? EDGE_COLORS[linkType] + '50' : (darkMode ? '#333333' : '#d1d1d1');
        }}
        linkWidth={(link: any) => {
          const srcId = typeof link.source === 'object' ? link.source.id : link.source;
          const tgtId = typeof link.target === 'object' ? link.target.id : link.target;
          const edgeKey = `${srcId}→${tgtId}`;

          if (hasPath) {
            return pathEdgeSet.has(edgeKey) ? 3 : 0.5;
          }

          const bothHl = highlightedNodeIds.has(srcId) && highlightedNodeIds.has(tgtId);
          if (bothHl) return 3;
          if (highlightedNodeIds.has(srcId) || highlightedNodeIds.has(tgtId)) return 2;
          return 1;
        }}
        linkLineDash={(link: any) => {
          if (!hasPath) return null;
          const srcId = typeof link.source === 'object' ? link.source.id : link.source;
          const tgtId = typeof link.target === 'object' ? link.target.id : link.target;
          return pathEdgeSet.has(`${srcId}→${tgtId}`) ? [5, 3] : null;
        }}
        linkDirectionalArrowLength={4}
        linkDirectionalArrowRelPos={0.85}
        linkCurvature={0}
        onNodeClick={handleNodeClick}
        backgroundColor={darkMode ? '#111111' : '#f4f4f4'}
        cooldownTicks={200}
        onEngineStop={handleEngineStop}
        d3AlphaDecay={0.01}
        d3VelocityDecay={0.2}
        d3AlphaMin={0.001}
        warmupTicks={80}
        minZoom={0.5}
        maxZoom={12}
      />

      {/* Stats bar */}
      <div className="graph-stats">
        {visibleNodeCount} nodes · {visibleEdgeCount} edges
        {visibleNodeCount < nodes.length && ` (${nodes.length - visibleNodeCount} hidden)`}
      </div>

      {/* Node tooltip on click */}
      {selectedNode && (
        <NodeTooltip
          node={selectedNode}
          connectionCount={connectionCounts[selectedNode.id] || 0}
          onClose={() => setSelectedNode(null)}
        />
      )}
    </div>
  );
}

function NodeTooltip({ node, connectionCount, onClose }: { node: GraphNode; connectionCount: number; onClose: () => void }) {
  const entries = Object.entries(node.metadata || {});
  const visibleEntries = entries.slice(0, 12);
  const hasMore = entries.length > 12;

  return (
    <div className="node-tooltip" onClick={(e) => e.stopPropagation()}>
      <div className="tooltip-header">
        <h3>{TYPE_DISPLAY[node.type] || node.type}</h3>
        <button className="tooltip-close" onClick={onClose}>&times;</button>
      </div>
      <div className="tooltip-body">
        <div className="tooltip-row">
          <span className="tooltip-key">Entity</span>
          <span className="tooltip-val">{TYPE_DISPLAY[node.type] || node.type}</span>
        </div>
        {visibleEntries.map(([key, value]) => (
          <div key={key} className="tooltip-row">
            <span className="tooltip-key">{key}</span>
            <span className="tooltip-val">{value != null ? String(value) : ''}</span>
          </div>
        ))}
        {hasMore && (
          <div className="tooltip-more">
            Additional fields hidden for readability
          </div>
        )}
        <div className="tooltip-row connections">
          <span className="tooltip-key">Connections</span>
          <span className="tooltip-val">{connectionCount}</span>
        </div>
      </div>
    </div>
  );
}
