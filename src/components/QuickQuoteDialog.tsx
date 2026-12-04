import { useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Search, Plus, Trash2, Loader2, CheckCircle2, ArrowLeft, Eye } from "lucide-react";
import { toast } from "sonner";

const API = "https://eaaktxdmgewpjyimzvbc.supabase.co/functions/v1/muse-api";
const money = (n: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(n || 0);
type Client = { id: string; name: string; company_name?: string; phone?: string; contact_phone?: string };
type Product = { id: string; name: string; brand?: string; code?: string; sku?: string; price?: number; description?: string; image_url?: string };
type Item = { product: Product; quantity: number; price: number; discount: number };

export default function QuickQuoteDialog({ triggerLabel = "Orçamento rápido", className = "" }: { triggerLabel?: string; className?: string }) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<"edit" | "preview" | "saved">("edit");
  const [clientQuery, setClientQuery] = useState("");
  const [clients, setClients] = useState<Client[]>([]);
  const [client, setClient] = useState<Client | null>(null);
  const [productQuery, setProductQuery] = useState("");
  const [products, setProducts] = useState<Product[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [validity, setValidity] = useState("15 dias");
  const [paymentMethod, setPaymentMethod] = useState("PIX");
  const [paymentTerms, setPaymentTerms] = useState("");
  const [deadline, setDeadline] = useState("");
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState<any>(null);

  const subtotal = useMemo(() => items.reduce((s, i) => s + i.quantity * i.price, 0), [items]);
  const total = useMemo(() => items.reduce((s, i) => s + i.quantity * i.price * (1 - i.discount / 100), 0), [items]);
  const discountTotal = subtotal - total;

  const request = async (path: string, body?: unknown) => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.access_token) throw new Error("Sua sessão expirou. Entre novamente no CRM.");
    const response = await fetch(API + path, {
      method: body ? "POST" : "GET",
      headers: { Authorization: "Bearer " + session.access_token, "Content-Type": "application/json" },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const json = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(json?.error?.message || "Não foi possível concluir a solicitação.");
    return json;
  };

  const searchClients = async (value: string) => {
    setClientQuery(value); setError("");
    if (value.trim().length < 2) { setClients([]); return; }
    setLoading(true);
    try { const r = await request("/clientes?q=" + encodeURIComponent(value.trim())); setClients(r.data || []); }
    catch (e: any) { setError(e.message); }
    finally { setLoading(false); }
  };
  const searchProducts = async (value: string) => {
    setProductQuery(value); setError("");
    if (value.trim().length < 2) { setProducts([]); return; }
    setLoading(true);
    try { const r = await request("/produtos?q=" + encodeURIComponent(value.trim())); setProducts(r.data || []); }
    catch (e: any) { setError(e.message); }
    finally { setLoading(false); }
  };
  const addProduct = (p: Product) => {
    setItems(prev => {
      const existing = prev.find(x => x.product.id === p.id);
      if (existing) return prev.map(x => x.product.id === p.id ? { ...x, quantity: x.quantity + 1 } : x);
      return [...prev, { product: p, quantity: 1, price: Number(p.price) || 0, discount: 0 }];
    });
    setProducts([]); setProductQuery("");
  };
  const updateItem = (id: string, patch: Partial<Item>) => setItems(prev => prev.map(x => x.product.id === id ? { ...x, ...patch } : x));
  const reset = () => { setStep("edit"); setClientQuery(""); setClients([]); setClient(null); setProductQuery(""); setProducts([]); setItems([]); setValidity("15 dias"); setPaymentMethod("PIX"); setPaymentTerms(""); setDeadline(""); setNotes(""); setError(""); setCreated(null); };
  const confirm = async () => {
    setError("");
    if (!client) return setError("Selecione um cliente da sua carteira.");
    if (!items.length) return setError("Adicione pelo menos um produto.");
    if (items.some(i => !Number.isInteger(i.quantity) || i.quantity <= 0 || !Number.isFinite(i.price) || i.price <= 0 || i.discount < 0 || i.discount > 100)) return setError("Revise quantidade, preço e desconto dos itens.");
    setSaving(true);
    try {
      const result = await request("/orcamentos", {
        client_id: client.id, proposal_validity: validity || "15 dias", payment_method: paymentMethod,
        payment_terms: paymentTerms, shipping_deadline: deadline, notes,
        items: items.map(i => ({ model: i.product.name, brand: i.product.brand, product_code: i.product.code || i.product.sku, quantity: i.quantity, price: i.price, discount_percent: i.discount, specifications: i.product.description || "" }))
      });
      setCreated(result.data); setStep("saved"); toast.success("Orçamento rápido criado com sucesso.");
    } catch (e: any) { setError(e.message); }
    finally { setSaving(false); }
  };

  return <>
    <Button className={className} onClick={() => { reset(); setOpen(true); }}><Plus className="h-4 w-4 mr-2" />{triggerLabel}</Button>
    <Dialog open={open} onOpenChange={v => { if (!v && saving) return; setOpen(v); }}>
      <DialogContent className="max-w-5xl max-h-[92vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{step === "preview" ? "Prévia do orçamento" : step === "saved" ? "Orçamento criado" : "Orçamento rápido"}</DialogTitle></DialogHeader>
        {step === "saved" ? <div className="py-10 text-center space-y-3"><CheckCircle2 className="h-12 w-12 text-emerald-600 mx-auto" /><h3 className="text-xl font-semibold">Orçamento {created?.quote_number || ""} criado</h3><p className="text-sm text-muted-foreground">Cliente: {client?.company_name || client?.name} · Total: {money(total)}</p><p className="text-xs text-muted-foreground">Criado por John Flavio · {created?.created_at ? new Date(created.created_at).toLocaleString("pt-BR") : new Date().toLocaleString("pt-BR")}</p><Button onClick={() => setOpen(false)}>Concluir</Button></div> :
        step === "preview" ? <div className="space-y-5">
          <div className="border rounded-xl p-5 space-y-3 bg-white text-slate-900"><div className="flex justify-between border-b pb-3"><div><h2 className="text-xl font-bold">MCI · ORÇAMENTO</h2><p className="text-sm">Proposta comercial</p></div><div className="text-right text-sm">Emissão: {new Date().toLocaleDateString("pt-BR")}<br/>Validade: {validity}</div></div>
          <div><b>Cliente:</b> {client?.company_name || client?.name}<br/><span className="text-sm">{client?.phone || client?.contact_phone || ""}</span></div>
          <table className="w-full text-sm"><thead><tr className="border-b"><th className="text-left py-2">Produto</th><th>Qtd.</th><th>Preço</th><th>Desc.</th><th className="text-right">Total</th></tr></thead><tbody>{items.map(i=><tr className="border-b" key={i.product.id}><td className="py-2">{i.product.name}<div className="text-xs text-slate-500">{i.product.brand || ""} {i.product.code || i.product.sku || ""}</div></td><td className="text-center">{i.quantity}</td><td className="text-center">{money(i.price)}</td><td className="text-center">{i.discount}%</td><td className="text-right">{money(i.quantity*i.price*(1-i.discount/100))}</td></tr>)}</tbody></table>
          <div className="ml-auto max-w-xs space-y-1 text-sm"><div className="flex justify-between"><span>Subtotal</span><b>{money(subtotal)}</b></div><div className="flex justify-between"><span>Desconto total</span><b>{money(discountTotal)}</b></div><div className="flex justify-between text-lg border-t pt-2"><b>Total final</b><b>{money(total)}</b></div></div>
          <div className="border-t pt-3 text-sm space-y-1"><p><b>Pagamento:</b> {paymentMethod} {paymentTerms && "· " + paymentTerms}</p><p><b>Prazo:</b> {deadline || "A combinar"}</p>{notes && <p><b>Observações:</b> {notes}</p>}<p><b>Responsável:</b> John Flavio</p></div></div>
          <div className="flex justify-between"><Button variant="outline" onClick={()=>setStep("edit")}><ArrowLeft className="h-4 w-4 mr-2"/>Voltar e editar</Button><Button onClick={confirm} disabled={saving}>{saving?<Loader2 className="h-4 w-4 mr-2 animate-spin"/>:<CheckCircle2 className="h-4 w-4 mr-2"/>}Confirmar e criar orçamento</Button></div>
        </div> :
        <div className="space-y-5">
          <section className="space-y-2"><Label>1. Cliente da minha carteira</Label>{client ? <div className="flex items-center justify-between rounded-lg border p-3"><div><b>{client.company_name || client.name}</b><p className="text-xs text-muted-foreground">{client.phone || client.contact_phone || ""}</p></div><Button size="sm" variant="ghost" onClick={()=>{setClient(null);setClientQuery("");}}>Trocar</Button></div> : <><Input placeholder="Buscar por nome ou telefone..." value={clientQuery} onChange={e=>searchClients(e.target.value)}/>{clients.length>0&&<div className="border rounded-lg max-h-40 overflow-y-auto">{clients.map(c=><button key={c.id} className="block w-full text-left p-3 hover:bg-muted border-b last:border-0" onClick={()=>{setClient(c);setClients([]);}}><b className="text-sm">{c.company_name || c.name}</b><span className="block text-xs text-muted-foreground">{c.phone || c.contact_phone || ""}</span></button>)}</div>}</>}</section>
          <section className="space-y-2"><Label>2. Produtos</Label><Input placeholder="Buscar produto por nome..." value={productQuery} onChange={e=>searchProducts(e.target.value)}/>{products.length>0&&<div className="border rounded-lg max-h-48 overflow-y-auto">{products.map(p=><button key={p.id} className="w-full text-left p-3 hover:bg-muted border-b last:border-0 flex justify-between gap-3" onClick={()=>addProduct(p)}><span><b className="text-sm">{p.name}</b><span className="block text-xs text-muted-foreground">{p.brand || "Sem marca"} · Código: {p.code || p.sku || "—"}</span></span><span className="text-sm font-semibold">{money(Number(p.price)||0)} <Plus className="inline h-3 w-3"/></span></button>)}</div>}</section>
          {items.length>0&&<section className="space-y-2"><Label>3. Itens do orçamento</Label><div className="space-y-2">{items.map(i=><div key={i.product.id} className="grid grid-cols-1 md:grid-cols-[1fr_90px_130px_100px_36px] gap-2 items-end border rounded-lg p-3"><div><b className="text-sm">{i.product.name}</b><p className="text-xs text-muted-foreground">{i.product.brand} · {i.product.code || i.product.sku}</p></div><div><Label className="text-xs">Quantidade</Label><Input type="number" min="1" value={i.quantity} onChange={e=>updateItem(i.product.id,{quantity:Number(e.target.value)})}/></div><div><Label className="text-xs">Preço unitário</Label><Input type="number" min="0" step="0.01" value={i.price} onChange={e=>updateItem(i.product.id,{price:Number(e.target.value)})}/></div><div><Label className="text-xs">Desconto %</Label><Input type="number" min="0" max="100" step="0.01" value={i.discount} onChange={e=>updateItem(i.product.id,{discount:Number(e.target.value)})}/></div><Button variant="ghost" size="icon" onClick={()=>setItems(prev=>prev.filter(x=>x.product.id!==i.product.id))}><Trash2 className="h-4 w-4"/></Button><div className="md:col-span-5 text-right text-sm font-semibold">{money(i.quantity*i.price*(1-i.discount/100))}</div></div>)}</div><div className="grid grid-cols-3 gap-3 rounded-lg bg-muted p-4 text-sm"><div>Subtotal<b className="block">{money(subtotal)}</b></div><div>Desconto<b className="block">{money(discountTotal)}</b></div><div>Total final<b className="block text-lg">{money(total)}</b></div></div></section>}
          <section className="grid grid-cols-1 md:grid-cols-2 gap-3"><div><Label>4. Validade da proposta</Label><Input value={validity} onChange={e=>setValidity(e.target.value)} placeholder="15 dias"/></div><div><Label>Forma de pagamento</Label><select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={paymentMethod} onChange={e=>setPaymentMethod(e.target.value)}><option>PIX</option><option>Cartão</option><option>Boleto</option><option>Transferência</option><option>A combinar</option></select></div><div><Label>Prazo / entrega</Label><Input value={deadline} onChange={e=>setDeadline(e.target.value)} placeholder="Ex.: imediato, 5 dias úteis..."/></div><div><Label>Condição de pagamento</Label><Input value={paymentTerms} onChange={e=>setPaymentTerms(e.target.value)} placeholder="Ex.: à vista ou 3x sem juros"/></div><div className="md:col-span-2"><Label>Observações</Label><Textarea value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Informações adicionais..."/></div></section>
          {error&&<div className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{error}</div>}
          <div className="flex justify-end"><Button onClick={()=>{setError("");if(!client||!items.length||items.some(i=>i.quantity<=0||i.price<=0)){setError("Selecione um cliente, adicione um produto e informe quantidade e preço maiores que zero.");return;}setStep("preview");}}><Eye className="h-4 w-4 mr-2"/>Conferir prévia</Button></div>
        </div>}
        {loading&&<div className="text-xs text-muted-foreground flex items-center gap-2"><Loader2 className="h-3 w-3 animate-spin"/>Consultando sua carteira...</div>}
        {error&&step!=="edit"&&<div className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{error}</div>}
      </DialogContent>
    </Dialog>
  </>;
}
