import { useEffect, useRef, useState } from "react";
import { Send, Loader2, MessageSquare, Trash2, CheckCircle2, ExternalLink } from "lucide-react";
import { useLocation } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";

type MuseContext = { type: "quote" | "client" | "product"; id: string; label?: string } | null;
type Message = { role: "user" | "assistant"; content: string };
type PendingQuote = { id: string; expires_at: string } | null;

const MAX_STORED_MESSAGES = 20;
const getHistoryKey = (userId: string) => `mica-chat-${userId}`;

const JOHN_FLAVIO_ID = "8e85ce2b-4169-407c-b243-a3537a503526";

function MicaPrism({ className }: { className: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M12 2.8 21 19.5H3L12 2.8Z" />
      <path d="m12 2.8-1.1 16.7M12 2.8l6.2 16.7M3 19.5l7.9-7.2 7.3 7.2" />
      <path d="m10.9 19.5 1.1-7.2" />
    </svg>
  );
}

export default function MusePanel() {
  const { user } = useAuth();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [context, setContext] = useState<MuseContext>(null);
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [historyLoadedFor, setHistoryLoadedFor] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [pendingQuote, setPendingQuote] = useState<PendingQuote>(null);
  const [createdQuoteUrl, setCreatedQuoteUrl] = useState<string | null>(null);
  const requestVersion = useRef(0);
  const historyKey = user?.id ? getHistoryKey(user.id) : null;
  const pendingQuoteKey = user?.id ? `mica-pending-quote-${user.id}` : null;

  // Restore only the authenticated user's own local conversation.
  useEffect(() => {
    if (!historyKey) {
      setMessages([]);
      setHistoryLoadedFor(null);
      return;
    }
    try {
      const raw = window.localStorage.getItem(historyKey);
      const parsed = raw ? JSON.parse(raw) : [];
      const valid = Array.isArray(parsed)
        ? parsed.filter((item): item is Message =>
            item && (item.role === "user" || item.role === "assistant") && typeof item.content === "string"
          ).slice(-MAX_STORED_MESSAGES)
        : [];
      setMessages(valid);
    } catch {
      setMessages([]);
    }
    setHistoryLoadedFor(historyKey);
    try {
      const pendingRaw = window.localStorage.getItem(pendingQuoteKey!);
      const pending = pendingRaw ? JSON.parse(pendingRaw) : null;
      if (pending?.id && pending?.expires_at && new Date(pending.expires_at).getTime() > Date.now()) setPendingQuote(pending);
      else window.localStorage.removeItem(pendingQuoteKey!);
    } catch { setPendingQuote(null); }
  }, [historyKey]);

  // Do not overwrite storage with the initial empty state before restoration completes.
  useEffect(() => {
    if (!historyKey || historyLoadedFor !== historyKey) return;
    try {
      window.localStorage.setItem(historyKey, JSON.stringify(messages.slice(-MAX_STORED_MESSAGES)));
    } catch {
      // Storage can be unavailable or full; the live conversation remains usable.
    }
  }, [historyKey, historyLoadedFor, messages]);
  useEffect(() => {
    if (!pendingQuoteKey) return;
    try {
      if (pendingQuote) window.localStorage.setItem(pendingQuoteKey, JSON.stringify(pendingQuote));
      else window.localStorage.removeItem(pendingQuoteKey);
    } catch { /* local persistence is best-effort */ }
  }, [pendingQuoteKey, pendingQuote]);
  const visible = user?.id === JOHN_FLAVIO_ID && ["/quotes", "/clients", "/products"].includes(location.pathname);

  useEffect(() => {
    const onContext = (event: Event) => {
      const detail = (event as CustomEvent<MuseContext>).detail;
      if (detail?.id && ["quote", "client", "product"].includes(detail.type)) {
        setContext(detail);
      }
    };
    window.addEventListener("muse:context", onContext);
    return () => window.removeEventListener("muse:context", onContext);
  }, []);

  useEffect(() => {
    setContext(null);
    setQuestion("");
  }, [location.pathname]);

  const confirmPendingQuote = async (confirmationText = "Confirmar criação do orçamento") => {
    if (!pendingQuote || sending) return;
    const confirmationId = pendingQuote.id;
    requestVersion.current += 1;
    setQuestion("");
    setMessages(prev => [...prev, { role: "user", content: confirmationText }].slice(-MAX_STORED_MESSAGES));
    setSending(true);
    try {
      const { data, error } = await supabase.functions.invoke("muse-api/orcamentos/confirmar", {
        method: "POST",
        body: { confirmation_id: confirmationId },
      });
      if (error) throw error;
      if (!data?.data?.id) throw new Error("A Mica não confirmou a criação do orçamento.");
      const quoteNumber = data.data.quote_number || data.data.id;
      setPendingQuote(null);
      if (pendingQuoteKey) { try { window.localStorage.removeItem(pendingQuoteKey); } catch { /* ignore */ } }
      setCreatedQuoteUrl(data.url || "/quotes");
      setMessages(prev => [...prev, {
        role: "assistant",
        content: "Orçamento " + quoteNumber + " criado com sucesso como Pré-venda. Total: " + Number(data.data.total_amount || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }) + ". Nenhuma mensagem foi enviada e o orçamento não foi encaminhado automaticamente para faturamento.",
      }].slice(-MAX_STORED_MESSAGES));
    } catch (err: any) {
      setMessages(prev => [...prev, { role: "assistant", content: err?.message || "Não foi possível criar o orçamento. Gere uma nova prévia e tente novamente." }].slice(-MAX_STORED_MESSAGES));
    } finally {
      setSending(false);
    }
  };

  const send = async () => {
    const text = question.trim();
    if (!text || sending) return;
    if (pendingQuote && /^(?:pode criar(?: o orçamento)?|confirmo(?: a criação)?|confirma(?:r)?(?: a criação)?|sim, pode criar|autorizo)[.!\\s]*$/i.test(text)) {
      await confirmPendingQuote(text);
      return;
    }
    if (pendingQuote) {
      setPendingQuote(null);
      if (pendingQuoteKey) { try { window.localStorage.removeItem(pendingQuoteKey); } catch { /* ignore */ } }
    }
    setQuestion("");
    setMessages(prev => [...prev, { role: "user", content: text }].slice(-MAX_STORED_MESSAGES));
    setSending(true);
    const currentRequestVersion = requestVersion.current;
    try {
      const { data, error } = await supabase.functions.invoke("muse-api/conversar", {
        method: "POST",
        body: { question: text, context: context ? { type: context.type, id: context.id } : null },
      });
      if (error) throw error;
      if (!data?.answer) throw new Error("A Mica não retornou uma resposta.");
      if (data.quote_confirmation?.id) setPendingQuote(data.quote_confirmation);
      if (currentRequestVersion === requestVersion.current) {
        setMessages(prev => [...prev, { role: "assistant", content: data.answer }].slice(-MAX_STORED_MESSAGES));
      }
    } catch (err: any) {
      if (currentRequestVersion === requestVersion.current) {
        setMessages(prev => [...prev, { role: "assistant", content: err?.message || "Não foi possível consultar a Mica agora." }].slice(-MAX_STORED_MESSAGES));
      }
    } finally {
      setSending(false);
    }
  };

  const clearConversation = () => {
    requestVersion.current += 1;
    setMessages([]);
    setPendingQuote(null);
    setCreatedQuoteUrl(null);
    setSending(false);
    if (pendingQuoteKey) { try { window.localStorage.removeItem(pendingQuoteKey); } catch { /* ignore */ } }
    if (historyKey) {
      try { window.localStorage.removeItem(historyKey); } catch { /* ignore storage failures */ }
    }
  };

  if (!visible) return null;
  return <>
    <Button variant="outline" size="sm" className="mr-2 gap-2 border-primary/30 text-primary hover:bg-primary/5" onClick={() => setOpen(true)}>
      <MicaPrism className="h-4 w-4" /> Pergunte à Mica
    </Button>
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-[440px]">
        <SheetHeader className="border-b px-5 py-4 text-left">
          <SheetTitle className="flex items-center gap-2"><MicaPrism className="h-5 w-5 text-primary" /> Pergunte à Mica</SheetTitle>
          <div className="flex items-center justify-between gap-3">
            <SheetDescription>Assistente do CRM MCI, restrita à sua carteira.</SheetDescription>
            <Button type="button" variant="ghost" size="sm" className="h-8 shrink-0 gap-1.5 text-muted-foreground hover:text-destructive" onClick={clearConversation} disabled={messages.length === 0 && !sending}>
              <Trash2 className="h-3.5 w-3.5" /> Limpar conversa
            </Button>
          </div>
          <div className="rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
            {context ? <>Contexto: <strong>{context.type === "quote" ? "Orçamento" : context.type === "client" ? "Cliente" : "Produto"}</strong>{context.label ? " · " + context.label : ""}</> : "Sem registro selecionado. Abra um orçamento, cliente ou produto para contextualizar a pergunta."}
          </div>
        </SheetHeader>
        <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
          {messages.length === 0 && <div className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground"><MessageSquare className="mb-2 h-5 w-5" />Pergunte sobre o registro aberto, seus orçamentos, clientes, produtos ou pipeline.</div>}
          {messages.map((m, i) => <div key={i} className={m.role === "user" ? "ml-8 rounded-xl bg-primary px-3 py-2 text-sm text-primary-foreground" : "mr-4 whitespace-pre-wrap rounded-xl bg-muted px-3 py-2 text-sm"}>{m.content}</div>)}
          {pendingQuote && <div className="rounded-xl border border-primary/30 bg-primary/5 p-3">
            <p className="mb-2 text-sm font-medium">Prévia pronta. Nenhum orçamento foi criado ainda.</p>
            <Button className="w-full gap-2" onClick={() => void confirmPendingQuote()} disabled={sending}>
              {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
              Criar orçamento
            </Button>
            <p className="mt-2 text-xs text-muted-foreground">A confirmação expira em 30 minutos. Você também pode digitar “pode criar”.</p>
          </div>}
          {createdQuoteUrl && <Button variant="outline" className="w-full gap-2" onClick={() => window.location.assign(createdQuoteUrl)}>
            <ExternalLink className="h-4 w-4" /> Abrir orçamento criado
          </Button>}
          {sending && <div className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Mica está analisando...</div>}
        </div>
        <div className="border-t p-4">
          <Textarea value={question} onChange={e => setQuestion(e.target.value)} placeholder="Digite sua pergunta..." rows={3} maxLength={2000} onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(); } }} />
          <div className="mt-2 flex justify-between text-xs text-muted-foreground"><span>Enter envia · Shift+Enter quebra linha</span><span>{question.length}/2000</span></div>
          <Button className="mt-3 w-full gap-2" onClick={() => void send()} disabled={!question.trim() || sending}><Send className="h-4 w-4" /> Enviar pergunta</Button>
        </div>
      </SheetContent>
    </Sheet>
  </>;
}
