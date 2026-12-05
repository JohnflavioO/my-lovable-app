import { useEffect, useState } from "react";
import { Send, Loader2, MessageSquare } from "lucide-react";
import { useLocation } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";

type MuseContext = { type: "quote" | "client" | "product"; id: string; label?: string } | null;
type Message = { role: "user" | "assistant"; content: string };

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
  const [sending, setSending] = useState(false);
  const visible = user?.id === JOHN_FLAVIO_ID && ["/quotes", "/clients", "/products"].includes(location.pathname);

  useEffect(() => {
    const onContext = (event: Event) => {
      const detail = (event as CustomEvent<MuseContext>).detail;
      if (detail?.id && ["quote", "client", "product"].includes(detail.type)) {
        setContext(detail);
        setMessages([]);
      }
    };
    window.addEventListener("muse:context", onContext);
    return () => window.removeEventListener("muse:context", onContext);
  }, []);

  useEffect(() => {
    setContext(null);
    setMessages([]);
    setQuestion("");
  }, [location.pathname]);

  const send = async () => {
    const text = question.trim();
    if (!text || sending) return;
    setQuestion("");
    setMessages(prev => [...prev, { role: "user", content: text }]);
    setSending(true);
    try {
      const { data, error } = await supabase.functions.invoke("muse-api/conversar", {
        method: "POST",
        body: { question: text, context: context ? { type: context.type, id: context.id } : null },
      });
      if (error) throw error;
      if (!data?.answer) throw new Error("A Mica não retornou uma resposta.");
      setMessages(prev => [...prev, { role: "assistant", content: data.answer }]);
    } catch (err: any) {
      setMessages(prev => [...prev, { role: "assistant", content: err?.message || "Não foi possível consultar a Mica agora." }]);
    } finally {
      setSending(false);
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
          <SheetDescription>Assistente do CRM MCI, restrita à sua carteira.</SheetDescription>
          <div className="rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
            {context ? <>Contexto: <strong>{context.type === "quote" ? "Orçamento" : context.type === "client" ? "Cliente" : "Produto"}</strong>{context.label ? " · " + context.label : ""}</> : "Sem registro selecionado. Abra um orçamento, cliente ou produto para contextualizar a pergunta."}
          </div>
        </SheetHeader>
        <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
          {messages.length === 0 && <div className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground"><MessageSquare className="mb-2 h-5 w-5" />Pergunte sobre o registro aberto, seus orçamentos, clientes, produtos ou pipeline.</div>}
          {messages.map((m, i) => <div key={i} className={m.role === "user" ? "ml-8 rounded-xl bg-primary px-3 py-2 text-sm text-primary-foreground" : "mr-4 whitespace-pre-wrap rounded-xl bg-muted px-3 py-2 text-sm"}>{m.content}</div>)}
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
