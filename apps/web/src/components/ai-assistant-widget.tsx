'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';

interface PropertyMetric {
  id: string;
  name: string;
  currency: string;
  timezone: string;
  isCurrent: boolean;
  totalRooms: number;
  occupiedRooms: number;
  occupancyPercent: number;
  todayIncome: number;
  monthIncome: number;
  activeBookings: number;
  todayArrivals: number;
  todayDepartures: number;
  unsettledFolioBalance: number;
  roomBreakdown: {
    ready: number;
    dirty: number;
    maintenance: number;
    outOfOrder: number;
  };
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  relatedProperties?: PropertyMetric[];
  ragArticles?: string[];
  timestamp: string;
}

const QUICK_PROMPTS = [
  '📦 What is our current stock?',
  '💰 Revenue made yesterday?',
  '📊 Compare revenue across my hotels this week',
  '🧳 Expected arrivals tomorrow?',
  '🚪 What is the status of room 101?',
  '🎂 Upcoming guest birthdays in next 7 days?',
  '🧹 Rooms needing cleaning right now?',
  '🍽️ Restaurant sales this month?',
  '💸 Expenses recorded today?',
  '🏛️ Upcoming banquet events?',
  '🌐 OTA Channel sync status?',
  '🏢 Corporate client balances?',
  '📑 56th GST tax slab rules?',
  '🌙 Steps to run night audit',
  '🛡️ How to mask Aadhaar & Passport ID?',
];

function renderFormattedMessage(text: string, onLinkClick: () => void) {
  const lines = text.split('\n');

  return lines.map((line, lineIdx) => {
    if (!line.trim()) {
      return <div key={lineIdx} className="h-1.5" />;
    }

    const headingMatch = line.match(/^#{1,4}\s+(.*)$/);
    if (headingMatch) {
      return (
        <div key={lineIdx} className="font-bold text-foreground mt-1 mb-0.5">
          {headingMatch[1].replace(/\*\*/g, '')}
        </div>
      );
    }

    // Process markdown elements: links [title](url), bold **text**, and code `code`
    const parts: React.ReactNode[] = [];
    const regex = /(\[.*?\]\(.*?\)|\*\*.*?\*\*|`.*?`)/g;
    let lastIndex = 0;
    let match: RegExpExecArray | null;

    while ((match = regex.exec(line)) !== null) {
      if (match.index > lastIndex) {
        parts.push(line.substring(lastIndex, match.index));
      }

      const matchStr = match[0];
      if (matchStr.startsWith('[') && matchStr.includes('](')) {
        const title = matchStr.substring(1, matchStr.indexOf(']('));
        const url = matchStr.substring(matchStr.indexOf('](') + 2, matchStr.length - 1);
        parts.push(
          <Link
            key={`${lineIdx}-${match.index}`}
            href={url}
            onClick={onLinkClick}
            className="text-primary hover:underline font-bold inline-flex items-center gap-0.5"
          >
            <span>{title}</span>
            <span aria-hidden className="text-[10px]">↗</span>
          </Link>
        );
      } else if (matchStr.startsWith('**') && matchStr.endsWith('**')) {
        parts.push(
          <strong key={`${lineIdx}-${match.index}`} className="font-extrabold text-foreground">
            {matchStr.slice(2, -2)}
          </strong>
        );
      } else if (matchStr.startsWith('`') && matchStr.endsWith('`')) {
        parts.push(
          <code key={`${lineIdx}-${match.index}`} className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] text-foreground border border-border">
            {matchStr.slice(1, -1)}
          </code>
        );
      }

      lastIndex = regex.lastIndex;
    }

    if (lastIndex < line.length) {
      parts.push(line.substring(lastIndex));
    }

    // Bullet line formatting
    if (line.trim().startsWith('- ') || line.trim().startsWith('* ')) {
      return (
        <div key={lineIdx} className="flex items-start gap-1.5 pl-1.5">
          <span className="text-primary mt-1 text-[8px]">•</span>
          <div className="flex-1">{parts}</div>
        </div>
      );
    }

    return (
      <p key={lineIdx} className="leading-relaxed">
        {parts}
      </p>
    );
  });
}

export function AiAssistantWidget() {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [properties, setProperties] = useState<PropertyMetric[]>([]);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Load initial properties overview
  useEffect(() => {
    let isMounted = true;
    async function loadProperties() {
      try {
        const res = await fetch('/api/ai/properties-summary');
        if (!res.ok) return;
        const data = await res.json();
        if (isMounted && data?.properties) {
          setProperties(data.properties);
        }
      } catch {}
    }
    loadProperties();
    return () => {
      isMounted = false;
    };
  }, []);

  // Initial welcome message once opened
  useEffect(() => {
    if (isOpen && messages.length === 0) {
      const currentProp = properties.find((p) => p.isCurrent) || properties[0];
      const multiHotelNote =
        properties.length > 1
          ? `\n\n🏢 **Multi-Hotel Intelligence Active**: You have **${properties.length} properties** connected (${properties.map((p) => p.name).join(', ')}). You can ask me to compare income, occupancy, or guest arrivals across any of your hotels!`
          : '';

      const greeting = `Hello! I am your **Antigravity PMS AI Assistant** 🏨✨.\n\nI can answer questions about your hotel operations, Indian GST rules, night audit procedures, or provide live revenue data.${multiHotelNote}\n\n**How can I assist you right now?**`;

      setMessages([
        {
          id: 'welcome',
          role: 'assistant',
          content: greeting,
          relatedProperties: properties,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    }
  }, [isOpen, properties]);

  // Auto-scroll chat to bottom
  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isLoading, isOpen]);

  // Focus input when opened
  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 150);
    }
  }, [isOpen]);

  const handleSend = async (textToSend?: string) => {
    const query = (textToSend || input).trim();
    if (!query || isLoading) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: query,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setIsLoading(true);

    try {
      const historyPayload = messages
        .slice(-10)
        .map((m) => ({ role: m.role, content: m.content }));

      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ message: query, history: historyPayload }),
      });

      const data = await res.json().catch(() => null);
      const botMsg: ChatMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        content: data?.answer || data?.message || 'I am processing your query. Please ask again.',
        relatedProperties: data?.relatedProperties,
        ragArticles: data?.ragArticles,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      setMessages((prev) => [...prev, botMsg]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          content: 'Sorry, I encountered a temporary connection issue. Please try your question again.',
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <>
      {/* Floating Trigger Button */}
      <div className="fixed bottom-5 right-5 z-40">
        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          className={`group flex items-center gap-2.5 rounded-full px-4 py-2.5 sm:px-5 sm:py-3 shadow-xl transition-all duration-200 active:scale-95 cursor-pointer ${
            isOpen
              ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-950 border border-slate-700 dark:border-slate-300'
              : 'bg-gradient-to-r from-violet-600 via-indigo-600 to-primary text-white hover:brightness-110 shadow-indigo-500/25'
          }`}
          aria-label={isOpen ? 'Close AI Assistant' : 'Open AI Assistant'}
        >
          <span className="text-base sm:text-lg animate-bounce" aria-hidden>
            ✨
          </span>
          <span className="text-xs sm:text-sm font-black tracking-wide">
            {isOpen ? 'Close AI' : 'Ask AI'}
          </span>
          {properties.length > 1 && !isOpen && (
            <span className="hidden sm:inline-flex items-center justify-center rounded-full bg-white/20 px-1.5 py-0.5 text-[10px] font-bold">
              {properties.length} Hotels
            </span>
          )}
        </button>
      </div>

      {/* Slide-out / Modal Chat Drawer */}
      {isOpen && (
        <div className="fixed inset-x-2 bottom-20 sm:inset-x-auto sm:right-6 sm:bottom-20 z-40 w-auto sm:w-[440px] max-h-[calc(100vh-6.5rem)] rounded-2xl bg-card border border-border shadow-[0_25px_60px_-15px_rgba(0,0,0,0.4)] flex flex-col overflow-hidden text-card-foreground animate-in slide-in-from-bottom-5 duration-200">
          {/* Header */}
          <div className="relative bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 px-4 py-3.5 text-white flex items-center justify-between border-b border-white/10 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="grid h-8 w-8 place-items-center rounded-xl bg-gradient-to-tr from-violet-500 to-indigo-500 text-sm shadow-inner shrink-0">
                ✨
              </span>
              <div className="min-w-0">
                <h3 className="font-display text-sm font-black truncate">Antigravity AI Assistant</h3>
                <p className="text-[11px] text-slate-300 truncate">
                  {properties.length > 1
                    ? `Live Cross-Property Intelligence (${properties.length} Hotels)`
                    : 'PMS Intelligence & Knowledge Base'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="grid h-7 w-7 place-items-center rounded-lg bg-white/10 hover:bg-white/20 text-slate-300 hover:text-white transition cursor-pointer"
                title="Close AI Assistant"
              >
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.4}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
          </div>

          {/* Quick Prompts Carousel */}
          <div className="flex items-center gap-1.5 overflow-x-auto px-3 py-2 bg-muted/40 border-b border-border scrollbar-none shrink-0">
            {QUICK_PROMPTS.map((prompt, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => handleSend(prompt)}
                disabled={isLoading}
                className="rounded-full bg-card hover:bg-accent/10 border border-border px-2.5 py-1 text-[11px] font-bold text-foreground hover:text-primary whitespace-nowrap transition active:scale-95 cursor-pointer shrink-0 disabled:opacity-50"
              >
                {prompt}
              </button>
            ))}
          </div>

          {/* Message List */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4 max-h-[460px] text-xs">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-primary text-primary-foreground font-semibold rounded-br-xs shadow-xs'
                      : 'bg-muted/70 dark:bg-muted/40 border border-border text-foreground rounded-bl-xs'
                  }`}
                >
                  <div className="leading-relaxed font-sans space-y-1.5">
                    {renderFormattedMessage(msg.content, () => setIsOpen(false))}
                  </div>

                  {/* Render Property Metrics Cards if attached */}
                  {msg.relatedProperties && msg.relatedProperties.length > 0 && (
                    <div className="mt-3 space-y-2 border-t border-border/60 pt-2.5">
                      <p className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">
                        {msg.relatedProperties.length > 1
                          ? `Cross-Property Live Pulse (${msg.relatedProperties.length} Properties)`
                          : 'Property Live Pulse'}
                      </p>
                      <div className="grid gap-2">
                        {msg.relatedProperties.map((p) => {
                          const cur = p.currency === 'INR' ? '₹' : `${p.currency} `;
                          return (
                            <div
                              key={p.id}
                              className="rounded-xl border border-border bg-card p-2.5 shadow-2xs text-[11px]"
                            >
                              <div className="flex items-center justify-between font-bold text-foreground">
                                <span className="truncate flex items-center gap-1.5">
                                  <span>🏨</span>
                                  <span>{p.name}</span>
                                  {p.isCurrent && (
                                    <span className="rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[9px] px-1 py-0.2 font-black">
                                      CURRENT
                                    </span>
                                  )}
                                </span>
                                <span className="text-emerald-600 dark:text-emerald-400 font-extrabold shrink-0">
                                  {p.occupancyPercent}% Occ
                                </span>
                              </div>

                              <div className="mt-1.5 grid grid-cols-2 gap-1 text-[10px] text-slate-700 dark:text-slate-300">
                                <div>
                                  <span className="text-muted-foreground">Today Rev: </span>
                                  <span className="font-extrabold text-foreground">
                                    {cur}
                                    {p.todayIncome.toLocaleString('en-IN')}
                                  </span>
                                </div>
                                <div>
                                  <span className="text-muted-foreground">MTD: </span>
                                  <span className="font-extrabold text-foreground">
                                    {cur}
                                    {p.monthIncome.toLocaleString('en-IN')}
                                  </span>
                                </div>
                                <div>
                                  <span className="text-muted-foreground">Rooms: </span>
                                  <span className="font-semibold text-foreground">
                                    {p.occupiedRooms}/{p.totalRooms} Occ
                                  </span>
                                </div>
                                <div>
                                  <span className="text-muted-foreground">Arrivals: </span>
                                  <span className="font-semibold text-foreground">{p.todayArrivals} guests</span>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Render RAG Article tags if any */}
                  {msg.ragArticles && msg.ragArticles.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-1 border-t border-border/60 pt-2">
                      <span className="text-[10px] text-muted-foreground">Referenced Guides:</span>
                      {msg.ragArticles.map((article, i) => (
                        <span
                          key={i}
                          className="rounded-md bg-secondary px-1.5 py-0.5 text-[10px] font-bold text-secondary-foreground"
                        >
                          📄 {article}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                <span className="mt-1 text-[10px] text-muted-foreground px-1 font-mono">
                  {msg.timestamp}
                </span>
              </div>
            ))}

            {/* Typing indicator */}
            {isLoading && (
              <div className="flex items-center gap-1.5 rounded-2xl bg-muted/60 px-3.5 py-2.5 w-fit border border-border">
                <span className="h-1.5 w-1.5 rounded-full bg-primary animate-pulse" />
                <span className="h-1.5 w-1.5 rounded-full bg-primary animate-pulse [animation-delay:0.2s]" />
                <span className="h-1.5 w-1.5 rounded-full bg-primary animate-pulse [animation-delay:0.4s]" />
                <span className="text-[11px] font-bold text-muted-foreground ml-1">
                  Querying hotel intelligence...
                </span>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Input bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="p-3 bg-card border-t border-border flex items-center gap-2 shrink-0"
          >
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                properties.length > 1
                  ? 'Ask anything (e.g. yesterday revenue, tomorrow arrivals, compare hotels)...'
                  : 'Ask anything (e.g. yesterday income, room 101 status, arrivals tomorrow, GST)...'
              }
              disabled={isLoading}
              className="flex-1 rounded-xl border border-input bg-background px-3 py-2 text-xs font-medium text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={isLoading || !input.trim()}
              className="grid h-8 w-8 place-items-center rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-40 transition active:scale-95 cursor-pointer shrink-0 shadow-sm"
              title="Send query"
            >
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.4}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12h15m0 0l-6.75-6.75M19.5 12l-6.75 6.75" />
              </svg>
            </button>
          </form>
        </div>
      )}
    </>
  );
}
