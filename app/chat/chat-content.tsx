"use client";

import { useState, useRef, useEffect } from "react";
import { PageHeader } from "../components/money-ui";
import { ArrowUp, Sparkles } from "lucide-react";
import { motion } from "motion/react";

interface ChatMessage {
  role: "user" | "assistant";
  text: string;
  ts: number;
}

const DEMO_MESSAGES: ChatMessage[] = [
  { role: "user", text: "How much did I spend on food this month?", ts: Date.now() - 60000 },
  {
    role: "assistant",
    text: "You've spent about $134 on Food this month: $92 at Metro for groceries and $42 via Uber Eats on your Visa. That's fairly typical compared to your 3-month average of $120/month in this category.",
    ts: Date.now() - 55000,
  },
  { role: "user", text: "Am I on track with my savings goals?", ts: Date.now() - 30000 },
  {
    role: "assistant",
    text: "Your Emergency Fund is at $9,200 of $20,000, about 46% there. At your current savings rate (~$1,850/month after expenses), you should hit the target in roughly 6 months, which puts you ahead of your goal date. Your Condo Down Payment ($3,000 of $80,000) will take longer at current rates, roughly 3.5 years. Consider increasing your investing allocation if you want to accelerate it.",
    ts: Date.now() - 25000,
  },
];

export function ChatContent({
  demoMode = false,
}: {
  demoMode?: boolean;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>(
    demoMode ? DEMO_MESSAGES : []
  );
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const scroller = messagesEndRef.current?.parentElement;
    scroller?.scrollTo({top:scroller.scrollHeight, behavior:"smooth"});
  }, [messages]);

  const sendMessage = async () => {
    const text = input.trim();
    if (!text || loading) return;

    const userMsg: ChatMessage = { role: "user", text, ts: Date.now() };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setLoading(true);

    const endpoint = demoMode ? "/api/ai/demo-chat" : "/api/ai/chat";

    try {
      const history = messages.slice(-6).map((m) => ({
        role: m.role,
        text: m.text,
      }));

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: text, history }),
      });

      const data = await res.json();
      const reply = res.ok
        ? (data.reply || "Sorry, I couldn't generate a response.")
        : (data.error || data.reply || "Something went wrong. Please try again.");
      setMessages((prev) => [
        ...prev,
        { role: "assistant", text: reply, ts: Date.now() },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          text: "Something went wrong. Please try again.",
          ts: Date.now(),
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  return (
    <>
      <PageHeader
        title="AI Assistant" quiet
        description="Ask about your balances, spending, goals or investments. Answers use your live data."
      />

      <div data-tour="chat-panel" className="money-chat-panel flex flex-col overflow-hidden rounded-card bg-bg-secondary shadow-e1">
        {/* Messages */}
        <div className="min-h-0 flex-1 overflow-y-auto p-4 space-y-4">
          {messages.length === 0 && (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-[18px] bg-accent/10">
                <Sparkles className="h-7 w-7 text-accent" aria-hidden />
              </div>
              <h2 className="mb-1.5 font-display text-title-2 text-text-primary">Ask about your money</h2>
              <p className="mb-6 max-w-md text-subhead text-text-secondary">
                Spending, savings, goals and investments, answered from your own data.
              </p>
              <div className="flex max-w-xl flex-wrap justify-center gap-2">
                {[
                  "How much did I spend this month?",
                  "What's my savings rate trend?",
                  "Which category costs me the most?",
                  "Am I on track for my goals?",
                ].map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => setInput(q)}
                    className="rounded-full bg-bg-elevated px-3.5 py-2 text-footnote font-medium text-text-primary transition-[background-color,transform] duration-press ease-out hover:bg-text-primary/[0.09] active:scale-[0.97]"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((msg, i) => (
            <motion.div
              key={`${msg.ts}-${i}`}
              initial={{ opacity: 0, y: 8, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ type: "spring", duration: 0.35, bounce: 0.15 }}
              className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
            >
              <div
                className={`max-w-[85%] px-4 py-2.5 text-body leading-relaxed sm:max-w-[75%] ${
                  msg.role === "user"
                    ? "rounded-[20px] rounded-br-[6px] bg-accent-fill text-white"
                    : "rounded-[20px] rounded-bl-[6px] bg-bg-elevated text-text-primary"
                }`}
              >
                {msg.role === "assistant" && <span className="sr-only">Assistant: </span>}
                <p className="whitespace-pre-line">{msg.text}</p>
              </div>
            </motion.div>
          ))}

          {loading && (
            <div className="flex justify-start" role="status" aria-label="Assistant is typing">
              <div className="flex items-center gap-1 rounded-[20px] rounded-bl-[6px] bg-bg-elevated px-4 py-3.5">
                {[0, 1, 2].map((d) => (
                  <span key={d} className="ds-typing-dot h-2 w-2 rounded-full bg-text-tertiary" style={{ animationDelay: `${d * 160}ms` }} />
                ))}
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Input */}
        <div className="border-t border-border-subtle p-3 sm:p-4">
          <div className="flex items-end gap-2 rounded-[24px] bg-bg-elevated p-1.5 pl-4 transition-shadow focus-within:shadow-[0_0_0_3px_color-mix(in_srgb,var(--accent)_25%,transparent)]">
            <textarea
              aria-label="Message"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Ask about your finances…"
              rows={1}
              className="min-h-9 flex-1 resize-none bg-transparent py-2 text-body text-text-primary outline-none placeholder:text-text-tertiary"
              style={{ maxHeight: 120 }}
            />
            <button
              type="button"
              aria-label="Send message"
              onClick={sendMessage}
              disabled={loading || !input.trim()}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent-fill text-white transition-[opacity,transform] duration-press ease-out active:scale-[0.92] disabled:opacity-30"
            >
              <ArrowUp className="h-[18px] w-[18px]" strokeWidth={2.5} />
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
