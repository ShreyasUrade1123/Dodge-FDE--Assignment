import { create } from 'zustand';
import type { GraphNode, GraphEdge, ChatMessage } from './types';

interface PathHighlight {
  nodes: string[];
  edges: { source: string; target: string }[];
  animatedIndex: number; // how many nodes are "lit up" so far
}

interface AppStore {
  // Graph state
  nodes: GraphNode[];
  edges: GraphEdge[];
  totalNodes: number;
  graphLoading: boolean;
  selectedNode: GraphNode | null;

  // Highlight state (from chat)
  highlightedNodeIds: Set<string>;

  // Path animation state
  pathHighlight: PathHighlight | null;

  // Chat state
  messages: ChatMessage[];
  chatLoading: boolean;
  sessionId: string;

  // Node types for legend
  nodeTypes: Record<string, { prefix: string; color: string; label: string }>;

  // UI state
  darkMode: boolean;
  graphSearch: string;
  rateLimitedUntil: number;
  groupByType: boolean;
  activeFilters: Set<string>; // node types currently visible

  // Actions
  setGraphData: (nodes: GraphNode[], edges: GraphEdge[], total: number) => void;
  addGraphData: (nodes: GraphNode[], edges: GraphEdge[]) => void;
  setGraphLoading: (loading: boolean) => void;
  setSelectedNode: (node: GraphNode | null) => void;
  setHighlightedNodeIds: (ids: string[]) => void;
  clearHighlights: () => void;
  addMessage: (msg: ChatMessage) => void;
  updateMessage: (id: string, content: string, extra?: Partial<ChatMessage>) => void;
  setChatLoading: (loading: boolean) => void;
  setNodeTypes: (types: Record<string, { prefix: string; color: string; label: string }>) => void;
  toggleDarkMode: () => void;
  setGraphSearch: (search: string) => void;
  setRateLimitedUntil: (until: number) => void;
  setGroupByType: (enabled: boolean) => void;
  setActiveFilters: (filters: Set<string>) => void;
  toggleFilter: (type: string) => void;
  setPathHighlight: (path: PathHighlight | null) => void;
  advancePathAnimation: () => void;
}

// Load saved filter state
function loadSavedFilters(): Set<string> | null {
  try {
    const saved = localStorage.getItem('activeFilters');
    if (saved) return new Set(JSON.parse(saved));
  } catch { /* ignore */ }
  return null;
}

export const useStore = create<AppStore>((set, get) => ({
  nodes: [],
  edges: [],
  totalNodes: 0,
  graphLoading: true,
  selectedNode: null,
  highlightedNodeIds: new Set(),
  pathHighlight: null,
  messages: [
    {
      id: 'welcome',
      role: 'assistant',
      content:
        'Hi! I can help you analyze the **Order to Cash** process.\n\n' +
        'Try asking me questions like:\n' +
        '\u2022 "Which products have the most billing documents?"\n' +
        '\u2022 "Trace the flow of billing document 90504259"\n' +
        '\u2022 "Find sales orders with incomplete flows"',
    },
  ],
  chatLoading: false,
  sessionId: 'session-' + Date.now(),
  nodeTypes: {},
  darkMode: typeof window !== 'undefined' && localStorage.getItem('darkMode') === 'true',
  graphSearch: '',
  rateLimitedUntil: 0,
  groupByType: false,
  activeFilters: loadSavedFilters() || new Set<string>(),

  setGraphData: (nodes, edges, total) => {
    const state = get();
    // Initialize active filters with all types if empty
    const types = new Set(nodes.map(n => n.type));
    const activeFilters = state.activeFilters.size > 0 ? state.activeFilters : types;
    set({ nodes, edges, totalNodes: total, graphLoading: false, activeFilters });
  },

  addGraphData: (newNodes, newEdges) =>
    set((state) => {
      const existingIds = new Set(state.nodes.map((n) => n.id));
      const uniqueNodes = newNodes.filter((n) => !existingIds.has(n.id));
      const existingEdgeKeys = new Set(
        state.edges.map((e) => `${e.source}-${e.target}`)
      );
      const uniqueEdges = newEdges.filter(
        (e) => !existingEdgeKeys.has(`${e.source}-${e.target}`)
      );
      return {
        nodes: [...state.nodes, ...uniqueNodes],
        edges: [...state.edges, ...uniqueEdges],
      };
    }),

  setGraphLoading: (loading) => set({ graphLoading: loading }),

  setSelectedNode: (node) => set({ selectedNode: node }),

  setHighlightedNodeIds: (ids) =>
    set({ highlightedNodeIds: new Set(ids) }),

  clearHighlights: () => set({ highlightedNodeIds: new Set(), pathHighlight: null }),

  addMessage: (msg) =>
    set((state) => ({ messages: [...state.messages, msg] })),

  updateMessage: (id, content, extra) =>
    set((state) => ({
      messages: state.messages.map((m) =>
        m.id === id ? { ...m, content, ...extra } : m
      ),
    })),

  setChatLoading: (loading) => set({ chatLoading: loading }),

  setNodeTypes: (types) => set({ nodeTypes: types }),

  toggleDarkMode: () =>
    set((state) => {
      const next = !state.darkMode;
      localStorage.setItem('darkMode', String(next));
      return { darkMode: next };
    }),

  setGraphSearch: (search) => set({ graphSearch: search }),

  setRateLimitedUntil: (until) => set({ rateLimitedUntil: until }),

  setGroupByType: (enabled) => set({ groupByType: enabled }),

  setActiveFilters: (filters) => {
    localStorage.setItem('activeFilters', JSON.stringify([...filters]));
    set({ activeFilters: filters });
  },

  toggleFilter: (type) => {
    const state = get();
    const next = new Set(state.activeFilters);
    if (next.has(type)) next.delete(type);
    else next.add(type);
    localStorage.setItem('activeFilters', JSON.stringify([...next]));
    set({ activeFilters: next });
  },

  setPathHighlight: (path) => set({ pathHighlight: path }),

  advancePathAnimation: () =>
    set((state) => {
      if (!state.pathHighlight) return {};
      const next = state.pathHighlight.animatedIndex + 1;
      if (next > state.pathHighlight.nodes.length) return {};
      return { pathHighlight: { ...state.pathHighlight, animatedIndex: next } };
    }),
}));
