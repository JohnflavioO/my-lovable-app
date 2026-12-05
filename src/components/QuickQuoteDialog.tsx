import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Plus, Search, Trash2, Loader2, CheckCircle2, FileDown, MessageCircle, UserPlus, X, Zap } from "lucide-react";
import { toast } from "sonner";
import { generateQuotePdf } from "@/lib/generateQuotePdf";
import { PAYMENT_METHOD_OPTIONS } from "@/lib/quotePaymentValidation";

const db = supabase as any;
const JOHN_FLAVIO_ID = "8e85ce2b-4169-407c-b243-a3537a503526";
const money = (n: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(n) || 0);
const phoneDigits = (v: string) => String(v || "").replace(/\D/g, "");
type Client = { id: string; name: string; company_name?: string; phone?: string; contact_phone?: string; created_at?: string };
type Product = { id: string; name: string; brand?: string; code?: string; sku?: string; price?: number; description?: string; image_url?: string };
type Item = { product: Product; quantity: number; price: number; discount: number };

export default function QuickQuoteDialog({ triggerLabel = "Orçamento rápido", className = "" }: { triggerLabel?: string; className?: string }) {
  const { user, profile } = useAuth();
  const enabled = user?.id === JOHN_FLAVIO_ID;
  const [open, setOpen] = useState(false);
  const [clientQuery, setClientQuery] = useState("");
  const [clients, setClients] = useState<Client[]>([]);
  const [client, setClient] = useState<Client | null>(null);
  const [showNewClient, setShowNewClient] = useState(false);
  const [newClientName, setNewClientName] = useState("");
  const [newClientPhone, setNewClientPhone] = useState("");
  const [productQuery, setProductQuery] = useState("");
  const [products, setProducts] = useState<Product[]>([]);
  const [topProducts, setTopProducts] = useState<Product[]>([]);
  const [categoryShortcuts, setCategoryShortcuts] = useState<Product[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [validity, setValidity] = useState("15 dias");
  const [paymentMethod, setPaymentMethod] = useState("pix");
  const [installments, setInstallments] = useState(1);
  const [shippingCost, setShippingCost] = useState("0");
  const [shippingMethod, setShippingMethod] = useState("");
  const [notes, setNotes] = useState("");
  const [expressClientType, setExpressClientType] = useState("");
  const [expressBranchTransfer, setExpressBranchTransfer] = useState(false);
  const [expressTransferStatus, setExpressTransferStatus] = useState("");
  const [globalDiscountType, setGlobalDiscountType] = useState<"percent" | "amount">("percent");
  const [globalDiscount, setGlobalDiscount] = useState("0");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState<any>(null);
  const [createdItems, setCreatedItems] = useState<any[]>([]);
  const [createdClient, setCreatedClient] = useState<any>(null);
  const [whatsAppOpened, setWhatsAppOpened] = useState(false);

  const itemSubtotal = useMemo(() => items.reduce((sum, i) => sum + i.quantity * i.price, 0), [items]);
  const itemDiscount = useMemo(() => items.reduce((sum, i) => sum + i.quantity * i.price * (i.discount / 100), 0), [items]);
  const subtotal = itemSubtotal - itemDiscount;
  const requestedDiscount = Math.max(0, Number(globalDiscount) || 0);
  const discountAmount = Math.min(subtotal, globalDiscountType === "percent" ? subtotal * Math.min(requestedDiscount, 100) / 100 : requestedDiscount);
  const total = Math.max(0, subtotal - discountAmount);
  const freightAmount = Math.max(0, Number(shippingCost) || 0);
  const grandTotal = total + freightAmount;
  const installmentCount = (paymentMethod === "cartao" || paymentMethod === "boleto") ? Math.max(1, installments) : 1;
  const installmentValue = grandTotal / installmentCount;
  const discountPercentForDb = subtotal > 0 ? (discountAmount / subtotal) * 100 : 0;

  const loadRecentClients = async () => {
    if (!user?.id) return;
    const { data, error: queryError } = await db.from("clients")
      .select("id,name,company_name,phone,contact_phone,created_at")
      .eq("created_by", user.id)
      .order("created_at", { ascending: false })
      .limit(8);
    if (queryError) throw queryError;
    setClients(data || []);
  };

  const loadTopProducts = async () => {
    if (!user?.id || !profile?.company_id) return;
    const { data: quoteRows, error: quoteError } = await db.from("quotes")
      .select("id").eq("created_by", user.id)
      .in("status", ["approved", "aprovado"]).order("created_at", { ascending: false }).limit(1000);
    if (quoteError) throw quoteError;
    const ids = (quoteRows || []).map((q: any) => q.id);
    const { data: catalog, error: productError } = await db.from("products")
      .select("id,name,brand,code,sku,price,description,image_url,category_principal")
      .eq("company_id", profile.company_id).limit(5000);
    if (productError) throw productError;
    const categoryMatches = (catalog || []).filter((p: any) => /painel solar|telha|inversor/i.test(`${p.name || ""} ${p.category_principal || ""}`)).slice(0, 12);
    setCategoryShortcuts(categoryMatches);
    if (!ids.length) { setTopProducts([]); return; }
    const { data: itemRows, error: itemError } = await db.from("quote_items")
      .select("product_code,code,model,description,quantity,line_total,total_price")
      .in("quote_id", ids).limit(10000);
    if (itemError) throw itemError;
    const totals = new Map<string, number>();
    for (const row of itemRows || []) {
      const key = String(row.product_code || row.code || row.model || row.description || "").trim().toLowerCase();
      const revenue = Number(row.line_total ?? row.total_price ?? 0);
      if (key) totals.set(key, (totals.get(key) || 0) + revenue);
    }
    const ranked = [...totals.entries()].sort((a,b) => b[1]-a[1]).slice(0,10).map(([key]) => key);
    const byKey = new Map<string, Product>();
    for (const p of catalog || []) for (const k of [p.code,p.sku,p.name].filter(Boolean)) byKey.set(String(k).trim().toLowerCase(), p);
    const matched = ranked.map(k => byKey.get(k)).filter(Boolean) as Product[];
    setTopProducts(matched);
  };

  useEffect(() => {
    if (!open || !enabled) return;
    setLoading(true); setError("");
    Promise.all([loadRecentClients(), loadTopProducts()])
      .catch((e: any) => { setError(e?.message || "Não foi possível carregar seus dados."); })
      .finally(() => setLoading(false));
  }, [open, enabled, user?.id, profile?.company_id]);

  const searchClients = async (value: string) => {
    setClientQuery(value); setError("");
    if (value.trim().length < 2) { await loadRecentClients(); return; }
    setLoading(true);
    try {
      const safe = value.trim().replace(/[%,()]/g, "");
      const { data, error: queryError } = await db.from("clients")
        .select("id,name,company_name,phone,contact_phone,created_at")
        .eq("created_by", user?.id)
        .or(`name.ilike.%${safe}%,company_name.ilike.%${safe}%,phone.ilike.%${safe}%,contact_phone.ilike.%${safe}%`)
        .order("created_at", { ascending: false }).limit(20);
      if (queryError) throw queryError;
      setClients(data || []);
    } catch (e: any) { setError(e.message || "Falha ao buscar clientes."); }
    finally { setLoading(false); }
  };

  const createClient = async () => {
    const name = newClientName.trim();
    const phone = newClientPhone.trim();
    if (!name || !phone) { setError("Informe nome e telefone/WhatsApp."); return; }
    setSaving(true); setError("");
    try {
      const { data, error: insertError } = await db.from("clients").insert({
        name, company_name: name, phone, contact_phone: phone, is_whatsapp: true,
        created_by: user?.id, salesperson_id: user?.id, company_id: profile?.company_id || null,
      }).select("id,name,company_name,phone,contact_phone,created_at").single();
      if (insertError) throw insertError;
      setClient(data); setClients([data, ...clients]); setShowNewClient(false);
      setNewClientName(""); setNewClientPhone("");
      toast.success("Cliente criado na sua carteira.");
    } catch (e: any) { setError(e.message || "Não foi possível criar o cliente."); }
    finally { setSaving(false); }
  };

  const searchProducts = async (value: string) => {
    setProductQuery(value); setError("");
    if (value.trim().length < 2) { setProducts([]); return; }
    setLoading(true);
    try {
      const safe = value.trim().replace(/[%,()]/g, "");
      let query = db.from("products").select("id,name,brand,code,sku,price,description,image_url")
        .eq("company_id", profile?.company_id).ilike("name", `%${safe}%`).order("name").limit(30);
      const { data, error: queryError } = await query;
      if (queryError) throw queryError;
      setProducts(data || []);
    } catch (e: any) { setError(e.message || "Falha ao buscar produtos."); }
    finally { setLoading(false); }
  };

  const addProduct = (p: Product) => {
    setItems(prev => {
      const existing = prev.find(x => x.product.id === p.id);
      return existing ? prev.map(x => x.product.id === p.id ? { ...x, quantity: x.quantity + 1 } : x)
        : [...prev, { product: p, quantity: 1, price: Number(p.price) || 0, discount: 0 }];
    });
    setProducts([]); setProductQuery("");
  };
  const updateItem = (id: string, patch: Partial<Item>) => setItems(prev => prev.map(x => x.product.id === id ? { ...x, ...patch } : x));

  const reset = () => {
    setClientQuery(""); setClients([]); setClient(null); setShowNewClient(false);
    setNewClientName(""); setNewClientPhone(""); setProductQuery(""); setProducts([]);
    setItems([]); setValidity("15 dias"); setPaymentMethod("pix"); setInstallments(1); setShippingCost("0"); setShippingMethod(""); setNotes(""); setCategoryShortcuts([]); setGlobalDiscount("0");
    setGlobalDiscountType("percent"); setExpressClientType(""); setExpressBranchTransfer(false); setExpressTransferStatus(""); setError(""); setCreated(null); setCreatedItems([]); setCreatedClient(null); setWhatsAppOpened(false);
  };

  const saveQuote = async () => {
    setError("");
    if (!client) { setError("Selecione ou cadastre um cliente da sua carteira."); return; }
    if (!expressClientType) { setError("Selecione o tipo do cliente."); return; }
    if (expressBranchTransfer && !expressTransferStatus) { setError("Selecione a transferência entre filiais."); return; }
    if (!items.length) { setError("Adicione pelo menos um item."); return; }
    if (items.some(i => !Number.isInteger(i.quantity) || i.quantity < 1 || !Number.isFinite(i.price) || i.price <= 0 || i.discount < 0 || i.discount > 100)) {
      setError("Confira quantidades, preços e descontos dos itens."); return;
    }
    if (discountAmount < 0 || discountAmount > subtotal) { setError("O desconto total não pode superar o subtotal."); return; }
    setSaving(true);
    try {
      const [{ data: clientCheck, error: clientError }, { data: productCheck, error: productError }] = await Promise.all([
        db.from("clients").select("id,name,company_name,phone,contact_phone,created_by").eq("id", client.id).eq("created_by", user?.id).maybeSingle(),
        db.from("products").select("id").eq("company_id", profile?.company_id).in("id", items.map(i => i.product.id)),
      ]);
      if (clientError) throw clientError;
      if (!clientCheck) throw new Error("O cliente não pertence à sua carteira.");
      if (productError) throw productError;
      if ((productCheck || []).length !== items.length) throw new Error("Um ou mais produtos não pertencem ao catálogo da sua empresa.");
      const now = new Date();
      const lineItems = items.map((i, index) => {
        const unitTotal = i.price * (1 - i.discount / 100);
        const lineTotal = unitTotal * i.quantity;
        return {
          item_number: index + 1, product_code: i.product.code || i.product.sku || "",
          code: i.product.code || i.product.sku || "", quantity: i.quantity, model: i.product.name,
          description: i.product.name, brand: i.product.brand || "", specifications: i.product.description || "",
          unit_price: i.price, discount_percent: i.discount, unit_total: unitTotal, line_total: lineTotal,
          total_price: lineTotal, image_url: i.product.image_url || null, is_gift: false, description_layout: "compact",
          transfer_status: expressBranchTransfer ? expressTransferStatus : null,
        };
      });
      const payload = {
        client_id: client.id, client_name: clientCheck.company_name || clientCheck.name,
        salesperson: profile?.full_name || "John Flavio", salesperson_id: user?.id,
        status: "pre_venda", created_by: user?.id, company_id: profile?.company_id || null,
        quote_date: now.toISOString().slice(0,10), proposal_validity: validity.trim() || "15 dias",
        notes: notes.trim() || null, discount: discountPercentForDb,
        total: grandTotal, total_amount: grandTotal, shipping_cost: freightAmount, shipping_method: shippingMethod || null, payment_status: "pendente",
        payment_method: paymentMethod, installments: installmentCount, payment_date: null,
        express_mode: true, express_client_type: expressClientType,
        express_branch_transfer: expressBranchTransfer,
        express_transfer_status: expressBranchTransfer ? expressTransferStatus : null,
        is_reseller: expressClientType === "revenda",
      };
      const { data: quote, error: quoteError } = await db.from("quotes").insert(payload).select("*").single();
      if (quoteError) throw quoteError;
      const { error: itemsError } = await db.from("quote_items").insert(lineItems.map(i => ({ ...i, quote_id: quote.id })));
      if (itemsError) {
        await db.from("quotes").delete().eq("id", quote.id).eq("created_by", user?.id);
        throw itemsError;
      }
      setCreated(quote); setCreatedItems(lineItems); setCreatedClient(clientCheck);
      toast.success("Orçamento rápido salvo como Pré-venda.");
    } catch (e: any) {
      setError(e.message || "Não foi possível salvar o orçamento.");
    } finally { setSaving(false); }
  };

  const generatePdf = async () => {
    if (!created) return;
    try {
      if (!created.client_id) throw new Error("O orçamento não possui cliente vinculado.");
      const { data: fullClient, error: clientError } = await db.from("clients")
        .select("*")
        .eq("id", created.client_id)
        .eq("created_by", user?.id)
        .maybeSingle();
      if (clientError) throw clientError;
      if (!fullClient) throw new Error("Não foi possível carregar o cadastro completo do cliente.");
      const pdf = await generateQuotePdf(created, createdItems, fullClient, { returnBlob: true, quickQuote: true });
      if (!(pdf instanceof Blob) || !pdf.size) throw new Error("PDF vazio ou inválido.");
      const url = URL.createObjectURL(pdf);
      const tab = window.open(url, "_blank");
      if (!tab) {
        const a = document.createElement("a"); a.href = url; a.download = `${created.quote_number || "orcamento"}.pdf`; a.click();
      }
      window.setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (e: any) { toast.error("Não foi possível gerar o PDF.", { description: e.message }); }
  };

  const sendWhatsApp = async () => {
    if (!created || !createdClient) return;
    const phoneDigitsOnly = phoneDigits(createdClient.phone || createdClient.contact_phone || "");
    const internationalPhone = phoneDigitsOnly.startsWith("55") ? phoneDigitsOnly : `55${phoneDigitsOnly}`;
    if (!/^55\d{10,11}$/.test(internationalPhone)) {
      toast.error("Telefone inválido. Confira DDI, DDD e número do cliente.");
      return;
    }
    try {
      const url = `${window.location.origin}/quote/${created.public_token}`;
      const message = `Olá, ${createdClient.company_name || createdClient.name}! Segue a proposta MCI Store nº ${created.quote_number}. Total: ${money(Number(created.total_amount))}. Validade: ${created.proposal_validity || validity}. Consulte o orçamento e PDF neste link: ${url}`;
      const whatsappUrl = `https://wa.me/${internationalPhone}?text=${encodeURIComponent(message)}`;
      window.open(whatsappUrl, "_blank", "noopener,noreferrer");
      setWhatsAppOpened(true);
      toast.info("Conversa aberta. Depois de enviar a mensagem no WhatsApp, confirme aqui para atualizar a etapa.");
    } catch (e: any) { toast.error("Não foi possível preparar o WhatsApp.", { description: e.message }); }
  };

  const confirmSent = async () => {
    if (!created) return;
    setSaving(true);
    try {
      const { error: updateError } = await db.from("quotes").update({ status: "sent" })
        .eq("id", created.id).eq("created_by", user?.id);
      if (updateError) throw updateError;
      setCreated((prev: any) => ({ ...prev, status: "sent" }));
      toast.success("Orçamento atualizado para Proposta Enviada.");
    } catch (e: any) {
      toast.error("Não foi possível atualizar a etapa.", { description: e.message });
    } finally { setSaving(false); }
  };

  if (!enabled) return null;

  return <>
    <Button className={className} onClick={() => { reset(); setOpen(true); }}><Plus className="h-4 w-4 mr-2" />{triggerLabel === "Orçamento rápido" ? "Orçamento Express" : triggerLabel}</Button>
    <Dialog open={open} onOpenChange={v => { if (!saving) setOpen(v); }}>
      <DialogContent className="max-w-6xl max-h-[94vh] overflow-y-auto">
        <DialogHeader><DialogTitle className="flex items-center gap-2"><Zap className="h-5 w-5 text-amber-500"/>Orçamento Express · MCI Store</DialogTitle></DialogHeader>
        {created ? <div className="py-8 space-y-5">
          <div className="text-center space-y-2"><CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600"/><h3 className="text-xl font-semibold">Orçamento {created.quote_number} salvo</h3><p className="text-sm text-muted-foreground">Pré-venda · {money(Number(created.total_amount))} · criado em {new Date(created.created_at).toLocaleString("pt-BR")}</p></div>
          <div className="flex flex-col sm:flex-row justify-center gap-3"><Button onClick={generatePdf}><FileDown className="mr-2 h-4 w-4"/>Gerar PDF</Button><Button variant="outline" onClick={sendWhatsApp}><MessageCircle className="mr-2 h-4 w-4"/>Enviar no WhatsApp</Button></div>
          <p className="text-center text-xs text-muted-foreground">O WhatsApp será aberto com a mensagem preenchida. Revise e confirme o envio manualmente.</p>
          {whatsAppOpened && created.status !== "sent" && <div className="flex justify-center"><Button onClick={confirmSent} disabled={saving}>{saving?<Loader2 className="mr-2 h-4 w-4 animate-spin"/>:<CheckCircle2 className="mr-2 h-4 w-4"/>}Já enviei — marcar como Proposta Enviada</Button></div>}
          {created.status === "sent" && <p className="text-center text-sm font-medium text-emerald-700">Etapa atualizada: Proposta Enviada</p>}
          <div className="flex justify-center"><Button variant="ghost" onClick={() => setOpen(false)}>Concluir</Button></div>
        </div> : <div className="grid gap-5 lg:grid-cols-3">
          <section className="space-y-3 rounded-xl border p-4">
            <div><h3 className="font-semibold">1. Cliente</h3><p className="text-xs text-muted-foreground">Somente clientes cadastrados por você</p></div>
            {client ? <div className="rounded-lg bg-muted p-3 flex justify-between gap-2"><div><b>{client.company_name || client.name}</b><p className="text-xs text-muted-foreground">{client.phone || client.contact_phone}</p></div><Button size="sm" variant="ghost" onClick={() => setClient(null)}><X className="h-4 w-4"/></Button></div> : <>
              <Input placeholder="Nome ou telefone..." value={clientQuery} onChange={e => searchClients(e.target.value)}/>
              <div className="max-h-48 overflow-y-auto space-y-1">{clients.map(c => <button key={c.id} className="w-full text-left rounded-md border p-2 hover:bg-muted" onClick={() => setClient(c)}><b className="text-sm">{c.company_name || c.name}</b><span className="block text-xs text-muted-foreground">{c.phone || c.contact_phone || "Sem telefone"}</span></button>)}</div>
              <Button size="sm" variant="outline" className="w-full" onClick={() => setShowNewClient(v => !v)}><UserPlus className="mr-2 h-4 w-4"/>Novo cliente rápido</Button>
              {showNewClient && <div className="space-y-2 rounded-lg border p-3"><Input placeholder="Nome do cliente" value={newClientName} onChange={e=>setNewClientName(e.target.value)}/><Input placeholder="Telefone / WhatsApp" value={newClientPhone} onChange={e=>setNewClientPhone(e.target.value)}/><Button size="sm" className="w-full" onClick={createClient} disabled={saving}>Cadastrar e selecionar</Button></div>}
            </>}
          </section>
          <section className="space-y-3 rounded-xl border p-4 lg:col-span-1">
            <div><h3 className="font-semibold">2. Itens</h3><p className="text-xs text-muted-foreground">Preço preenchido pelo catálogo da empresa</p></div>
            <Input placeholder="Buscar produto por nome..." value={productQuery} onChange={e=>searchProducts(e.target.value)}/>
            {products.length>0 && <div className="max-h-40 overflow-y-auto rounded-md border">{products.map(p=><button key={p.id} className="w-full border-b p-2 text-left hover:bg-muted" onClick={()=>addProduct(p)}><span className="flex justify-between gap-2"><b className="text-sm">{p.name}</b><span className="text-xs font-semibold">{money(Number(p.price))}</span></span><span className="text-xs text-muted-foreground">{p.brand || "Sem marca"} · {p.code || p.sku || "Sem código"}</span></button>)}</div>}
            {categoryShortcuts.length>0 && <div><Label className="text-xs">Atalhos de balcão · Solar, telhas e inversores</Label><div className="mt-1 flex flex-wrap gap-1">{categoryShortcuts.map(p=><Button key={p.id} size="sm" variant="outline" className="h-auto whitespace-normal py-1 text-xs" onClick={()=>addProduct(p)}>{p.name}</Button>)}</div></div>}
            {topProducts.length>0 && <div><Label className="text-xs">Top 10 mais vendidos na sua carteira</Label><div className="mt-1 flex flex-wrap gap-1">{topProducts.map(p=><Button key={p.id} size="sm" variant="secondary" className="h-auto whitespace-normal py-1 text-xs" onClick={()=>addProduct(p)}>{p.name}</Button>)}</div></div>}
            {items.length>0 && <div className="space-y-2">{items.map(i=><div key={i.product.id} className="space-y-2 rounded-lg border p-2"><div className="flex justify-between gap-2"><b className="text-sm">{i.product.name}</b><Button size="icon" variant="ghost" onClick={()=>setItems(prev=>prev.filter(x=>x.product.id!==i.product.id))}><Trash2 className="h-4 w-4"/></Button></div><div className="grid grid-cols-3 gap-2"><div><Label className="text-xs">Qtd.</Label><Input type="number" min="1" value={i.quantity} onChange={e=>updateItem(i.product.id,{quantity:Number(e.target.value)})}/></div><div><Label className="text-xs">Preço</Label><Input type="number" min="0.01" step="0.01" value={i.price} onChange={e=>updateItem(i.product.id,{price:Number(e.target.value)})}/></div><div><Label className="text-xs">Desc. %</Label><Input type="number" min="0" max="100" step="0.01" value={i.discount} onChange={e=>updateItem(i.product.id,{discount:Number(e.target.value)})}/></div></div><p className="text-right text-sm font-semibold">{money(i.quantity*i.price*(1-i.discount/100))}</p></div>)}</div>}
          </section>
          <section className="space-y-3 rounded-xl border p-4">
            <div><h3 className="font-semibold">3. Fechamento</h3><p className="text-xs text-muted-foreground">Resumo atualizado automaticamente</p></div>
            <div className="space-y-1">
              <Label>Tipo do cliente <span className="text-destructive">*</span></Label>
              <Select value={expressClientType} onValueChange={setExpressClientType}>
                <SelectTrigger><SelectValue placeholder="Selecione o tipo do cliente"/></SelectTrigger>
                <SelectContent>
                  <SelectItem value="pessoa_fisica">Pessoa física</SelectItem>
                  <SelectItem value="pessoa_juridica">Pessoa jurídica</SelectItem>
                  <SelectItem value="revenda">Revenda</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="rounded-lg border p-3 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div><Label>Transferência entre filiais</Label><p className="text-xs text-muted-foreground">Marque quando os itens vierem de outra filial</p></div>
                <Switch checked={expressBranchTransfer} onCheckedChange={v => { setExpressBranchTransfer(v); if (!v) setExpressTransferStatus(""); }}/>
              </div>
              {expressBranchTransfer && <div className="space-y-1">
                <Label>Origem e destino <span className="text-destructive">*</span></Label>
                <Select value={expressTransferStatus} onValueChange={setExpressTransferStatus}>
                  <SelectTrigger><SelectValue placeholder="Selecione as filiais"/></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="sc_sp">SC → SP</SelectItem>
                    <SelectItem value="sc_ce">SC → CE</SelectItem>
                  </SelectContent>
                </Select>
              </div>}
            </div>
            <div className="grid grid-cols-2 gap-2"><div><Label>Desconto total</Label><Input type="number" min="0" step="0.01" value={globalDiscount} onChange={e=>setGlobalDiscount(e.target.value)}/></div><div><Label>Tipo</Label><Select value={globalDiscountType} onValueChange={(v: "percent"|"amount")=>setGlobalDiscountType(v)}><SelectTrigger><SelectValue/></SelectTrigger><SelectContent><SelectItem value="percent">Percentual (%)</SelectItem><SelectItem value="amount">Valor (R$)</SelectItem></SelectContent></Select></div></div>
            <div><Label>Validade</Label><Input value={validity} onChange={e=>setValidity(e.target.value)} placeholder="15 dias"/></div>
            <div className="space-y-1"><Label>Forma de pagamento</Label><Select value={paymentMethod} onValueChange={v => { setPaymentMethod(v); setInstallments(1); }}><SelectTrigger><SelectValue placeholder="Selecionar forma de pagamento"/></SelectTrigger><SelectContent>{PAYMENT_METHOD_OPTIONS.map(option => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectContent></Select></div>
            {(paymentMethod === "cartao" || paymentMethod === "boleto") && <div className="space-y-1"><Label>Parcelas</Label><Select value={String(installments)} onValueChange={v => setInstallments(Number(v))}><SelectTrigger><SelectValue/></SelectTrigger><SelectContent>{Array.from({length: paymentMethod === "cartao" ? 10 : 20}, (_, i) => i + 1).map(n => <SelectItem key={n} value={String(n)}>{n}x</SelectItem>)}</SelectContent></Select><p className="text-xs text-muted-foreground">{installmentCount}x de {money(installmentValue)}</p></div>}
            <div className="grid grid-cols-2 gap-2"><div className="space-y-1"><Label>Valor do frete</Label><Input type="number" min="0" step="0.01" value={shippingCost} onChange={e=>setShippingCost(e.target.value)}/></div><div className="space-y-1"><Label>Método de entrega</Label><Select value={shippingMethod} onValueChange={setShippingMethod}><SelectTrigger><SelectValue placeholder="Selecionar método"/></SelectTrigger><SelectContent><SelectItem value="correios">Correios</SelectItem><SelectItem value="mao_propria">Mão Própria</SelectItem><SelectItem value="retirada">Retirada</SelectItem><SelectItem value="transportadora">Transportadora</SelectItem></SelectContent></Select></div></div>
            <div><Label>Observações</Label><Textarea value={notes} onChange={e=>setNotes(e.target.value)} rows={3}/></div>
            <div className="rounded-lg bg-muted p-3 space-y-2 text-sm"><div className="flex justify-between"><span>Subtotal dos itens</span><b>{money(itemSubtotal)}</b></div>{itemDiscount>0&&<div className="flex justify-between"><span>Descontos por item</span><b>- {money(itemDiscount)}</b></div>}<div className="flex justify-between"><span>Subtotal após itens</span><b>{money(subtotal)}</b></div><div className="flex justify-between"><span>Desconto total</span><b>- {money(discountAmount)}</b></div><div className="flex justify-between"><span>Frete</span><b>{money(freightAmount)}</b></div><div className="flex justify-between border-t pt-2 text-lg"><b>Total</b><b>{money(grandTotal)}</b></div>{installmentCount > 1 && <div className="flex justify-between text-xs text-muted-foreground"><span>{installmentCount} parcelas de</span><b>{money(installmentValue)}</b></div>}</div>
            <p className="text-xs text-muted-foreground">O frete é somado ao total; as parcelas apenas dividem o valor final, sem alterar o preço do orçamento.</p>
          </section>
          {error && <div className="lg:col-span-3 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{error}</div>}
          <div className="lg:col-span-3 flex justify-end"><Button onClick={saveQuote} disabled={saving || loading || !client || !items.length || total <= 0}>{saving?<Loader2 className="mr-2 h-4 w-4 animate-spin"/>:<CheckCircle2 className="mr-2 h-4 w-4"/>}Salvar como Pré-venda</Button></div>
        </div>}
        {loading && <div className="text-xs text-muted-foreground"><Loader2 className="mr-1 inline h-3 w-3 animate-spin"/>Carregando dados da sua carteira...</div>}
      </DialogContent>
    </Dialog>
  </>;
}
