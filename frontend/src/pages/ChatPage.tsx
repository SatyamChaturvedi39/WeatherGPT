import React, { useState, useRef, useEffect } from 'react';
import { Send, Shield, User, Bot, Loader2 } from 'lucide-react';
import { api } from '../lib/api';
import { ChatMessage } from '../types';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { PageHeader } from '../components/layout/PageHeader';
import { ChatMarkdown } from '../components/chat/ChatMarkdown';

interface ChatPageProps {
  location: { name: string; lat: number; lon: number };
  activity: string;
}

export const ChatPage: React.FC<ChatPageProps> = ({ location, activity }) => {
  const prettyActivity = activity.replace(/_/g, ' ');
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'initial',
      sender: 'assistant',
      text: `Hello! I am **WeatherGPT**, grounded in live meteorological telemetry for **${location.name}**. Ask me about local rain, **commute raincoat advice** (e.g. *Whitefield to HSR at 5pm*), **flight disruption risks**, or **${prettyActivity}** conditions.`,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
  ]);
  const [input, setInput] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const suggestedQuestions = [
    `Will it rain today in ${location.name}?`,
    `If I travel by scooter from Koramangala to Nandi Hills tomorrow morning at 4 AM will I need a raincoat?`,
    `From Whitefield to HSR Layout will I need a raincoat on scooter at 5pm?`,
    `Flight cancellation risk from Bengaluru to Delhi`,
    `Is it safe for outdoor ${prettyActivity} this afternoon?`,
  ];

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const handleSend = async (textToSend?: string) => {
    const text = textToSend || input.trim();
    if (!text || loading) return;

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      sender: 'user',
      text,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    try {
      const res = await api.sendChatMessage({
        session_id: 'browser-session-1',
        message: text,
        lat: location.lat,
        lon: location.lon,
        activity,
        location_name: location.name,
        history: messages.slice(-6).map((m) => ({ role: m.sender, content: m.text })),
      });

      const assistantMsg: ChatMessage = {
        id: `assistant-${Date.now()}`,
        sender: 'assistant',
        text: res.answer,
        sources: res.sources,
        confidence: res.confidence ?? undefined,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch {
      const errorMsg: ChatMessage = {
        id: `assistant-${Date.now()}`,
        sender: 'assistant',
        text: 'Sorry, I encountered an issue retrieving verified forecast data. Please try again.',
        confidence: 0.0,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      setMessages((prev) => [...prev, errorMsg]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Grounded RAG Assistant"
        title="Weather Intelligence Chat"
        subtitle="Conversational assistant strictly answering from retrieved forecast and road/aviation telemetry."
        actions={
          <Badge variant="info" icon={<Shield className="w-3 h-3 stroke-[2]" />}>
            Guardrails Active
          </Badge>
        }
      />

      <div className="flex flex-col h-[calc(100vh-14.5rem)] min-h-[460px] bg-app-surface/85 backdrop-blur-xl border border-border-subtle/90 rounded-2xl shadow-card overflow-hidden">
        {/* Messages feed */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex items-start gap-3 ${
                msg.sender === 'user' ? 'justify-end' : 'justify-start'
              }`}
            >
              {msg.sender === 'assistant' && (
                <div className="w-8 h-8 rounded-full bg-accent/10 border border-accent/20 flex items-center justify-center shrink-0 text-accent">
                  <Bot className="w-4 h-4 stroke-[1.75]" />
                </div>
              )}

              <div
                className={`max-w-[90%] sm:max-w-[82%] p-3.5 sm:p-4 rounded-2xl text-xs leading-relaxed ${
                  msg.sender === 'user'
                    ? 'bg-accent text-accent-fg shadow-sm'
                    : 'bg-app-surface/95 border border-border-subtle text-text-primary shadow-sm'
                }`}
              >
                {msg.sender === 'user' ? (
                  <p className="whitespace-pre-line">{msg.text}</p>
                ) : (
                  <ChatMarkdown content={msg.text} />
                )}

                {/* Source chips & confidence */}
                {msg.sender === 'assistant' && (
                  <div className="mt-2.5 pt-2 border-t border-border-subtle flex flex-wrap items-center justify-between gap-2 text-2xs text-text-muted">
                    <div className="flex flex-wrap gap-1 items-center">
                      {!!msg.sources?.length && <span>Source:</span>}
                      {msg.sources?.map((s, idx) => (
                        <span
                          key={idx}
                          className="px-1.5 py-0.5 rounded bg-app-surface border border-border-subtle text-text-secondary font-mono"
                        >
                          {s}
                        </span>
                      ))}
                    </div>
                    {typeof msg.confidence === 'number' && (
                      <span className="font-mono tabular-nums text-text-muted">
                        Confidence: <strong>{Math.round(msg.confidence * 100)}%</strong>
                      </span>
                    )}
                  </div>
                )}

                <span
                  className={`block text-[10px] text-right mt-1.5 tabular-nums ${
                    msg.sender === 'user' ? 'text-accent-fg/80' : 'text-text-muted'
                  }`}
                >
                  {msg.timestamp}
                </span>
              </div>

              {msg.sender === 'user' && (
                <div className="w-7 h-7 rounded-btn bg-app-subtle border border-border-default flex items-center justify-center shrink-0 text-text-secondary">
                  <User className="w-4 h-4 stroke-[1.75]" />
                </div>
              )}
            </div>
          ))}

          {loading && (
            <div className="flex items-center gap-2.5 text-xs text-text-muted">
              <div className="w-7 h-7 rounded-btn bg-app-subtle border border-border-default flex items-center justify-center shrink-0 text-accent">
                <Bot className="w-4 h-4 stroke-[1.75]" />
              </div>
              <div className="bg-app-subtle border border-border-subtle px-3 py-2 rounded-card flex items-center gap-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-accent" />
                <span>Checking forecast telemetry...</span>
              </div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Suggested Prompts */}
        <div className="px-4 py-2.5 border-t border-border-subtle/80 bg-app-subtle/45 flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-2xs text-text-muted shrink-0 mr-1">Suggested:</span>
          {suggestedQuestions.map((q, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => handleSend(q)}
              className="shrink-0 px-3 py-1 rounded-full bg-app-surface/90 border border-border-subtle hover:border-accent/40 text-text-secondary hover:text-text-primary text-2xs transition-colors"
            >
              {q}
            </button>
          ))}
        </div>

        {/* Input form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
          className="p-3 sm:p-3.5 border-t border-border-subtle/80 bg-app-surface/90 flex items-center gap-2"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask a question about the forecast..."
            className="flex-1 bg-app-subtle/80 border border-border-default rounded-full px-4 py-2 text-xs text-text-primary placeholder:text-text-muted focus:border-accent focus-visible:outline-none transition-colors"
          />
          <Button
            type="submit"
            variant="primary"
            size="sm"
            disabled={!input.trim() || loading}
            aria-label="Send message"
          >
            <Send className="w-3.5 h-3.5" />
          </Button>
        </form>
      </div>
    </div>
  );
};
