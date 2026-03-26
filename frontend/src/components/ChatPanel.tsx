import { useState, useRef, useEffect } from 'react';
import { useStore } from '../store';
import { useChat } from '../hooks/useChat';

const SUGGESTED_QUERIES = [
  'Which products have the most billing documents?',
  'Trace the flow of billing document 90504259',
  'Find sales orders with incomplete flows',
  'Which customer has the most sales orders?',
  'Show the top 5 highest value sales orders',
];

function renderMarkdown(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/\n/g, '<br/>');
}

export default function ChatPanel() {
  const { messages, chatLoading, clearHighlights, rateLimitedUntil } = useStore();
  const { sendMessage } = useChat();
  const [input, setInput] = useState('');
  const [cooldownSeconds, setCooldownSeconds] = useState(0);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Auto-resize textarea
  useEffect(() => {
    const ta = textareaRef.current;
    if (ta) {
      ta.style.height = 'auto';
      ta.style.height = Math.min(ta.scrollHeight, 120) + 'px';
    }
  }, [input]);

  // Rate limit cooldown timer
  useEffect(() => {
    if (!rateLimitedUntil) {
      setCooldownSeconds(0);
      return;
    }
    const tick = () => {
      const remaining = Math.max(0, Math.ceil((rateLimitedUntil - Date.now()) / 1000));
      setCooldownSeconds(remaining);
    };
    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [rateLimitedUntil]);

  const isRateLimited = cooldownSeconds > 0;
  const hasMessages = messages.length > 1; // more than just welcome

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const query = input.trim();
    if (!query || chatLoading || isRateLimited) return;
    setInput('');
    sendMessage(query);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit(e);
    }
  };

  const handleSuggestionClick = (query: string) => {
    if (chatLoading || isRateLimited) return;
    sendMessage(query);
  };

  // Export as Markdown
  const exportMarkdown = () => {
    setShowExportMenu(false);
    const date = new Date().toISOString().split('T')[0];
    let md = `# SAP O2C Chat Export\n*Exported: ${new Date().toLocaleString()}*\n\n---\n\n`;

    for (const msg of messages) {
      if (msg.id === 'welcome') continue;
      if (msg.role === 'user') {
        md += `**You:** ${msg.content}\n\n`;
      } else if (msg.role === 'assistant') {
        md += `**Assistant:** ${msg.content}\n\n`;
        if (msg.sql) {
          md += '```sql\n' + msg.sql + '\n```\n\n';
        }
      } else if (msg.role === 'error') {
        md += `> ⚠️ ${msg.content}\n\n`;
      }
      md += '---\n\n';
    }

    const blob = new Blob([md], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `chat-export-${date}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Export as Print/PDF
  const exportPrint = () => {
    setShowExportMenu(false);
    document.body.classList.add('print-chat-only');
    window.print();
    document.body.classList.remove('print-chat-only');
  };

  return (
    <div className="chat-panel">
      <div className="chat-header">
        <div>
          <h2>Chat with Graph</h2>
          <span className="chat-subtitle">Order to Cash</span>
        </div>
        {hasMessages && (
          <div className="export-container">
            <button
              className="export-btn"
              onClick={() => setShowExportMenu(!showExportMenu)}
              title="Export conversation"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
              Export
            </button>
            {showExportMenu && (
              <div className="export-dropdown">
                <button onClick={exportMarkdown}>
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                    <polyline points="14 2 14 8 20 8" />
                  </svg>
                  Markdown (.md)
                </button>
                <button onClick={exportPrint}>
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <polyline points="6 9 6 2 18 2 18 9" />
                    <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
                    <rect x="6" y="14" width="12" height="8" />
                  </svg>
                  Print / PDF
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="chat-messages">
        {messages.map((msg) => (
          <div key={msg.id} className={`chat-message ${msg.role}`}>
            {msg.role === 'assistant' && (
              <div className="msg-avatar-row">
                <div className="bot-avatar">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2">
                    <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
                  </svg>
                </div>
                <div className="bot-name">
                  <strong>Dodge AI</strong>
                  <span>Graph Agent</span>
                </div>
              </div>
            )}
            {msg.role === 'user' && (
              <div className="msg-avatar-row user-row">
                <span className="user-label">You</span>
                <div className="user-avatar">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                    <circle cx="12" cy="7" r="4" />
                  </svg>
                </div>
              </div>
            )}
            <div className="message-content">
              {msg.role === 'error' ? (
                <div className="error-msg">{msg.content}</div>
              ) : (
                <div
                  className="msg-text"
                  dangerouslySetInnerHTML={{ __html: renderMarkdown(msg.content) }}
                />
              )}
              {msg.sql && <SqlBlock sql={msg.sql} />}
              {msg.results && msg.results.length > 0 && <ResultsTable results={msg.results} />}
              {msg.nodeIds && msg.nodeIds.length > 0 && (
                <div className="highlight-info" onClick={clearHighlights}>
                  <span className="highlight-dot" />
                  {msg.nodeIds.length} node{msg.nodeIds.length !== 1 ? 's' : ''} highlighted
                  {msg.resultCount ? ` \u00b7 ${msg.resultCount} results` : ''}
                </div>
              )}
              {msg.pathNodes && msg.pathNodes.length > 0 && (
                <div className="path-info">
                  <span className="path-dot" />
                  O2C flow traced: {msg.pathNodes.length} steps
                </div>
              )}
            </div>
            {/* Show suggestions after welcome message */}
            {msg.id === 'welcome' && (
              <div className="suggested-queries">
                {SUGGESTED_QUERIES.map((q) => (
                  <button
                    key={q}
                    className="suggestion-chip"
                    onClick={() => handleSuggestionClick(q)}
                    disabled={chatLoading}
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}
        {chatLoading && (
          <div className="chat-message assistant">
            <div className="msg-avatar-row">
              <div className="bot-avatar">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2">
                  <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
                </svg>
              </div>
              <div className="bot-name">
                <strong>Dodge AI</strong>
                <span>Graph Agent</span>
              </div>
            </div>
            <div className="message-content">
              <div className="typing-indicator">
                <span /><span /><span />
              </div>
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      <div className="chat-input-area">
        <div className="input-status">
          <span className={`status-dot${isRateLimited ? ' rate-limited' : ''}`} />
          <span>
            {isRateLimited
              ? `Rate limited — wait ${cooldownSeconds}s`
              : 'Dodge AI is awaiting instructions'}
          </span>
        </div>
        <form className="chat-input-form" onSubmit={handleSubmit}>
          <textarea
            ref={textareaRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={isRateLimited ? `Please wait ${cooldownSeconds}s...` : 'Analyze anything'}
            disabled={chatLoading || isRateLimited}
            rows={1}
          />
          <button type="submit" disabled={chatLoading || isRateLimited || !input.trim()}>
            {isRateLimited ? `${cooldownSeconds}s` : 'Send'}
          </button>
        </form>
      </div>
    </div>
  );
}

function SqlBlock({ sql }: { sql: string }) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="sql-block">
      <button
        className="sql-toggle"
        onClick={() => setExpanded(!expanded)}
      >
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <polyline points={expanded ? "18 15 12 9 6 15" : "6 9 12 15 18 9"} />
        </svg>
        {expanded ? 'Hide' : 'View'} SQL Query
      </button>
      {expanded && (
        <pre className="sql-code">{sql}</pre>
      )}
    </div>
  );
}

function ResultsTable({ results }: { results: Record<string, unknown>[] }) {
  const [expanded, setExpanded] = useState(false);
  if (!results || results.length === 0) return null;

  const columns = Object.keys(results[0]);

  return (
    <div className="results-table-block">
      <button
        className="sql-toggle"
        onClick={() => setExpanded(!expanded)}
      >
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <polyline points={expanded ? "18 15 12 9 6 15" : "6 9 12 15 18 9"} />
        </svg>
        {expanded ? 'Hide' : 'View'} Data ({results.length} rows)
      </button>
      {expanded && (
        <div className="results-table-wrapper">
          <table className="results-table">
            <thead>
              <tr>
                {columns.map((col) => (
                  <th key={col}>{col}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {results.map((row, i) => (
                <tr key={i}>
                  {columns.map((col) => (
                    <td key={col}>{row[col] != null ? String(row[col]) : ''}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
